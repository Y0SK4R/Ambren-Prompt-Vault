//! The windows: the main one (where it opens and when it's shown), prompts in windows of their own,
//! the quick bar, and the small dock on the desktop.

use crate::keys;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicIsize, Ordering},
        Mutex, OnceLock,
    },
};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry};

pub const MAIN: &str = "main";
pub const BAR: &str = "bar";
pub const DESK: &str = "desk";
pub const NOTE: &str = "note";
const OWN: &str = "own-";

/// Where the browser part keeps its files, when that isn't its usual place (see travel.rs).
pub static BROWSER_DIR: OnceLock<PathBuf> = OnceLock::new();

pub const MIN: (f64, f64) = (820.0, 520.0);

/// Saved as window-state.json, in the same format as earlier versions. Sizes don't depend on display scaling.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    #[serde(default)]
    maximized: bool,
}

pub struct WindowState {
    /// The last position and size while not maximized. None until there is one.
    bounds: Mutex<Option<Bounds>>,
    shown: AtomicBool,
}

/// A display's working area: x, y, width, height.
type Area = (f64, f64, f64, f64);

/// Is enough of a window on a display to get hold of it?
fn on_screen(b: &Bounds, displays: &[Area]) -> bool {
    displays.iter().any(|&(x, y, w, h)| b.x < x + w - 100.0 && b.x + b.width > x + 100.0 && b.y >= y - 10.0 && b.y < y + h - 100.0)
}

fn load(file: &Path, displays: &[Area]) -> Option<Bounds> {
    let mut b: Bounds = serde_json::from_slice(&fs::read(file).ok()?).ok()?;
    b.width = b.width.max(MIN.0);
    b.height = b.height.max(MIN.1);
    on_screen(&b, displays).then_some(b)
}

fn displays(app: &AppHandle) -> Vec<Area> {
    let monitors = app.available_monitors().unwrap_or_default();
    monitors
        .iter()
        .map(|m| {
            let (p, s) = (m.position().to_logical::<f64>(m.scale_factor()), m.size().to_logical::<f64>(m.scale_factor()));
            (p.x, p.y, s.width, s.height)
        })
        .collect()
}

/// What all windows have in common.
fn window<'a>(app: &'a AppHandle, label: &str, page: &str) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()));
    let window = match BROWSER_DIR.get() {
        Some(dir) => window.data_directory(dir.clone()),
        None => window,
    };
    window
        .visible(false) // until the page is drawn
        .decorations(false)
        .transparent(true)
        .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost") || cfg!(debug_assertions))
}

/// Window labels may only have a few kinds of characters; the ids of imported prompts can be anything.
fn own_label(id: &str) -> String {
    OWN.to_string() + &hex(id)
}

pub fn hex(text: &str) -> String {
    text.bytes().map(|b| format!("{b:02x}")).collect()
}

pub fn unhex(hex: &str) -> Option<String> {
    let bytes = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok());
    String::from_utf8(bytes.collect::<Option<_>>()?).ok()
}

/// Opens a prompt in a window of its own, or brings that window back. The page reads its id from `PV_OWN`.
pub fn open_own(app: &AppHandle, id: &str, title: &str, theme: Option<Theme>) -> tauri::Result<()> {
    let label = own_label(id);
    if let Some(win) = app.get_webview_window(&label) {
        reveal(&win);
        return Ok(());
    }
    let mut builder = window(app, &label, "renderer/own.html")
        .title(title)
        .theme(theme)
        .min_inner_size(320.0, 260.0)
        .initialization_script(format!("window.PV_OWN = {};", serde_json::to_string(id)?));
    builder = match app.state::<Places>().of(&label, &displays(app)) {
        Some(b) => builder.inner_size(b.width.max(320.0), b.height.max(260.0)).position(b.x, b.y),
        None => builder.inner_size(460.0, 560.0),
    };
    builder.build()?;
    app.state::<Places>().set_open(&label, true);
    Ok(())
}

/* ---------- where the smaller windows were ---------- */

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
struct Place {
    #[serde(flatten)]
    bounds: Option<Bounds>,
    #[serde(default)]
    open: bool,
}

