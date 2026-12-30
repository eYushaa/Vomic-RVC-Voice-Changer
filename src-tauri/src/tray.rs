//! The icon next to the clock. Closing the window leaves Vomic running there,
//! so that the voice stays on; only "Quit" ends it.

use crate::commands::recording::stop_recording;
use crate::events::emit_tray;
use crate::state::AppState;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Window, WindowEvent, Wry};

const ID: &str = "main";

/// What the menu reads.
#[derive(serde::Deserialize)]
pub struct Texts {
    open: String,
    voice: String,
    settings: String,
    quit: String,
}

fn menu(app: &AppHandle, texts: &Texts, voice: Option<bool>) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    Menu::with_items(
        app,
        &[
            &item("open", &texts.open)?,
            &CheckMenuItem::with_id(app, "voice", &texts.voice, voice.is_some(), voice == Some(true), None::<&str>)?,
            &item("settings", &texts.settings)?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", &texts.quit)?,
        ],
    )
}

/// The window knows the language of the app and whether the AI voice is on.
pub fn set_menu(app: &AppHandle, texts: &Texts, voice: Option<bool>) -> tauri::Result<()> {
    match app.tray_by_id(ID) {
        Some(tray) => tray.set_menu(Some(menu(app, texts, voice)?)),
        None => Ok(()),
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    // Until the window has said what it is in the language of the app.
    let texts = Texts { open: "Open Vomic".into(), voice: "AI Voice".into(), settings: "Settings".into(), quit: "Quit".into() };
    let mut tray = TrayIconBuilder::with_id(ID)
        .tooltip("Vomic")
        .menu(&menu(app, &texts, None)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app),
            // The window does the switching: it knows which voice was used last.
            "voice" => emit_tray(app, "voice"),
            "settings" => {
                show_window(app);
                emit_tray(app, "settings");
            }
            "quit" => end(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Hide instead of close, unless there is no icon to come back from.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.app_handle().tray_by_id(ID).is_some() && window.hide().is_ok() {
            api.prevent_close();
        }
    }
}

/// Quit, keeping a recording that is still running.
fn end(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if app.state::<AppState>().recorder.is_recording() {
            if let Err(e) = stop_recording(app.clone(), app.state()).await {
                log::error!("the running recording could not be saved: {e}");
            }
        }
        app.exit(0);
    });
}
