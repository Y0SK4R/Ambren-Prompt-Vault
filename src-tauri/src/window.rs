//! The windows: the main one (where it opens and when it's shown), and prompts in windows of their own.

use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Manager, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry};

pub const MAIN: &str = "main";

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

fn load(file: &Path, displays: &[Area]) -> Option<Bounds> {
    let mut b: Bounds = serde_json::from_slice(&fs::read(file).ok()?).ok()?;
    b.width = b.width.max(MIN.0);
    b.height = b.height.max(MIN.1);
    let visible = |&(x, y, w, h): &Area| b.x < x + w - 100.0 && b.x + b.width > x + 100.0 && b.y >= y - 10.0 && b.y < y + h - 100.0;
    displays.iter().any(visible).then_some(b)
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
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()))
        .visible(false) // until the page is drawn
        .decorations(false)
        .transparent(true)
        .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost") || cfg!(debug_assertions))
}

/// Window labels may only have a few kinds of characters; the ids of imported prompts can be anything.
fn own_label(id: &str) -> String {
    id.bytes().fold("own-".to_string(), |label, b| format!("{label}{b:02x}"))
}

/// Opens a prompt in a window of its own, or brings that window back. The page reads its id from `PV_OWN`.
pub fn open_own(app: &AppHandle, id: &str, title: &str, theme: Option<Theme>) -> tauri::Result<()> {
    let label = own_label(id);
    if let Some(win) = app.get_webview_window(&label) {
        reveal(&win);
        return Ok(());
    }
    window(app, &label, "renderer/own.html")
        .title(title)
        .theme(theme)
        .inner_size(460.0, 560.0)
        .min_inner_size(320.0, 260.0)
        .initialization_script(format!("window.PV_OWN = {};", serde_json::to_string(id)?))
        .build()?;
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
        .title("Prompt Vault")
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

pub fn was_shown(app: &AppHandle) -> bool {
    app.state::<WindowState>().shown.load(Ordering::SeqCst)
}

/// Call when the window moved or changed size.
pub fn remember(win: &tauri::Window) {
    let state = win.state::<WindowState>();
    if !state.shown.load(Ordering::SeqCst) || win.is_maximized().unwrap_or(true) || win.is_minimized().unwrap_or(true) {
        return;
    }
    if let (Ok(p), Ok(s), Ok(scale)) = (win.outer_position(), win.inner_size(), win.scale_factor()) {
        let (p, s) = (p.to_logical::<f64>(scale), s.to_logical::<f64>(scale));
        if s.width > 0.0 {
            *state.bounds.lock().unwrap() = Some(Bounds { x: p.x, y: p.y, width: s.width, height: s.height, maximized: false });
        }
    }
}

pub fn save(app: &AppHandle, file: &Path) {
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
    }

    #[test]
    fn ignores_positions_off_screen_and_broken_files() {
        assert!(saved("off", r#"{"x":4000,"y":50,"width":1300,"height":800}"#).is_none());
        assert!(saved("bad", "nope").is_none());
        assert_eq!(saved("small", r#"{"x":0,"y":0,"width":10,"height":10}"#).unwrap().width, MIN.0);
    }
}