/// Remembers where prompts in their own windows and the desktop dock were, by window label, and which were open.
pub struct Places {
    file: PathBuf,
    all: Mutex<BTreeMap<String, Place>>,
    /// Where a window was before it went to a side of the screen.
    before: Mutex<BTreeMap<String, Bounds>>,
}

impl Places {
    pub fn load(file: PathBuf) -> Self {
        let all = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Places { file, all: Mutex::new(all), before: Mutex::default() }
    }

    fn of(&self, label: &str, displays: &[Area]) -> Option<Bounds> {
        self.all.lock().unwrap().get(label)?.bounds.filter(|b| on_screen(b, displays))
    }

    fn set_open(&self, label: &str, open: bool) {
        self.all.lock().unwrap().entry(label.into()).or_insert(Place { bounds: None, open }).open = open;
        self.save();
    }

    /// The prompts that had a window when the app was last used.
    pub fn open_ids(&self) -> Vec<String> {
        let all = self.all.lock().unwrap();
        all.iter().filter(|(_, p)| p.open).filter_map(|(label, _)| unhex(label.strip_prefix(OWN)?)).collect()
    }

    pub fn save(&self) {
        let mut all = self.all.lock().unwrap();
        if all.len() > 300 {
            all.retain(|label, p| p.open || label == DESK);
        }
        if let Ok(json) = serde_json::to_vec(&*all) {
            let _ = fs::write(&self.file, json); // not important enough to report
        }
    }
}

fn bounds_of(win: &tauri::Window) -> Option<Bounds> {
    let (p, s, scale) = (win.outer_position().ok()?, win.inner_size().ok()?, win.scale_factor().ok()?);
    let (p, s) = (p.to_logical::<f64>(scale), s.to_logical::<f64>(scale));
    let hidden = s.width <= 0.0 || win.is_minimized().unwrap_or(true) || !win.is_visible().unwrap_or(false);
    (!hidden).then_some(Bounds { x: p.x, y: p.y, width: s.width, height: s.height, maximized: false })
}

/// Call when one of the smaller windows moved or changed size.
pub fn remember_place(win: &tauri::Window) {
    if matches!(win.label(), BAR | NOTE) || win.is_maximized().unwrap_or(false) {
        return;
    }
    if let Some(b) = bounds_of(win) {
        let places = win.state::<Places>();
        places.all.lock().unwrap().entry(win.label().into()).or_insert(Place { bounds: None, open: false }).bounds = Some(b);
    }
}

/// Call when a prompt's own window was closed by the user.
pub fn forget_open(win: &tauri::Window) {
    if win.label().starts_with(OWN) {
        win.state::<Places>().set_open(win.label(), false);
    }
}

/// Puts a window at the "left" or "right" of its screen, as high as fits. "back" undoes it.
pub fn snap(win: &WebviewWindow, side: &str) -> tauri::Result<()> {
    let places = win.state::<Places>();
    if side == "back" {
        if let Some(b) = places.before.lock().unwrap().remove(win.label()) {
            win.set_size(LogicalSize::new(b.width, b.height))?;
            win.set_position(LogicalPosition::new(b.x, b.y))?;
        }
        return Ok(());
    }
    let Some(screen) = win.current_monitor()? else { return Ok(()) };
    if win.is_maximized()? {
        win.unmaximize()?;
    }
    if let Some(b) = bounds_of(&win.as_ref().window()) {
        places.before.lock().unwrap().entry(win.label().into()).or_insert(b);
    }
    let (area, gap) = (screen.work_area(), (10.0 * screen.scale_factor()) as i32);
    let width = (win.outer_size()?.width as i32).min(area.size.width as i32 / 2 - gap);
    let x = if side == "left" { area.position.x + gap } else { area.position.x + area.size.width as i32 - width - gap };
    win.set_size(PhysicalSize::new(width, area.size.height as i32 - 2 * gap))?;
    win.set_position(PhysicalPosition::new(x, area.position.y + gap))
}

/* ---------- the quick bar ---------- */

/// The window that was in use when the quick bar came up, to paste into.
pub static BEFORE: AtomicIsize = AtomicIsize::new(0);

fn screen_with_mouse(app: &AppHandle) -> Option<Monitor> {
    let at = app.cursor_position().ok()?;
    app.monitor_from_point(at.x, at.y).ok().flatten().or_else(|| app.primary_monitor().ok().flatten())
}

