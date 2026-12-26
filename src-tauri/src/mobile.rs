//! Ambren on a phone. What Android itself has to do is in gen/android, in AmbrenPlugin.kt.

use crate::{
    backup, common,
    common::{Core, Shared},
    link::phone::Phone,
    read, update,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{atomic::Ordering, Mutex},
};
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, Wry,
};

struct Android(PluginHandle<Wry>);

impl Android {
    async fn ask(&self, what: &str, with: Value) -> Result<Value, String> {
        self.0.run_mobile_plugin_async::<Value>(what, with).await.map_err(|e| e.to_string())
    }
}

fn android() -> TauriPlugin<Wry> {
    Builder::new("ambren")
        .setup(|app, api| {
            app.manage(Android(api.register_android_plugin("com.promptvault.app", "AmbrenPlugin")?));
            Ok(())
        })
        .build()
}

#[tauri::command]
fn app_info(app: AppHandle, core: State<Shared>, phone: State<Phone>) -> Value {
    json!({
        "version": app.package_info().version.to_string(),
        "platform": "android",
        "portable": false,
        "computer": phone.computer(),
        "dataPath": core.store.file(),
    })
}

/// The page is drawn. Returns { name, room, lock }: what the phone is called, the room its bars take,
/// and { on, after, able } of the fingerprint lock.
#[tauri::command]
async fn phone_ready(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("ready", json!({})).await
}

#[tauri::command]
async fn phone_shared(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("shared", json!({})).await
}

/// A small tap in the hand: "tap", "done" or "hold"; `how` is "light", "normal" or "strong".
#[tauri::command]
async fn phone_buzz(android: State<'_, Android>, kind: String, how: String) -> Result<Value, String> {
    android.ask("buzz", json!({ "kind": kind, "how": how })).await
}

/// The app's language, "en" or "es". Android keeps it, and the widget takes it.
#[tauri::command]
async fn phone_language(android: State<'_, Android>, language: String) -> Result<Value, String> {
    android.ask("language", json!({ "language": language })).await
}

/// The bubble over other apps. Returns { on }; `ask` opens Android's page to allow it when that's needed.
#[tauri::command]
async fn phone_float(android: State<'_, Android>, on: bool, ask: bool) -> Result<Value, String> {
    android.ask("float", json!({ "on": on, "ask": ask })).await
}

/// Asks Android to add the tile to the quick settings. Returns { there }.
#[tauri::command]
async fn phone_tile(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("tile", json!({})).await
}

/// Copies a text together with its formatting, for apps that can use it.
#[tauri::command]
async fn phone_copy(android: State<'_, Android>, text: String, html: String) -> Result<Value, String> {
    android.ask("copy", json!({ "text": text, "html": html })).await
}

/// Whether what's behind Android's own bars is dark, so that their icons can be read.
#[tauri::command]
async fn phone_bars(android: State<'_, Android>, dark: bool) -> Result<Value, String> {
    android.ask("bars", json!({ "dark": dark })).await
}

/// Turns the fingerprint lock on or off, or changes after how many minutes it asks. Returns how it is now.
#[tauri::command]
async fn phone_lock(android: State<'_, Android>, on: bool, after: u32) -> Result<Value, String> {
    android.ask("lock", json!({ "on": on, "after": after })).await
}

/// What the widget shows, as text. None while it may not show anything.
#[tauri::command]
async fn phone_widget(android: State<'_, Android>, list: Option<String>) -> Result<Value, String> {
    android.ask("widget", json!({ "list": list })).await
}

/// What was copied from the widget since the last time: { list: ["id time"] }.
#[tauri::command]
async fn phone_used(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("used", json!({})).await
}

/// A place for one file on its way to somewhere else, empty again.
fn passing(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("out");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(name);
    let _ = fs::remove_file(&file);
    Ok(file)
}

