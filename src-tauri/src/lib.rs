//! Vomic native backend — crate root.
//!
//! Builds the Tauri app, registers every plugin and `#[tauri::command]`, and
//! wires the shared [`state::AppState`].
//!
//! The command names and argument names here satisfy the frontend contract in
//! `src/core/audio/tauri-bridge.ts` exactly.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

#![forbid(unsafe_op_in_unsafe_fn)]
#![warn(clippy::all)]

pub mod api;
pub mod audio;
pub mod commands;
pub mod db;
pub mod dsp;
pub mod error;
pub mod events;
pub mod pack;
pub mod platform;
#[cfg(vomic_private)]
#[path = "../private/mod.rs"]
pub mod private;
pub mod recording;
pub mod rvc;
pub mod settings;
pub mod state;
pub mod tray;
pub mod types;
pub mod util;

use crate::error::VomicError;
use crate::state::AppState;
use tauri::{Emitter, Manager};

/// Initialise logging. Honours `RUST_LOG`; defaults to `info`.
fn init_logging() {
    let env = env_logger::Env::default().default_filter_or("info");
    let _ = env_logger::Builder::from_env(env)
        .format_timestamp_millis()
        .try_init();
}

/// Build + run the application.
pub fn run() {
    init_logging();

    let app_version = env!("CARGO_PKG_VERSION").to_string();

    tauri::Builder::default()
        // First, before anything is set up: Vomic may already run in the tray.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show_window(app)))
        // ---- plugins (order matters only for the shortcut handler) ----
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    // Forward the raw accelerator to the frontend; the UI owns
                    // the semantic action mapping (toggle mute, record, …).
                    let accel = shortcut.to_string();
                    let state = if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        "pressed"
                    } else {
                        "released"
                    };
                    let _ = app.emit("vomic://shortcut", serde_json::json!({
                        "accelerator": accel,
                        "state": state,
                    }));
                })
                .build(),
        )
        .setup(move |app| {
            let handle = app.handle().clone();

            // Construct state; on failure, log and still start so the UI can
            // show a diagnostic instead of hanging.
            let state = match AppState::init(app_version.clone()) {
                Ok(s) => s,
                Err(e) => {
                    log::error!("AppState init failed: {e}");
                    return Err(Box::new(e) as Box<dyn std::error::Error>);
                }
            };

            // the AI voice as it was left; it speaks once a model is loaded
            let ai = state.settings.snapshot().ai;
            state.audio.set_rvc_settings(ai.rvc);
            state.audio.set_rvc_enabled(ai.rvc_enabled);

            // start the perf monitor (emits vomic://perf every second)
            state
                .perf
                .start(handle.clone(), state.audio.clone());

            // announce the device list once at startup
            if let Ok(list) = audio::devices::list() {
                events::emit_devices(&handle, list);
            }

            // register configured global shortcuts
            let shortcuts = state.settings.snapshot().shortcuts;
            let defs: Vec<types::ShortcutDef> = shortcuts
                .into_iter()
                .map(|s| types::ShortcutDef {
                    id: s.id,
                    accelerator: s.accelerator,
                })
                .collect();
            if let Err(e) = commands::window::global_shortcuts_set(handle.clone(), defs) {
                log::warn!("shortcut registration failed: {e}");
            }

            let server = (state.server.clone(), state.settings.snapshot().server);
            app.manage(state);
            commands::server::apply(&handle, &server.0, &server.1);
            if let Err(e) = tray::create(&handle) {
                log::warn!("no tray icon, so closing the window quits: {e}");
            }
            log::info!("Vomic {app_version} backend ready");
            Ok(())
        })
        .on_window_event(tray::on_window_event)
        .invoke_handler(tauri::generate_handler![
            // audio
            commands::audio::start_audio,
            commands::audio::stop_audio,
            commands::audio::set_effect,
            commands::audio::set_effect_param,
            commands::audio::set_effect_intensity,
            commands::audio::set_effect_module_enabled,
            commands::audio::set_mute,
            commands::audio::set_monitoring,
            commands::audio::set_gain,
            commands::audio::set_noise_filter,
            commands::audio::engine_status,
            // devices
            commands::devices::list_devices,
            commands::devices::list_input_devices,
            commands::devices::list_output_devices,
            // recording
            commands::recording::start_recording,
            commands::recording::pause_recording,
            commands::recording::resume_recording,
            commands::recording::stop_recording,
            commands::recording::list_recordings,
            commands::recording::delete_recording,
            commands::recording::trim_recording,
            commands::recording::export_recording,
            commands::recording::read_recording_audio,
            commands::recording::set_output_format,
            // rvc
            commands::rvc::rvc_find_index,
            commands::rvc::rvc_import_model,
            commands::rvc::rvc_update_model,
            commands::rvc::rvc_list_models,
            commands::rvc::rvc_load_model,
            commands::rvc::rvc_unload_model,
            commands::rvc::rvc_delete_model,
            commands::rvc::rvc_update_settings,
            commands::rvc::rvc_set_enabled,
            commands::rvc::rvc_perf_stats,
            commands::rvc::rvc_hardware,
            commands::rvc::rvc_sidecar_status,
            commands::rvc::rvc_ping,
            commands::rvc::rvc_setup_plan,
            commands::rvc::rvc_setup_start,
            commands::rvc::rvc_setup_cancel,
            // discover
            commands::discover::discover_catalog,
            commands::discover::install_pack,
            commands::discover::uninstall_pack,
            commands::discover::check_pack_update,
            // settings + dialog/opener
            commands::settings::get_settings,
            commands::settings::put_settings,
            commands::settings::pick_directory,
            commands::settings::set_tray,
            commands::settings::reveal_in_folder,
            commands::settings::open_url,
            commands::settings::app_paths,
            // local server for other programs
            commands::server::server_status,
            commands::server::api_publish,
            commands::server::api_reply,
            // window + shortcuts
            commands::window::window_minimize,
            commands::window::window_maximize,
            commands::window::window_close,
            commands::window::global_shortcuts_set,
            #[cfg(vomic_private)]
            private::private_call,
        ])
        .build(tauri::generate_context!())
        .expect("error while starting Vomic")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<AppState>() {
                    state.shutdown();
                }
            }
        });
}

/// Used by `main.rs` (and mobile entry points) to launch the desktop app.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run_mobile() {
    run();
}

/// Convenience so tests can construct errors without importing the module path.
#[allow(dead_code)]
pub fn unsupported(msg: &str) -> VomicError {
    VomicError::Unsupported(msg.into())
}
