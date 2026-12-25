//! Window + global-shortcut commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::{Result, VomicError};
use crate::types::ShortcutDef;
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

fn window(app: &AppHandle) -> Result<tauri::WebviewWindow> {
    app.get_webview_window("main")
        .ok_or_else(|| VomicError::Config("main window not found".into()))
}

/// `window_minimize()`.
#[tauri::command]
pub fn window_minimize(app: AppHandle) -> Result<()> {
    window(&app)?
        .minimize()
        .map_err(|e| VomicError::Config(e.to_string()))
}

/// `window_maximize()` — toggles between maximized and restored.
#[tauri::command]
pub fn window_maximize(app: AppHandle) -> Result<()> {
    let w = window(&app)?;
    if w.is_maximized().unwrap_or(false) {
        w.unmaximize().map_err(|e| VomicError::Config(e.to_string()))
    } else {
        w.maximize().map_err(|e| VomicError::Config(e.to_string()))
    }
}

/// `window_close()`.
#[tauri::command]
pub fn window_close(app: AppHandle) -> Result<()> {
    window(&app)?
        .close()
        .map_err(|e| VomicError::Config(e.to_string()))
}

/// `global_shortcuts_set(list)` — re-registers the whole set.
#[tauri::command]
pub fn global_shortcuts_set(app: AppHandle, list: Vec<ShortcutDef>) -> Result<()> {
    let gs = app.global_shortcut();
    // clear everything we previously registered
    let _ = gs.unregister_all();
    for binding in list {
        if binding.accelerator.trim().is_empty() {
            continue;
        }
        match binding.accelerator.parse::<Shortcut>() {
            Ok(shortcut) => {
                if let Err(e) = gs.register(shortcut) {
                    log::warn!("failed to register shortcut {}: {e}", binding.accelerator);
                }
            }
            Err(e) => log::warn!("bad accelerator '{}': {e}", binding.accelerator),
        }
    }
    Ok(())
}