/// The text in a picture from the "camera", the "gallery" or another app ("shared"). None when none was
/// chosen. The picture itself isn't kept.
#[tauri::command]
async fn picture_text(app: AppHandle, android: State<'_, Android>, from: String) -> Result<Option<String>, String> {
    let file = passing(&app, "picture")?;
    let made = android.ask("picture", json!({ "from": from, "to": file })).await;
    let pixels = fs::read(&file);
    let _ = fs::remove_file(&file);
    let made = made?;
    let (Some(width), Some(height)) = (made["width"].as_u64(), made["height"].as_u64()) else { return Ok(None) };
    let _ = app.emit("reading", ());
    let picture = read::Picture { width: width as usize, height: height as usize, pixels: pixels.map_err(|e| e.to_string())? };
    let reading = tauri::async_runtime::spawn_blocking(move || read::Reader::new()?.text(&picture));
    reading.await.map_err(|e| e.to_string())?.map(Some)
}

/* ---------- backups ---------- */

/// Android gives an address for a folder that the user chose, and only Android can work with that.
fn is_chosen(folder: &str) -> bool {
    folder.starts_with("content:")
}

#[tauri::command]
async fn backup_make(app: AppHandle, core: State<'_, Shared>, android: State<'_, Android>, folder: String, name: String, data: Value) -> Result<u64, String> {
    if !is_chosen(&folder) {
        return backup::make(&common::backups_in(&core, ""), &name, &data);
    }
    let file = passing(&app, "backup")?;
    let alone = file.with_file_name("backups");
    let size = backup::make(&alone, &name, &data)?;
    let put = android.ask("folderPut", json!({ "folder": folder, "file": alone.join(&name), "name": name })).await;
    let _ = fs::remove_dir_all(&alone);
    put?;
    let there = android.ask("folderList", json!({ "folder": folder })).await?;
    let names: Vec<String> = there["files"].as_array().into_iter().flatten().filter_map(|f| f["name"].as_str().map(String::from)).collect();
    let old = backup::extra(&names);
    if !old.is_empty() {
        android.ask("folderDrop", json!({ "folder": folder, "names": old })).await?;
    }
    Ok(size)
}

#[tauri::command]
async fn backup_list(core: State<'_, Shared>, android: State<'_, Android>, folder: String) -> Result<Value, String> {
    if !is_chosen(&folder) {
        return Ok(backup::list(&common::backups_in(&core, "")));
    }
    let there = android.ask("folderList", json!({ "folder": folder })).await?;
    let mut files: Vec<Value> = there["files"].as_array().into_iter().flatten().filter(|f| f["name"].as_str().is_some_and(backup::is_name)).cloned().collect();
    files.sort_by(|a, b| b["name"].as_str().cmp(&a["name"].as_str()));
    Ok(files.into())
}

fn open_once(file: &Path) -> Result<Value, String> {
    let data = backup::read(file);
    let _ = fs::remove_file(file);
    data
}

#[tauri::command]
async fn backup_read(app: AppHandle, core: State<'_, Shared>, android: State<'_, Android>, folder: String, name: String) -> Result<Value, String> {
    if !backup::is_name(&name) {
        return Err("That isn’t a backup.".into());
    }
    if !is_chosen(&folder) {
        return backup::read(&common::backups_in(&core, "").join(name));
    }
    let file = passing(&app, "backup")?;
    android.ask("folderGet", json!({ "folder": folder, "name": name, "file": file })).await?;
    open_once(&file)
}

/// A backup from anywhere on the phone. None when nothing was chosen.
#[tauri::command]
async fn backup_pick(app: AppHandle, android: State<'_, Android>) -> Result<Option<Value>, String> {
    let file = passing(&app, "backup")?;
    let picked = android.ask("pick", json!({ "file": file })).await?;
    if picked["name"].is_null() { Ok(None) } else { open_once(&file).map(Some) }
}

#[tauri::command]
async fn backup_folder(android: State<'_, Android>) -> Result<Value, String> {
    Ok(android.ask("folder", json!({})).await?["folder"].take())
}