/// Shows the quick bar, or puts it away when it's in front. With `prompt` it opens with that one,
/// to fill in its blanks. The window is made the first time and kept after that.
pub fn toggle_bar(app: &AppHandle, prompt: Option<String>, theme: Option<Theme>) {
    if let Some(bar) = app.get_webview_window(BAR) {
        if in_front(&bar) && prompt.is_none() {
            hide_bar(&bar);
        } else {
            BEFORE.store(keys::front(), Ordering::Relaxed);
            show_bar(app, &bar, prompt);
        }
        return;
    }
    BEFORE.store(keys::front(), Ordering::Relaxed);
    let app = app.clone();
    // Not from here: Windows can't make a window while it waits for an event to be handled.
    tauri::async_runtime::spawn(async move {
        let first = format!("window.PV_BAR = {};", serde_json::json!({ "prompt": prompt }));
        let made = window(&app, BAR, "renderer/bar.html")
            .title("Ambren: find")
            .theme(theme)
            .inner_size(640.0, 520.0)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .initialization_script(first)
            .build();
        if let Err(e) = made {
            eprintln!("Couldn't open the quick bar: {e}");
        }
    });
}

/// Also called by the page itself, once it's drawn for the first time.
pub fn place_bar(app: &AppHandle, bar: &WebviewWindow) {
    if let (Some(screen), Ok(size)) = (screen_with_mouse(app), bar.outer_size()) {
        let area = screen.work_area();
        let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
        let y = area.position.y + (area.size.height as i32 - size.height as i32).max(0) * 2 / 5;
        let _ = bar.set_position(PhysicalPosition::new(x, y));
    }
    rest(bar, false);
    reveal(bar);
}

fn show_bar(app: &AppHandle, bar: &WebviewWindow, prompt: Option<String>) {
    let _ = app.emit_to(BAR, "bar", serde_json::json!({ "prompt": prompt }));
    place_bar(app, bar);
}

pub fn hide_bar(bar: &WebviewWindow) {
    let _ = bar.hide();
    rest(bar, true);
}

/* ---------- a short message ---------- */

/// Shows a message on top of the other programs, without taking the keyboard from them.
pub fn show_note(app: &AppHandle, what: serde_json::Value, theme: Option<Theme>) {
    if app.get_webview_window(NOTE).is_some() {
        let _ = app.emit_to(NOTE, "note", what);
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let made = window(&app, NOTE, "renderer/note.html")
            .title("Ambren: message")
            .theme(theme)
            .inner_size(440.0, 100.0)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .focusable(false)
            .initialization_script(format!("window.PV_NOTE = {what};"))
            .build();
        if let Err(e) = made {
            eprintln!("Couldn't show the message: {e}");
        }
    });
}

/// The message is drawn: at the bottom of the screen with the mouse.
pub fn place_note(app: &AppHandle, note: &WebviewWindow) {
    if let (Some(screen), Ok(size)) = (screen_with_mouse(app), note.outer_size()) {
        let area = screen.work_area();
        let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
        let y = area.position.y + area.size.height as i32 - size.height as i32;
        let _ = note.set_position(PhysicalPosition::new(x, y));
    }
    rest(note, false);
    let _ = note.show();
}

/* ---------- the dock on the desktop ---------- */

/// The small dock is there while the main window is away: "desktop" is behind other windows, "top" in
/// front of them, and anything else is off.
pub fn sync_desk(app: &AppHandle, how: &str, theme: Option<Theme>) {
    let away = was_shown_or_hidden(app) && !app.get_webview_window(MAIN).is_some_and(|w| w.is_visible().unwrap_or(false));
    let on = matches!(how, "desktop" | "top");
    match app.get_webview_window(DESK) {
        Some(desk) if !on => {
            let _ = desk.destroy();
        }
        Some(desk) if away => {
            let _ = desk.set_always_on_top(how == "top");
            let _ = desk.set_always_on_bottom(how == "desktop");
            let _ = desk.show();
        }
        Some(desk) => {
            let _ = desk.hide();
        }
        None if on && away => {
            let (app, top) = (app.clone(), how == "top");
            tauri::async_runtime::spawn(async move {
                let desk = window(&app, DESK, "renderer/desk.html")
                    .title("Ambren: dock")
                    .theme(theme)
                    .inner_size(420.0, 64.0)
                    .resizable(false)
                    .always_on_top(top)
                    .always_on_bottom(!top)
                    .skip_taskbar(true)
                    .shadow(false)
                    .focusable(false); // what you're typing in stays the one you're typing in
                if let Err(e) = desk.build() {
                    eprintln!("Couldn't open the dock: {e}");
                }
            });
        }
        None => {}
    }
}

