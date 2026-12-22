//! The native part of Prompt Vault: files, tray, global shortcut and lifecycle.
//! The page (src/renderer) can only use the commands below; src/renderer/api.js lists them.

mod fetch;
mod store;
mod voice;
mod window;

use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, Theme, WebviewWindow, WindowEvent,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Settings {
    theme: String,
    hotkey: String,
    close_to_tray: bool,
    launch_at_login: bool,
    link_previews: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            theme: "system".into(),
            hotkey: String::new(),
            close_to_tray: true,
            launch_at_login: false,
            link_previews: true,
        }
    }
}

impl Settings {
    /// None is what Windows uses.
    fn look(&self) -> Option<Theme> {
        match self.theme.as_str() {
            "light" => Some(Theme::Light),
            "dark" => Some(Theme::Dark),
            _ => None,
        }
    }
}

struct Vault {
    store: store::Store,
    fetcher: Option<fetch::Fetcher>,
    voice: Arc<voice::Voice>,
    settings: Mutex<Settings>,
    /// The folder of the last Markdown export, so the next one opens there.
    markdown_dir: Mutex<Option<PathBuf>>,
    start_hidden: bool,
    quitting: AtomicBool,
}

impl Vault {
    fn window_file(&self) -> PathBuf {
        self.store.dir.join("window-state.json")
    }
}

/// True when running from a loose .exe instead of an installed copy.
fn is_portable() -> bool {
    let exe = std::env::current_exe().unwrap_or_default();
    !exe.with_file_name("uninstall.exe").exists()
}

/* ---------- lifecycle ---------- */

fn toggle_window(app: &AppHandle) {
    let Some(win) = app.get_webview_window(window::MAIN) else { return };
    if window::in_front(&win) {
        let _ = win.hide();
    } else {
        window::show(app);
        let _ = app.emit("focus-search", ());
    }
}

/// Gives the page a moment to save, then ends the app. The page answers with `app_flushed`.
fn quit(app: &AppHandle) {
    let vault = app.state::<Vault>();
    if vault.quitting.swap(true, Ordering::SeqCst) {
        return;
    }
    window::save(app, &vault.window_file());
    let _ = app.emit("flush", ());
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(3));
        app.exit(0);
    });
}

fn show_tray_hint_once(app: &AppHandle) {
    let flag = app.state::<Vault>().store.dir.join(".tray-hint-shown");
    if flag.exists() || fs::write(&flag, "1").is_err() {
        return;
    }
    let _ = app
        .notification()
        .builder()
        .title("Prompt Vault is still running")
        .body("It lives in the system tray. Click its icon to open it, or right-click it to quit.")
        .show();
}

