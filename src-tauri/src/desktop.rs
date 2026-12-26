//! Ambren on a computer: windows, tray, global shortcut, voice and lifecycle.

use crate::{
    backup, common,
    common::{Core, Shared},
    keys,
    link::host::{Ask, Host, News},
    taskbar, texts, travel, update, voice, window,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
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
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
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
    /// What the shortcut brings up: "bar" or "app".
    hotkey_opens: String,
    /// Saving what was copied: "double" is Ctrl+C twice, or a shortcut. Empty is off.
    save_keys: String,
    /// The dock on the desktop: "off", "desktop" or "top".
    desktop_dock: String,
    /// The speech model: "accurate" or "fast".
    voice_model: String,
    /// The page's language: "en" or "es".
    language: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            theme: "system".into(),
            hotkey: String::new(),
            close_to_tray: true,
            launch_at_login: false,
            link_previews: true,
            hotkey_opens: "bar".into(),
            save_keys: String::new(),
            desktop_dock: "off".into(),
            voice_model: "accurate".into(),
            language: "en".into(),
        }
    }
}

/// True when the page is in Spanish. Set by `settings_apply`.
static SPANISH: AtomicBool = AtomicBool::new(false);

/// The text for the parts Windows shows: the tray, the taskbar and the file dialogs.
pub(crate) fn say(en: &'static str, es: &'static str) -> &'static str {
    if SPANISH.load(Ordering::Relaxed) {
        es
    } else {
        en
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

pub(crate) struct Vault {
    core: Shared,
    voice: Arc<voice::Voice>,
    settings: Mutex<Settings>,
    /// The folder of the last Markdown export, so the next one opens there.
    markdown_dir: Mutex<Option<PathBuf>>,
    pub start_hidden: bool,
    /// What the app was started for, until the page asks.
    asked: Mutex<Option<Value>>,
    /// An update that's downloaded and checked.
    update: Mutex<Option<(update::Release, PathBuf)>>,
    quitting: AtomicBool,
}

impl Vault {
    fn window_file(&self) -> PathBuf {
        self.core.store.dir.join("window-state.json")
    }
}

/// What the arguments ask for: a click in the taskbar's menu starts the app with them.
fn asked(args: &[String]) -> Option<Value> {
    args.iter().find_map(|a| match a.as_str() {
        "--new" => Some(json!({ "do": "new" })),
        "--find" => Some(json!({ "do": "find" })),
        _ => a.strip_prefix("--copy=").and_then(window::unhex).map(|id| json!({ "do": "copy", "id": id })),
    })
}

/// True when running from a loose .exe instead of an installed copy.
fn is_portable() -> bool {
    let exe = std::env::current_exe().unwrap_or_default();
    !exe.with_file_name("uninstall.exe").exists()
}

/* ---------- lifecycle ---------- */

/// Starting the app while it runs ends up here.
fn started_again(app: &AppHandle, args: &[String]) {
    match asked(args) {
        Some(what) if what["do"] == "find" => toggle_bar(app),
        Some(what) => {
            window::show(app);
            let _ = app.emit("asked", what);
        }
        None => window::show(app),
    }
    sync_desk(app);
}

fn toggle_bar(app: &AppHandle) {
    let theme = app.state::<Vault>().settings.lock().unwrap().look();
    window::toggle_bar(app, None, theme);
}

/// Shows or hides the dock on the desktop, after the main window came or went.
fn sync_desk(app: &AppHandle) {
    let settings = app.state::<Vault>().settings.lock().unwrap().clone();
    window::sync_desk(app, &settings.desktop_dock, settings.look());
}

fn show_main(app: &AppHandle) {
    window::show(app);
    sync_desk(app);
}

fn hide_main(app: &AppHandle) {
    window::hide(app);
    sync_desk(app);
}

fn on_shortcut(app: &AppHandle) {
    if app.state::<Vault>().settings.lock().unwrap().hotkey_opens == "app" {
        toggle_window(app);
    } else {
        toggle_bar(app);
    }
}

/// Hands what's on the clipboard to the page, which saves it. An empty text when there's nothing to save.
fn save_copied(app: &AppHandle) {
    #[cfg(windows)]
    if keys::is_private() {
        return;
    }
    let read = || app.clipboard().read_text().ok();
    // The clipboard can be in use by another program for a moment.
    let text = read().or_else(|| {
        thread::sleep(Duration::from_millis(150));
        read()
    });
    let _ = app.emit_to(window::MAIN, "save-copied", text.unwrap_or_default());
}

fn toggle_window(app: &AppHandle) {
    let Some(win) = app.get_webview_window(window::MAIN) else { return };
    if window::in_front(&win) {
        hide_main(app);
    } else {
        show_main(app);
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
    let flag = app.state::<Vault>().core.store.dir.join(".tray-hint-shown");
    if flag.exists() || fs::write(&flag, "1").is_err() {
        return;
    }
    let _ = app
        .notification()
        .builder()
        .title(say("Ambren is still running", "Ambren sigue en marcha"))
        .body(say(
            "It lives in the system tray. Click its icon to open it, or right-click it to quit.",
            "Vive en la bandeja del sistema. Haz clic en su icono para abrirla, o clic derecho para salir.",
        ))
        .show();
}

fn on_window_event(win: &tauri::Window, event: &WindowEvent) {
    if win.label() != window::MAIN {
        match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => window::remember_place(win),
            // Those that are open when the app ends come back with it.
            WindowEvent::Destroyed if !win.state::<Vault>().quitting.load(Ordering::SeqCst) => window::forget_open(win),
            _ => {}
        }
        return;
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
                hide_main(app);
                show_tray_hint_once(app);
            } else {
                quit(app);
            }
        }
        _ => {}
    }
}

