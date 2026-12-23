//! Ambren on a phone. What Android itself has to do is in gen/android, in AmbrenPlugin.kt.

use crate::{
    common,
    common::{Core, Shared},
    link::phone::Phone,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, Wry,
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

/// The page is drawn. Returns { name, shared }: what the phone is called, and what another app shared.
#[tauri::command]
async fn phone_ready(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("ready", json!({})).await
}

#[tauri::command]
async fn phone_shared(android: State<'_, Android>) -> Result<Value, String> {
    android.ask("shared", json!({})).await
}

/// A small tap in the hand: "tap", "done" or "hold".
#[tauri::command]
async fn phone_buzz(android: State<'_, Android>, kind: String) -> Result<Value, String> {
    android.ask("buzz", json!({ "kind": kind })).await
}

/// Whether what's behind Android's own bars is dark, so that their icons can be read.
#[tauri::command]
async fn phone_bars(android: State<'_, Android>, dark: bool) -> Result<Value, String> {
    android.ask("bars", json!({ "dark": dark })).await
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
async fn computer_ask(phone: State<'_, Phone>, message: Value) -> Result<Value, String> {
    phone.ask(&message).await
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
        .plugin(tauri_plugin_notification::init())
        .plugin(android())
        .setup(|app| {
            let core = Core::new(app.path().app_data_dir()?);
            app.manage(Phone::new(core.store.dir.join("computer.json")));
            app.manage(core);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("renderer/index.html".into())).build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            phone_ready,
            phone_shared,
            phone_buzz,
            phone_bars,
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
            common::backup_make,
            common::backup_list,
            common::backup_read,
            common::clipboard_write,
            common::notify,
            common::link_open,
            common::link_page,
            common::link_icon,
        ])
        .run(tauri::generate_context!())
        .expect("Ambren couldn’t start");
}
