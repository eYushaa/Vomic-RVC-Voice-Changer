//! Settings + dialog/opener commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::{Result, VomicError};
use crate::state::AppState;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// `get_settings() -> string` (JSON).
#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<String> {
    state.settings.as_json()
}

/// `put_settings(json)`.
#[tauri::command(async)]
pub fn put_settings(app: AppHandle, state: State<'_, AppState>, json: String) -> Result<()> {
    state.settings.put_json(&json)?;
    // apply audio-affecting settings that are safe to live-update
    let s = state.settings.snapshot();
    state.audio.set_gain(s.audio.input_gain, s.audio.output_gain);
    state.audio.set_noise_filter(s.audio.noise_filter, s.audio.noise_filter_amount);
    state.audio.set_monitoring(s.audio.monitoring, s.audio.monitoring_volume);
    state.audio.set_virtual_mic_enabled(s.audio.virtual_mic_enabled);
    state.audio.set_rvc_settings(s.ai.rvc);
    super::server::apply(&app, &state.server, &s.server);
    Ok(())
}

/// `pick_directory(title) -> string | null`.
#[tauri::command]
pub async fn pick_directory(app: AppHandle, title: String) -> Result<Option<String>> {
    let (tx, rx) = crossbeam_channel::bounded::<Option<String>>(1);
    app.dialog()
        .file()
        .set_title(title)
        .pick_folder(move |folder| {
            let path = folder.and_then(|p| p.into_path().ok());
            let _ = tx.send(path.map(|p| p.to_string_lossy().to_string()));
        });
    let picked = rx
        .recv_timeout(std::time::Duration::from_secs(300))
        .unwrap_or(None);
    Ok(picked)
}

/// `set_tray(texts, voice)`: the menu of the icon next to the clock. `voice`
/// says whether the AI voice is on; without it there is none to switch.
#[tauri::command]
pub fn set_tray(app: AppHandle, texts: crate::tray::Texts, voice: Option<bool>) -> Result<()> {
    crate::tray::set_menu(&app, &texts, voice).map_err(|e| VomicError::Config(e.to_string()))
}

/// `reveal_in_folder(path)`.
#[tauri::command]
pub fn reveal_in_folder(app: AppHandle, path: String) -> Result<()> {
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|e| crate::error::VomicError::Io(e.to_string()))?;
    Ok(())
}

/// Non-contract: open an external URL (docs, licenses) through the opener.
#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<()> {
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| crate::error::VomicError::Io(e.to_string()))?;
    Ok(())
}

/// Non-contract: report the app's config/data directories to the settings UI.
#[tauri::command]
pub fn app_paths(
    state: State<'_, AppState>,
) -> Result<std::collections::HashMap<String, String>> {
    let mut m = std::collections::HashMap::new();
    m.insert("config".into(), state.dirs.config.to_string_lossy().to_string());
    m.insert("data".into(), state.dirs.data.to_string_lossy().to_string());
    m.insert(
        "recordings".into(),
        state.dirs.recordings.to_string_lossy().to_string(),
    );
    m.insert("models".into(), state.dirs.models.to_string_lossy().to_string());
    m.insert("logs".into(), state.dirs.logs.to_string_lossy().to_string());
    Ok(m)
}

/// Expose the main window so other modules (window commands) can find it.
pub fn main_window(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("main")
}