/// The tray's menu, in the page's language.
fn tray_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let item = |id: &str, label: &str| MenuItemBuilder::with_id(id, label).build(app);
    MenuBuilder::new(app)
        .items(&[
            &item("open", say("Open Ambren", "Abrir Ambren"))?,
            &item("find", say("Find a Prompt", "Buscar un prompt"))?,
            &item("new", say("New Prompt", "Nuevo prompt"))?,
        ])
        .separator()
        .item(&item("quit", say("Quit Ambren", "Salir de Ambren"))?)
        .build()
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id("main")
        .icon(tauri::image::Image::from_bytes(include_bytes!("../../assets/tray.png"))?)
        .tooltip("Ambren")
        .menu(&tray_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "find" => toggle_bar(app),
            "new" => {
                show_main(app);
                let _ = app.emit("new-prompt", ());
            }
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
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
        "travel": travel::dir().is_some(),
        "asked": vault.asked.lock().unwrap().take(),
        "startHidden": vault.start_hidden,
        "dataPath": vault.core.store.file(),
    })
}

/// The page is drawn and ready to be seen.
#[tauri::command]
fn app_show_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
fn app_flushed(app: AppHandle, vault: State<Vault>) {
    if vault.quitting.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

/// A backup from anywhere on the computer. None when nothing was chosen.
#[tauri::command]
async fn backup_pick(app: AppHandle, win: WebviewWindow) -> Result<Option<Value>, String> {
    let dialog = app
        .dialog()
        .file()
        .set_parent(&win)
        .set_title(say("Choose a Backup", "Elegir una copia de seguridad"))
        .add_filter(say("Ambren Backup", "Copia de Ambren"), &[backup::KIND]);
    dialog.blocking_pick_file().and_then(|f| f.into_path().ok()).map(|f| backup::read(&f)).transpose()
}

/// Where backups should go. None when nothing was chosen.
#[tauri::command]
async fn backup_folder(app: AppHandle, win: WebviewWindow) -> Option<PathBuf> {
    let title = say("Choose a Folder for Backups", "Elegir una carpeta para las copias de seguridad");
    app.dialog().file().set_parent(&win).set_title(title).blocking_pick_folder()?.into_path().ok()
}

#[tauri::command]
fn settings_apply(app: AppHandle, vault: State<Vault>, settings: Settings) -> Value {
    for win in app.webview_windows().values() {
        let _ = win.set_theme(settings.look());
    }

    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();
    let hotkey_ok = settings.hotkey.is_empty() || shortcuts.register(settings.hotkey.as_str()).is_ok();
    let save_ok = matches!(settings.save_keys.as_str(), "" | "double") || shortcuts.register(settings.save_keys.as_str()).is_ok();

    #[cfg(windows)]
    if !is_portable() {
        if let Err(e) = set_launch_at_login(settings.launch_at_login) {
            eprintln!("Couldn't change open at login: {e}");
        }
    }

    vault.voice.choose(&settings.voice_model);
    vault.core.previews.store(settings.link_previews, Ordering::Relaxed);
    let spanish = settings.language == "es";
    if SPANISH.swap(spanish, Ordering::Relaxed) != spanish {
        // Same icon, new texts: the menu is replaced, not a second icon made.
        if let Some(tray) = app.tray_by_id("main") {
            if let Ok(menu) = tray_menu(&app) {
                let _ = tray.set_menu(Some(menu));
            }
        }
        let _ = app.run_on_main_thread(taskbar::refresh);
    }
    *vault.settings.lock().unwrap() = settings;
    sync_desk(&app);
    json!({ "hotkeyOk": hotkey_ok, "saveOk": save_ok })
}

#[tauri::command]
async fn data_export(app: AppHandle, win: WebviewWindow, data: Value) -> Result<bool, String> {
    let dialog = app
        .dialog()
        .file()
        .set_parent(&win)
        .set_title(say("Export Library", "Exportar la biblioteca"))
        .add_filter(say("Ambren Library", "Biblioteca de Ambren"), &["json"]);
    let mut dialog = dialog.set_file_name("ambren.json");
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
    let dialog = app
        .dialog()
        .file()
        .set_parent(&win)
        .set_title(say("Import Prompts", "Importar prompts"))
        .add_filter(say("Ambren Library", "Biblioteca de Ambren"), &["json"]);
    let Some(file) = dialog.blocking_pick_file().and_then(|f| f.into_path().ok()) else { return Ok(None) };
    let read = fs::read(file).map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|e| e.to_string()));
    Ok(Some(match read {
        Ok(data) => json!({ "ok": true, "data": data }),
        Err(e) => json!({ "ok": false, "error": format!("That file isn’t a valid Ambren library ({e}).") }),
    }))
}