fn on_window_event(win: &tauri::Window, event: &WindowEvent) {
    if win.label() != window::MAIN {
        return; // a prompt's own window simply closes
    }
    let app = win.app_handle();
    match event {
        WindowEvent::Focused(on) => {
            let _ = app.emit("window-focus", on);
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => window::remember(win),
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let vault = app.state::<Vault>();
            if vault.settings.lock().unwrap().close_to_tray {
                window::save(app, &vault.window_file());
                let _ = win.hide();
                show_tray_hint_once(app);
            } else {
                quit(app);
            }
        }
        _ => {}
    }
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, label: &str| MenuItemBuilder::with_id(id, label).build(app);
    let menu = MenuBuilder::new(app)
        .items(&[&item("open", "Open Prompt Vault")?, &item("new", "New Prompt")?])
        .separator()
        .item(&item("quit", "Quit Prompt Vault")?)
        .build()?;
    TrayIconBuilder::with_id("main")
        .icon(tauri::image::Image::from_bytes(include_bytes!("../../assets/tray.png"))?)
        .tooltip("Prompt Vault")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => window::show(app),
            "new" => {
                window::show(app);
                let _ = app.emit("new-prompt", ());
            }
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                window::show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Uses the same registry entry as earlier versions, so turning this on or off also fixes their leftovers.
#[cfg(windows)]
fn set_launch_at_login(on: bool) -> std::io::Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    const NAME: &str = "com.promptvault.app";
    let (run, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")?;
    if on {
        run.set_value(NAME, &format!("\"{}\" --hidden", std::env::current_exe()?.display()))
    } else {
        match run.delete_value(NAME) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}

/* ---------- commands ---------- */

#[tauri::command]
fn app_info(app: AppHandle, vault: State<Vault>) -> Value {
    json!({
        "version": app.package_info().version.to_string(),
        "platform": std::env::consts::OS,
        "portable": is_portable(),
        "startHidden": vault.start_hidden,
        "dataPath": vault.store.file(),
    })
}

/// The page is drawn and ready to be seen.
#[tauri::command]
fn app_show_window(app: AppHandle) {
    window::show(&app);
}

#[tauri::command]
fn app_flushed(app: AppHandle, vault: State<Vault>) {
    if vault.quitting.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

#[tauri::command]
fn data_load(vault: State<Vault>) -> Option<Value> {
    vault.store.load()
}

#[tauri::command]
fn data_save(vault: State<Vault>, data: Value) -> Result<(), String> {
    vault.store.save(&data)
}

#[tauri::command]
fn settings_apply(app: AppHandle, vault: State<Vault>, settings: Settings) -> Value {
    for win in app.webview_windows().values() {
        let _ = win.set_theme(settings.look());
    }

    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();
    let hotkey_ok = settings.hotkey.is_empty() || shortcuts.register(settings.hotkey.as_str()).is_ok();

    #[cfg(windows)]
    if !is_portable() {
        if let Err(e) = set_launch_at_login(settings.launch_at_login) {
            eprintln!("Couldn't change open at login: {e}");
        }
    }

    *vault.settings.lock().unwrap() = settings;
    json!({ "hotkeyOk": hotkey_ok })
}

#[tauri::command]
fn clipboard_write(app: AppHandle, text: String) -> Result<(), String> {
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}

#[tauri::command]
async fn data_export(app: AppHandle, win: WebviewWindow, data: Value) -> Result<bool, String> {
    let dialog = app.dialog().file().set_parent(&win).set_title("Export Library").add_filter("Prompt Vault Library", &["json"]);
    let mut dialog = dialog.set_file_name("prompt-vault.json");
    if let Ok(dir) = app.path().document_dir() {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.blocking_save_file().and_then(|f| f.into_path().ok()) else { return Ok(false) };
    let json = serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())?;
    fs::write(file, json).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn data_import(app: AppHandle, win: WebviewWindow) -> Result<Option<Value>, String> {
    let dialog = app.dialog().file().set_parent(&win).set_title("Import Prompts").add_filter("Prompt Vault Library", &["json"]);
    let Some(file) = dialog.blocking_pick_file().and_then(|f| f.into_path().ok()) else { return Ok(None) };
    let read = fs::read(file).map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|e| e.to_string()));
    Ok(Some(match read {
        Ok(data) => json!({ "ok": true, "data": data }),
        Err(e) => json!({ "ok": false, "error": format!("That file isn’t a valid Prompt Vault library ({e}).") }),
    }))
}

/// A title like "v1.2 notes" looks like it has an extension, so only these count as one.
fn with_markdown_extension(file: PathBuf) -> PathBuf {
    let ext = file.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    if ["md", "markdown", "txt"].contains(&ext.as_str()) {
        return file;
    }
    let mut name = file.into_os_string();
    name.push(".md");
    name.into()
}

/// Saves one prompt as a Markdown file. The page builds the text; this only picks the place.
#[tauri::command]
async fn prompt_export_md(app: AppHandle, win: WebviewWindow, vault: State<'_, Vault>, file_name: String, text: String) -> Result<Option<Value>, String> {
    let mut dialog = app.dialog().file().set_parent(&win).set_title("Export as Markdown").set_file_name(file_name);
    dialog = dialog.add_filter("Markdown", &["md"]);
    let last = vault.markdown_dir.lock().unwrap().clone();
    if let Some(dir) = last.or_else(|| app.path().document_dir().ok()) {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.blocking_save_file().and_then(|f| f.into_path().ok()) else { return Ok(None) };
    let file = with_markdown_extension(file);
    if let Err(e) = fs::write(&file, text) {
        return Ok(Some(json!({ "ok": false, "error": e.to_string() })));
    }
    *vault.markdown_dir.lock().unwrap() = file.parent().map(PathBuf::from);
    Ok(Some(json!({ "ok": true, "name": file.file_name().unwrap_or_default().to_string_lossy() })))
}

#[tauri::command]
fn data_open_folder(app: AppHandle, vault: State<Vault>) -> Result<(), String> {
    app.opener().open_path(vault.store.dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Checked again here, because the address may come from an imported file.
#[tauri::command]
fn link_open(app: AppHandle, url: String) -> bool {
    fetch::web_url(&url).is_some_and(|u| app.opener().open_url(u.as_str(), None::<&str>).is_ok())
}

impl Vault {
    /// None when the user turned page visits off.
    fn online(&self) -> Option<&fetch::Fetcher> {
        self.fetcher.as_ref().filter(|_| self.settings.lock().unwrap().link_previews)
    }
}

#[tauri::command]
async fn link_page(vault: State<'_, Vault>, url: String) -> Result<Option<fetch::Page>, String> {
    let Some(fetcher) = vault.online() else { return Ok(None) };
    Ok(fetcher.page(&url).await)
}

#[tauri::command]
async fn link_icon(vault: State<'_, Vault>, url: String) -> Result<String, String> {
    let Some(fetcher) = vault.online() else { return Ok(String::new()) };
    Ok(fetcher.icon(&url).await)
}

#[tauri::command]
fn voice_status(vault: State<Vault>) -> Value {
    vault.voice.status()
}

/// False when it was cancelled. Tells the page how far it is with "voice-progress".
#[tauri::command]
async fn voice_download(app: AppHandle, vault: State<'_, Vault>) -> Result<bool, String> {
    vault
        .voice
        .download(|p| {
            let _ = app.emit("voice-progress", p);
        })
        .await
}

#[tauri::command]
fn voice_cancel_download(vault: State<Vault>) {
    vault.voice.cancel_download();
}

#[tauri::command]
async fn voice_delete(vault: State<'_, Vault>) -> Result<(), String> {
    vault.voice.delete()
}

/// Someone started to speak: have the model ready by the time they stop.
#[tauri::command]
async fn voice_prepare(vault: State<'_, Vault>) -> Result<(), String> {
    let voice = vault.voice.clone();
    let ready = tauri::async_runtime::spawn_blocking(move || voice.prepare().map(|_| ()));
    ready.await.map_err(|e| e.to_string())?
}

/// The body is the sound itself: 16-bit mono at 16 kHz. The language is in a header.
#[tauri::command]
async fn voice_transcribe(vault: State<'_, Vault>, request: tauri::ipc::Request<'_>) -> Result<Value, String> {
    let tauri::ipc::InvokeBody::Raw(sound) = request.body() else { return Err("No sound arrived.".into()) };
    let language = request.headers().get("x-language").and_then(|v| v.to_str().ok()).unwrap_or("auto").to_string();
    let (voice, sound) = (vault.voice.clone(), sound.clone());
    let text = tauri::async_runtime::spawn_blocking(move || voice.transcribe(&sound, &language));
    let (text, language) = text.await.map_err(|e| e.to_string())??;
    Ok(json!({ "text": text, "language": language }))
}

#[tauri::command]
fn win_minimize(win: WebviewWindow) {
    let _ = win.minimize();
}

#[tauri::command]
fn win_toggle_maximize(win: WebviewWindow) {
    let _ = if win.is_maximized().unwrap_or(false) { win.unmaximize() } else { win.maximize() };
}

#[tauri::command]
fn win_close(win: WebviewWindow) {
    let _ = win.close();
}

#[tauri::command]
fn win_start_drag(win: WebviewWindow) {
    let _ = win.start_dragging();
}

/// A page that's drawn asks for its own window to be seen.
#[tauri::command]
fn win_show(win: WebviewWindow) {
    window::reveal(&win);
}

#[tauri::command]
fn win_keep_on_top(win: WebviewWindow, on: bool) {
    let _ = win.set_always_on_top(on);
}

/// Opens a prompt in its own window. Async, because Windows can't make a window while it waits for this command.
#[tauri::command]
async fn own_open(app: AppHandle, vault: State<'_, Vault>, id: String, title: String) -> Result<(), String> {
    let theme = vault.settings.lock().unwrap().look();
    window::open_own(&app, &id, &title, theme).map_err(|e| e.to_string())
}

/// Passes messages between the main page, which keeps the library, and the prompts in their own windows.
#[tauri::command]
fn own_post(app: AppHandle, message: Value) {
    let _ = app.emit("own", message);
}

pub fn run() {
    tauri::Builder::default()
        // First, so that a second copy hands over to the running one before doing anything else.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| window::show(app)))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_window(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app = app.handle();
            // The same folder as versions built with Electron. PV_DATA_DIR is for tests.
            let dir = match std::env::var_os("PV_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().data_dir()?.join("Prompt Vault"),
            };
            let store = store::Store::new(dir);
            store.remove_old_caches();
            let voice = Arc::new(voice::Voice::new(store.dir.join("voice")));
            let start_hidden = std::env::args().any(|a| a == "--hidden");
            let vault = Vault {
                store,
                fetcher: fetch::Fetcher::new().ok(),
                voice,
                settings: Mutex::default(),
                markdown_dir: Mutex::default(),
                start_hidden,
                quitting: AtomicBool::new(false),
            };
            let window_file = vault.window_file();
            app.manage(vault);
            create_tray(app)?;
            window::create(app, &window_file)?;

            // The page asks to be shown once it's drawn. If it never does, show whatever there is.
            if !start_hidden {
                let app = app.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(8));
                    if !window::was_shown(&app) {
                        window::show(&app);
                    }
                });
            }
            Ok(())
        })
        .on_window_event(on_window_event)
        .invoke_handler(tauri::generate_handler![
            app_info,
            app_show_window,
            app_flushed,
            data_load,
            data_save,
            data_export,
            data_import,
            data_open_folder,
            settings_apply,
            clipboard_write,
            prompt_export_md,
            link_open,
            link_page,
            link_icon,
            voice_status,
            voice_download,
            voice_cancel_download,
            voice_delete,
            voice_prepare,
            voice_transcribe,
            win_minimize,
            win_toggle_maximize,
            win_close,
            win_start_drag,
            win_show,
            win_keep_on_top,
            own_open,
            own_post
        ])
        .run(tauri::generate_context!())
        .expect("Prompt Vault couldn't start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markdown_files_get_an_extension() {
        let f = |s: &str| with_markdown_extension(PathBuf::from(s)).to_string_lossy().into_owned();
        assert_eq!(f("a.md"), "a.md");
        assert_eq!(f("a.TXT"), "a.TXT");
        assert_eq!(f("v1.2 notes"), "v1.2 notes.md");
    }

    #[test]
    fn every_shortcut_offered_in_settings_is_understood() {
        let page = include_str!("../../src/renderer/app.js");
        let list = &page[page.find("const HOTKEYS").unwrap()..];
        let list = &list[..list.find("];").unwrap()];
        let keys: Vec<_> = list.split("value: '").skip(1).map(|s| s.split('\'').next().unwrap()).filter(|k| !k.is_empty()).collect();
        assert!(keys.len() > 1);
        for key in keys {
            assert!(key.parse::<tauri_plugin_global_shortcut::Shortcut>().is_ok(), "{key}");
        }
    }

    #[test]
    fn settings_from_older_versions_get_defaults() {
        let s: Settings = serde_json::from_str(r#"{"theme":"dark","closeToTray":false,"sort":"title"}"#).unwrap();
        assert_eq!(s.theme, "dark");
        assert!(!s.close_to_tray && s.link_previews);
    }
}
