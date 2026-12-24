//! What the page can ask for on every device: the library, backups, the clipboard and links.

use crate::{backup, fetch, store};
use serde_json::Value;
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{AppHandle, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;

pub struct Core {
    pub store: store::Store,
    fetcher: Option<fetch::Fetcher>,
    /// Whether pages of links may be read.
    pub previews: AtomicBool,
}

pub type Shared = Arc<Core>;

impl Core {
    pub fn new(dir: PathBuf) -> Shared {
        Arc::new(Core { store: store::Store::new(dir), fetcher: fetch::Fetcher::new().ok(), previews: AtomicBool::new(true) })
    }
}

#[tauri::command]
pub fn data_load(core: State<Shared>) -> Option<Value> {
    core.store.load()
}

#[tauri::command]
pub fn data_save(core: State<Shared>, data: Value) -> Result<(), String> {
    core.store.save(&data)
}

/// What's kept in a file of its own: "history" or "backdrop".
#[tauri::command]
pub fn kept_load(core: State<Shared>, name: String) -> Value {
    core.store.load_kept(&name)
}

#[tauri::command]
pub fn kept_save(core: State<Shared>, name: String, value: Value) -> Result<(), String> {
    core.store.save_kept(&name, &value).map_err(|e| e.to_string())
}

/// What was the same here and on another device after they last spoke, by that device's id.
#[tauri::command]
pub fn peer_load(core: State<Shared>, id: String) -> Value {
    core.store.load_peer(&id)
}

#[tauri::command]
pub fn peer_save(core: State<Shared>, id: String, value: Value) -> Result<(), String> {
    core.store.save_peer(&id, &value).map_err(|e| e.to_string())
}

/// The folder for backups; without a choice that's one next to the library.
pub fn backups_in(core: &Core, folder: &str) -> PathBuf {
    if folder.is_empty() {
        core.store.dir.join("backups")
    } else {
        PathBuf::from(folder)
    }
}

/// Returns how large it is. Async, like the ones below, so that a slow drive doesn't hold up the window.
#[tauri::command]
pub async fn backup_make(core: State<'_, Shared>, folder: String, name: String, data: Value) -> Result<u64, String> {
    backup::make(&backups_in(&core, &folder), &name, &data)
}

#[tauri::command]
pub async fn backup_list(core: State<'_, Shared>, folder: String) -> Result<Value, String> {
    Ok(backup::list(&backups_in(&core, &folder)))
}

#[tauri::command]
pub async fn backup_read(core: State<'_, Shared>, folder: String, name: String) -> Result<Value, String> {
    if !backup::is_name(&name) {
        return Err("That isn’t a backup.".into());
    }
    backup::read(&backups_in(&core, &folder).join(name))
}

/// `html` is the same text with its formatting, for apps that can use it. Android has its own way: phone_copy.
#[tauri::command]
pub fn clipboard_write(app: AppHandle, text: String, html: Option<String>) -> Result<(), String> {
    let clipboard = app.clipboard();
    match html {
        Some(html) => clipboard.write_html(html, Some(text)),
        None => clipboard.write_text(text),
    }
    .map_err(|e| e.to_string())
}

/// Checked again here, because the address may come from an imported file.
#[tauri::command]
pub fn link_open(app: AppHandle, url: String) -> bool {
    fetch::web_url(&url).is_some_and(|u| app.opener().open_url(u.as_str(), None::<&str>).is_ok())
}

impl Core {
    /// None when the user turned page visits off.
    fn online(&self) -> Option<&fetch::Fetcher> {
        self.fetcher.as_ref().filter(|_| self.previews.load(Ordering::Relaxed))
    }
}

#[tauri::command]
pub async fn link_page(core: State<'_, Shared>, url: String) -> Result<Option<fetch::Page>, String> {
    let Some(fetcher) = core.online() else { return Ok(None) };
    Ok(fetcher.page(&url).await)
}

#[tauri::command]
pub async fn link_icon(core: State<'_, Shared>, url: String) -> Result<String, String> {
    let Some(fetcher) = core.online() else { return Ok(String::new()) };
    Ok(fetcher.icon(&url).await)
}