/// Text files with prompts or links in them. None when nothing was chosen.
#[tauri::command]
async fn texts_import(app: AppHandle, win: WebviewWindow) -> Option<Value> {
    let dialog = app
        .dialog()
        .file()
        .set_parent(&win)
        .set_title(say("Choose Text Files", "Elegir archivos de texto"))
        .add_filter(say("Text files", "Archivos de texto"), &texts::KINDS);
    let files: Vec<_> = dialog.blocking_pick_files()?.into_iter().filter_map(|f| f.into_path().ok()).collect();
    let (texts, left) = texts::read(&files);
    Some(json!({ "files": texts, "unreadable": left }))
}

/// Puts the app and the library on a USB stick, in a folder the user chooses.
#[tauri::command]
async fn travel_pack(app: AppHandle, win: WebviewWindow, vault: State<'_, Vault>) -> Result<Option<Value>, String> {
    let dialog = app.dialog().file().set_parent(&win).set_title(say("Choose the USB Stick", "Elegir la memoria USB"));
    let Some(place) = dialog.blocking_pick_folder().and_then(|f| f.into_path().ok()) else { return Ok(None) };
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let (folder, new) = travel::pack(&exe, &vault.core.store, &place).map_err(|e| format!("Couldn’t copy to that place: {e}"))?;
    Ok(Some(json!({ "folder": folder, "new": new })))
}

/// The latest version when it's newer than this one, or null. `tried` means that installing it was started before.
#[tauri::command]
async fn update_check(app: AppHandle, vault: State<'_, Vault>) -> Result<Option<Value>, String> {
    let Some(release) = update::check(&app.package_info().version.to_string()).await? else { return Ok(None) };
    let tried = fs::read_to_string(vault.core.store.dir.join(TRIED)).is_ok_and(|v| v == release.version);
    let ready = vault.update.lock().unwrap().as_ref().is_some_and(|(r, _)| *r == release);
    Ok(Some(json!({ "version": release.version, "page": release.page, "tried": tried, "ready": ready, "canInstall": !is_portable() })))
}