/// The page knows how big the dock is. It keeps its middle, or starts at the bottom of the screen.
pub fn fit_desk(app: &AppHandle, desk: &WebviewWindow, width: f64, height: f64) -> tauri::Result<()> {
    let (width, height) = (width.clamp(60.0, 1200.0), height.clamp(40.0, 300.0));
    let place = app.state::<Places>().of(DESK, &displays(app));
    desk.set_size(LogicalSize::new(width, height))?;
    if let Some(b) = place {
        desk.set_position(LogicalPosition::new(b.x + (b.width - width) / 2.0, b.y + b.height - height))?;
    } else if let Some(screen) = desk.primary_monitor()? {
        let (area, scale) = (screen.work_area(), screen.scale_factor());
        let (w, h) = ((width * scale) as i32, (height * scale) as i32);
        desk.set_position(PhysicalPosition::new(area.position.x + (area.size.width as i32 - w) / 2, area.position.y + area.size.height as i32 - h - (8.0 * scale) as i32))?;
    }
    Ok(())
}

pub fn reveal(win: &WebviewWindow) {
    if win.is_minimized().unwrap_or(false) {
        let _ = win.unminimize();
    }
    let _ = win.show();
    let _ = win.set_focus();
}

/// In the tray the page keeps running, because it saves and looks after the prompts in their own
/// windows, but the browser part may give back the memory it can do without.
fn rest(win: &WebviewWindow, on: bool) {
    #[cfg(windows)]
    let _ = win.with_webview(move |view| {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW as LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL as NORMAL,
        };
        use windows_core::Interface;
        // Older versions of WebView2 can't do this; then it stays as it is.
        let _ = unsafe { view.controller().CoreWebView2() }
            .and_then(|page| page.cast::<ICoreWebView2_19>())
            .and_then(|page| unsafe { page.SetMemoryUsageTargetLevel(if on { LOW } else { NORMAL }) });
    });
    #[cfg(not(windows))]
    let _ = (win, on);
}

/// Puts the main window away in the tray.
pub fn hide(app: &AppHandle) {
    let Some(win) = app.get_webview_window(MAIN) else { return };
    let _ = win.hide();
    rest(&win, true);
}

pub fn create(app: &AppHandle, state_file: &Path) -> tauri::Result<WebviewWindow> {
    let saved = load(state_file, &displays(app));
    app.manage(WindowState { bounds: Mutex::new(saved), shown: AtomicBool::new(false) });

    let mut builder = window(app, MAIN, "renderer/index.html")
        .title("Ambren")
        .min_inner_size(MIN.0, MIN.1)
        .disable_drag_drop_handler() // the page does its own dragging
        // Voice typing. Windows' own privacy setting for microphones still applies.
        .on_permission_request(|_, kind| match kind {
            PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        });
    builder = match saved {
        Some(b) => builder.inner_size(b.width, b.height).position(b.x, b.y),
        None => builder.inner_size(1180.0, 760.0).center(),
    };
    let win = builder.build()?;
    Ok(win)
}

pub fn show(app: &AppHandle) {
    let Some(win) = app.get_webview_window(MAIN) else { return };
    let state = app.state::<WindowState>();
    let first = !state.shown.swap(true, Ordering::SeqCst);
    let maximize = first && state.bounds.lock().unwrap().is_some_and(|b| b.maximized);
    if maximize {
        let _ = win.maximize();
    }
    rest(&win, false);
    reveal(&win);
}

