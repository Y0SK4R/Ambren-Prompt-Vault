//! The main window: where it opens, when it's shown, and what it looks like.

use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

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

pub fn create(app: &AppHandle, state_file: &Path) -> tauri::Result<WebviewWindow> {
    let saved = load(state_file, &displays(app));
    app.manage(WindowState { bounds: Mutex::new(saved), shown: AtomicBool::new(false) });

    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("renderer/index.html".into()))
        .title("Prompt Vault")
        .min_inner_size(MIN.0, MIN.1)
        .visible(false)
        .decorations(false)
        .transparent(true)
        .disable_drag_drop_handler() // it would swallow dragging prompts onto categories
        .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost") || cfg!(debug_assertions));
    builder = match saved {
        Some(b) => builder.inner_size(b.width, b.height).position(b.x, b.y),
        None => builder.inner_size(1180.0, 760.0).center(),
    };
    let win = builder.build()?;

    #[cfg(windows)]
    if material_supported() {
        use tauri::window::{Effect, EffectsBuilder};
        win.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).build())?;
    }
    Ok(win)
}

/// Translucent (acrylic) windows need Windows 11 22H2 (build 22621) or newer,
/// and "Transparency effects" turned on in Windows' settings.
pub fn material_supported() -> bool {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let personalize = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
        let effects = personalize.and_then(|k| k.get_value::<u32, _>("EnableTransparency")).unwrap_or(1);
        effects != 0 && windows_version::OsVersion::current().build >= 22621
    }
    #[cfg(not(windows))]
    false
}

pub fn show(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let state = app.state::<WindowState>();
    let first = !state.shown.swap(true, Ordering::SeqCst);
    let maximize = first && state.bounds.lock().unwrap().is_some_and(|b| b.maximized);
    if maximize {
        let _ = win.maximize();
    }
    if win.is_minimized().unwrap_or(false) {
        let _ = win.unminimize();
    }
    let _ = win.show();
    let _ = win.set_focus();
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
    let Some(win) = app.get_webview_window("main") else { return };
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
    fn ignores_positions_off_screen_and_broken_files() {
        assert!(saved("off", r#"{"x":4000,"y":50,"width":1300,"height":800}"#).is_none());
        assert!(saved("bad", "nope").is_none());
        assert_eq!(saved("small", r#"{"x":0,"y":0,"width":10,"height":10}"#).unwrap().width, MIN.0);
    }
}