const TRIED: &str = ".update-tried";

/// Gets the installer of the latest version ready. Tells the page how far it is with "update-progress".
#[tauri::command]
async fn update_download(app: AppHandle, vault: State<'_, Vault>) -> Result<bool, String> {
    let Some(release) = update::check(&app.package_info().version.to_string()).await? else { return Ok(false) };
    let file = update::download(&release, std::env::temp_dir().join("Ambren Update"), |p| {
        let _ = app.emit("update-progress", p);
    });
    let file = file.await?;
    *vault.update.lock().unwrap() = Some((release, file));
    Ok(true)
}

/// Ends the app and starts the installer, which opens it again. The page has saved everything.
#[tauri::command]
fn update_install(app: AppHandle, vault: State<Vault>, hidden: bool) -> Result<(), String> {
    let ready = vault.update.lock().unwrap().clone();
    let Some((release, file)) = ready else { return Err("The update isn’t downloaded yet.".into()) };
    let _ = fs::write(vault.core.store.dir.join(TRIED), &release.version);
    update::install(&file, hidden).map_err(|e| format!("Couldn’t start the installer: {e}"))?;
    vault.quitting.store(true, Ordering::SeqCst);
    window::save(&app, &vault.window_file());
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) {
    let _ = app.notification().builder().title(title).body(body).show();
}