/// This phone was reported lost: the library, versions, backups and widget go, wherever they are.
async fn erase(app: &AppHandle) {
    let (core, android) = (app.state::<Shared>(), app.state::<Android>());
    let folder = core.store.load().and_then(|l| l["settings"]["backupFolder"].as_str().map(String::from)).unwrap_or_default();
    core.store.erase();
    let _ = android.ask("widget", json!({})).await;
    if is_chosen(&folder) {
        if let Ok(there) = android.ask("folderList", json!({ "folder": folder })).await {
            let names: Vec<&str> = there["files"].as_array().into_iter().flatten().filter_map(|f| f["name"].as_str()).filter(|n| backup::is_name(n)).collect();
            let _ = android.ask("folderDrop", json!({ "folder": folder, "names": names })).await;
        }
    }
}

#[tauri::command]
async fn phone_erase(app: AppHandle) -> Result<(), String> {
    erase(&app).await;
    Ok(())
}

/* ---------- new versions ---------- */

#[derive(Default)]
struct Update(Mutex<Option<PathBuf>>);

#[tauri::command]
async fn update_check(app: AppHandle) -> Result<Option<Value>, String> {
    let found = update::check(&app.package_info().version.to_string()).await?;
    Ok(found.map(|r| json!({ "version": r.version, "page": r.page, "tried": false, "ready": false, "canInstall": true })))
}

#[tauri::command]
async fn update_download(app: AppHandle, ready: State<'_, Update>) -> Result<bool, String> {
    let Some(release) = update::check(&app.package_info().version.to_string()).await? else { return Ok(false) };
    let dir = passing(&app, "new")?;
    let file = update::download(&release, dir, |p| {
        let _ = app.emit("update-progress", p);
    });
    let file = file.await?;
    *ready.0.lock().unwrap() = Some(file);
    Ok(true)
}

/// Android takes over from here, and asks first.
#[tauri::command]
async fn update_install(android: State<'_, Android>, ready: State<'_, Update>) -> Result<(), String> {
    let file = ready.0.lock().unwrap().clone().ok_or("The update isn’t downloaded yet.")?;
    android.ask("install", json!({ "file": file })).await.map(|_| ())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Settings {
    link_previews: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { link_previews: true }
    }
}

#[tauri::command]
fn settings_apply(core: State<Shared>, settings: Settings) {
    core.previews.store(settings.link_previews, Ordering::Relaxed);
}

/// Connects with the code that the camera saw. Returns the computer's name.
#[tauri::command]
async fn computer_join(phone: State<'_, Phone>, code: String, name: String) -> Result<String, String> {
    phone.join(&code, &name).await
}

#[tauri::command]
async fn computer_ask(app: AppHandle, phone: State<'_, Phone>, message: Value) -> Result<Value, String> {
    phone.ask_or(&message, erase(&app)).await
}

#[tauri::command]
async fn computer_leave(phone: State<'_, Phone>) -> Result<(), String> {
    phone.leave().await
}

#[tauri::mobile_entry_point]
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(android())
        .setup(|app| {
            let core = Core::new(app.path().app_data_dir()?);
            app.manage(Phone::new(core.store.dir.join("computer.json")));
            app.manage(core);
            app.manage(Update::default());
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("renderer/index.html".into())).build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            phone_ready,
            phone_shared,
            phone_buzz,
            phone_language,
            phone_float,
            phone_tile,
            phone_copy,
            phone_bars,
            phone_lock,
            phone_widget,
            phone_used,
            phone_erase,
            picture_text,
            backup_make,
            backup_list,
            backup_read,
            backup_pick,
            backup_folder,
            update_check,
            update_download,
            update_install,
            settings_apply,
            computer_join,
            computer_ask,
            computer_leave,
            common::data_load,
            common::data_save,
            common::kept_load,
            common::kept_save,
            common::peer_load,
            common::peer_save,
            common::clipboard_write,
            common::link_open,
            common::link_page,
            common::link_icon,
        ])
        .run(tauri::generate_context!())
        .expect("Ambren couldn’t start");
}