/// Is the window the one being used right now? On Windows `is_focused` is false while the page
/// inside the window has the focus, so this asks Windows which window is in front.
pub fn in_front(win: &WebviewWindow) -> bool {
    #[cfg(windows)]
    let focused = win.hwnd().is_ok_and(|h| h.0 as isize == unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } as isize);
    #[cfg(not(windows))]
    let focused = win.is_focused().unwrap_or(false);
    focused && win.is_visible().unwrap_or(false)
}

/// False only while the app starts and is going to open its window.
fn was_shown_or_hidden(app: &AppHandle) -> bool {
    was_shown(app) || app.state::<crate::desktop::Vault>().start_hidden
}

pub fn was_shown(app: &AppHandle) -> bool {
    app.state::<WindowState>().shown.load(Ordering::SeqCst)
}

/// Call when the window moved or changed size.
pub fn remember(win: &tauri::Window) {
    let state = win.state::<WindowState>();
    if !state.shown.load(Ordering::SeqCst) || win.is_maximized().unwrap_or(true) || win.is_minimized().unwrap_or(true) {
        return;
    }
    if let Some(b) = bounds_of(win) {
        *state.bounds.lock().unwrap() = Some(b);
    }
}

pub fn save(app: &AppHandle, file: &Path) {
    app.state::<Places>().save();
    let Some(win) = app.get_webview_window(MAIN) else { return };
    if !was_shown(app) {
        return;
    }
    let bounds = *app.state::<WindowState>().bounds.lock().unwrap();
    let maximized = win.is_maximized().unwrap_or(false);
    // A window that was only ever maximized still needs a size to go back to.
    let mut b = bounds.unwrap_or(Bounds { x: 80.0, y: 60.0, width: 1180.0, height: 760.0, maximized });
    b.maximized = maximized;
    if let Ok(json) = serde_json::to_vec(&b) {
        let _ = fs::write(file, json); // not important enough to report
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = (0.0, 0.0, 1920.0, 1080.0);

    fn saved(name: &str, json: &str) -> Option<Bounds> {
        let file = std::env::temp_dir().join(format!("pv-window-{}-{name}.json", std::process::id()));
        fs::write(&file, json).unwrap();
        let b = load(&file, &[SCREEN]);
        fs::remove_file(file).unwrap();
        b
    }

    #[test]
    fn reads_the_format_of_earlier_versions() {
        let b = saved("old", r#"{"x":100,"y":50,"width":1300,"height":800,"maximized":true}"#).unwrap();
        assert_eq!(b, Bounds { x: 100.0, y: 50.0, width: 1300.0, height: 800.0, maximized: true });
    }

    #[test]
    fn any_id_makes_a_valid_label() {
        assert_eq!(own_label("a-é"), "own-612dc3a9");
        assert_ne!(own_label("a"), own_label("A"));
        assert_eq!(unhex(&hex("a-é 1")).as_deref(), Some("a-é 1"));
        assert_eq!([unhex("6"), unhex("zz"), unhex("é1"), unhex("ff")], [None, None, None, None]);
    }

    #[test]
    fn open_windows_and_their_places_are_remembered() {
        let file = std::env::temp_dir().join(format!("pv-places-{}.json", std::process::id()));
        let places = Places::load(file.clone());
        let b = Bounds { x: 50.0, y: 60.0, width: 400.0, height: 500.0, maximized: false };
        places.set_open("own-61", true);
        places.set_open("own-62", true);
        places.all.lock().unwrap().get_mut("own-61").unwrap().bounds = Some(b);
        places.set_open("own-62", false);
        let again = Places::load(file.clone());
        fs::remove_file(file).unwrap();
        assert_eq!(again.open_ids(), ["a"]);
        assert_eq!(again.of("own-61", &[SCREEN]), Some(b));
        assert_eq!(again.of("own-61", &[(3000.0, 0.0, 800.0, 600.0)]), None, "that screen is gone");
        assert_eq!(again.of("own-62", &[SCREEN]), None);
    }

    #[test]
    fn ignores_positions_off_screen_and_broken_files() {
        assert!(saved("off", r#"{"x":4000,"y":50,"width":1300,"height":800}"#).is_none());
        assert!(saved("bad", "nope").is_none());
        assert_eq!(saved("small", r#"{"x":0,"y":0,"width":10,"height":10}"#).unwrap().width, MIN.0);
    }
}