/// The latest prompts, for the menu of the taskbar button: [[id, name]].
#[tauri::command]
fn taskbar_latest(app: AppHandle, latest: Vec<(String, String)>) {
    // Windows cuts off longer arguments.
    let items = latest.into_iter().filter(|(id, _)| id.len() <= 100).map(|(id, name)| (name, format!("--copy={}", window::hex(&id)))).collect();
    let _ = app.run_on_main_thread(move || taskbar::fill(items));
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
    let mut dialog = app.dialog().file().set_parent(&win).set_title(say("Export as Markdown", "Exportar como Markdown")).set_file_name(file_name);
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
    app.opener().open_path(vault.core.store.dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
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
    let live = request.headers().get("x-live").is_some_and(|v| v == "1");
    let (voice, sound) = (vault.voice.clone(), sound.clone());
    let text = tauri::async_runtime::spawn_blocking(move || voice.transcribe(&sound, &language, live));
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

/// The prompts that had a window of their own when the app was last used.
#[tauri::command]
fn own_left_open(places: State<window::Places>) -> Vec<String> {
    places.open_ids()
}

/// Puts a window at the "left" or "right" of the screen, or "back".
#[tauri::command]
fn win_snap(win: WebviewWindow, side: String) {
    let _ = window::snap(&win, &side);
}

/// The quick bar: opens it with a prompt, to fill in its blanks.
#[tauri::command]
async fn bar_open(app: AppHandle, vault: State<'_, Vault>, id: Option<String>) -> Result<(), String> {
    let theme = vault.settings.lock().unwrap().look();
    window::toggle_bar(&app, id, theme);
    Ok(())
}

#[tauri::command]
fn bar_ready(app: AppHandle, win: WebviewWindow) {
    window::place_bar(&app, &win);
}

#[tauri::command]
fn bar_hide(win: WebviewWindow) {
    window::hide_bar(&win);
}

/// Pastes into the program that was used before the quick bar, and puts the bar away when that worked. See `keys::paste_into`.
#[tauri::command]
async fn bar_paste(win: WebviewWindow) -> &'static str {
    let done = tauri::async_runtime::spawn_blocking(|| keys::paste_into(window::BEFORE.load(Ordering::Relaxed))).await.unwrap_or("failed");
    if done == "pasted" {
        window::hide_bar(&win);
    }
    done
}

/// A short message on top of the other programs.
#[tauri::command]
async fn note_show(app: AppHandle, vault: State<'_, Vault>, what: Value) -> Result<(), String> {
    let theme = vault.settings.lock().unwrap().look();
    window::show_note(&app, what, theme);
    Ok(())
}

#[tauri::command]
fn note_ready(app: AppHandle, win: WebviewWindow) {
    window::place_note(&app, &win);
}

#[tauri::command]
fn note_hide(win: WebviewWindow) {
    window::hide_bar(&win);
}

/// The dock on the desktop is drawn, or has another size.
#[tauri::command]
fn desk_fit(app: AppHandle, win: WebviewWindow, width: f64, height: f64) {
    let _ = window::fit_desk(&app, &win, width, height);
    sync_desk(&app);
}

/// The main window from one of the small ones, and what to do there.
#[tauri::command]
fn main_show(app: AppHandle, what: Option<Value>) {
    show_main(&app);
    if let Some(what) = what {
        let _ = app.emit("asked", what);
    }
}

/// Passes messages between the main page, which keeps the library, and the prompts in their own windows.
#[tauri::command]
fn own_post(app: AppHandle, message: Value) {
    let _ = app.emit("own", message);
}

/* ---------- phones ---------- */

struct Phones {
    host: Arc<Host>,
    /// Questions the page hasn't taken yet, by number.
    asked: Arc<Mutex<HashMap<u64, Ask>>>,
}

impl Phones {
    /// The page answers what phones ask, because it has the library. It hears about them with "phones".
    fn new(app: &AppHandle, core: &Core) -> Phones {
        let asked = Arc::new(Mutex::new(HashMap::new()));
        let (waiting, app, next) = (asked.clone(), app.clone(), AtomicU64::new(1));
        let host = Host::new(core.store.dir.join("devices.json"), move |news| match news {
            News::Devices(new) => {
                let _ = app.emit("phones", json!({ "what": "devices", "new": new }));
            }
            News::Ask(ask) => {
                let n = next.fetch_add(1, Ordering::Relaxed);
                waiting.lock().unwrap().insert(n, ask);
                let _ = app.emit("phones", json!({ "what": "ask", "n": n }));
            }
        });
        let listening = host.clone();
        tauri::async_runtime::spawn(async move { listening.sync().await });
        Phones { host, asked }
    }
}

#[tauri::command]
fn phones_list(phones: State<Phones>) -> Value {
    phones.host.devices()
}

/// A new code to scan: { code, seconds }, or null when there's no room for another device.
#[tauri::command]
async fn phones_offer(phones: State<'_, Phones>) -> Result<Value, String> {
    phones.host.offer().await
}

#[tauri::command]
async fn phones_end_offer(phones: State<'_, Phones>) -> Result<(), String> {
    phones.host.end_offer().await;
    Ok(())
}

#[tauri::command]
async fn phones_drop(core: State<'_, Shared>, phones: State<'_, Phones>, id: String, lost: bool) -> Result<(), String> {
    phones.host.drop_device(&id, lost);
    phones.host.sync().await?;
    core.store.save_peer(&id, &Value::Null).map_err(|e| e.to_string())
}

/// What a phone asked: { device, message }. Null when it was taken already.
#[tauri::command]
fn phones_take(phones: State<Phones>, n: u64) -> Value {
    let mut asked = phones.asked.lock().unwrap();
    asked.retain(|_, a| !a.reply.is_closed());
    let Some(ask) = asked.get_mut(&n) else { return Value::Null };
    json!({ "device": ask.device, "message": ask.message.take() })
}

#[tauri::command]
fn phones_answer(phones: State<Phones>, n: u64, answer: Value) {
    if let Some(ask) = phones.asked.lock().unwrap().remove(&n) {
        let _ = ask.reply.send(answer);
    }
}

pub fn run() {
    taskbar::set_app_id();
    tauri::Builder::default()
        // First, so that a second copy hands over to the running one before doing anything else.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| started_again(app, &args)))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let save = app.state::<Vault>().settings.lock().unwrap().save_keys.parse().is_ok_and(|s: Shortcut| s == *shortcut);
                    if save {
                        save_copied(app);
                    } else {
                        on_shortcut(app);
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
            // The app was called Prompt Vault up to 2.0, and the library stays where it is. PV_DATA_DIR is for tests.
            let dir = match std::env::var_os("PV_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => match travel::dir() {
                    Some(dir) => {
                        let _ = window::BROWSER_DIR.set(dir.join("browser"));
                        dir
                    }
                    None => app.path().data_dir()?.join("Prompt Vault"),
                },
            };
            let core = Core::new(dir);
            core.store.remove_old_caches();
            let voice = Arc::new(voice::Voice::new(core.store.dir.join("voice")));
            app.manage(core.clone());
            app.manage(Phones::new(app, &core));
            let start_hidden = std::env::args().any(|a| a == "--hidden");
            let vault = Vault {
                core,
                voice,
                settings: Mutex::default(),
                markdown_dir: Mutex::default(),
                start_hidden,
                asked: Mutex::new(asked(&std::env::args().collect::<Vec<_>>())),
                update: Mutex::default(),
                quitting: AtomicBool::new(false),
            };
            let window_file = vault.window_file();
            app.manage(window::Places::load(vault.core.store.dir.join("prompt-windows.json")));
            app.manage(vault);
            create_tray(app)?;
            #[cfg(windows)]
            {
                let (on, then) = (app.clone(), app.clone());
                keys::on_double_copy(move || on.state::<Vault>().settings.lock().unwrap().save_keys == "double", move || save_copied(&then));
            }
            window::create(app, &window_file)?;

            // The page asks to be shown once it's drawn. If it never does, show whatever there is.
            if !start_hidden {
                let app = app.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(8));
                    if !window::was_shown(&app) {
                        show_main(&app);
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
            common::data_load,
            common::data_save,
            data_export,
            data_import,
            data_open_folder,
            common::kept_load,
            common::kept_save,
            common::peer_load,
            common::peer_save,
            phones_list,
            phones_offer,
            phones_end_offer,
            phones_drop,
            phones_take,
            phones_answer,
            common::backup_make,
            common::backup_list,
            common::backup_read,
            backup_pick,
            backup_folder,
            settings_apply,
            common::clipboard_write,
            prompt_export_md,
            common::link_open,
            common::link_page,
            common::link_icon,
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
            own_post,
            own_left_open,
            win_snap,
            bar_open,
            bar_ready,
            bar_hide,
            bar_paste,
            note_show,
            note_ready,
            note_hide,
            desk_fit,
            main_show,
            texts_import,
            travel_pack,
            update_check,
            update_download,
            update_install,
            taskbar_latest,
            notify,
        ])
        .run(tauri::generate_context!())
        .expect("Ambren couldn't start");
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
        let keys: Vec<_> = ["const HOTKEYS", "const SAVE_KEYS"]
            .iter()
            .flat_map(|name| {
                let list = &page[page.find(name).unwrap()..];
                let list = &list[..list.find("];").unwrap()];
                list.split("value: '").skip(1).map(|s| s.split('\'').next().unwrap())
            })
            .filter(|k| !matches!(*k, "" | "double"))
            .collect();
        assert!(keys.len() > 4);
        for key in keys {
            assert!(key.parse::<tauri_plugin_global_shortcut::Shortcut>().is_ok(), "{key}");
        }
    }

    #[test]
    fn arguments_say_what_to_do() {
        let f = |args: &[&str]| asked(&args.iter().map(|a| a.to_string()).collect::<Vec<_>>());
        assert_eq!(f(&["app.exe", "--copy=6162"]), Some(json!({ "do": "copy", "id": "ab" })));
        assert_eq!(f(&["app.exe", "--new"]), Some(json!({ "do": "new" })));
        assert_eq!(f(&["app.exe", "--hidden"]), None);
        assert_eq!(f(&["app.exe", "--copy=x"]), None);
    }

    #[test]
    fn settings_from_older_versions_get_defaults() {
        let s: Settings = serde_json::from_str(r#"{"theme":"dark","closeToTray":false,"sort":"title"}"#).unwrap();
        assert_eq!(s.theme, "dark");
        assert!(!s.close_to_tray && s.link_previews);
    }
}
