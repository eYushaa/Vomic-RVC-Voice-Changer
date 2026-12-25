//! Audio commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts
//!
//! Whatever talks to Windows about devices is `async`: other commands run on the
//! thread of the window, which would freeze for as long as they take.

use crate::error::Result;
use crate::events;
use crate::state::AppState;
use crate::types::{AudioStartConfig, OkResponse};
use tauri::{AppHandle, State};

/// `start_audio(config) -> { ok }`.
#[tauri::command(async)]
pub fn start_audio(
    app: AppHandle,
    state: State<'_, AppState>,
    config: AudioStartConfig,
) -> Result<OkResponse> {
    // apply the configured gains + rvc settings up front
    let snap = state.settings.snapshot();
    state.audio.set_gain(config.gain.input, config.gain.output);
    state
        .audio
        .set_virtual_mic_enabled(snap.audio.virtual_mic_enabled);
    state.audio.set_noise_filter(snap.audio.noise_filter, snap.audio.noise_filter_amount);
    state.audio.set_rvc_settings(snap.ai.rvc);
    state.audio.start(Some(app.clone()), &config)?;
    // announce the device set now that streams are live
    if let Ok(list) = crate::audio::devices::list() {
        events::emit_devices(&app, list);
    }
    Ok(OkResponse::yes())
}

/// `stop_audio()`.
#[tauri::command(async)]
pub fn stop_audio(state: State<'_, AppState>) -> Result<()> {
    state.audio.stop();
    Ok(())
}

/// `set_effect(effectId, chainJson, intensity)`.
#[tauri::command]
pub fn set_effect(
    state: State<'_, AppState>,
    effect_id: String,
    chain_json: String,
    intensity: f32,
) -> Result<()> {
    log::debug!("set_effect {effect_id} (intensity {intensity})");
    state.audio.set_active_effect_id(Some(effect_id));
    state.audio.set_chain(chain_json, intensity);
    Ok(())
}

/// `set_effect_param(module, param, value)` — live, no chain rebuild.
#[tauri::command]
pub fn set_effect_param(
    state: State<'_, AppState>,
    module: String,
    param: String,
    value: f32,
) -> Result<()> {
    state.audio.set_param(module, param, value);
    Ok(())
}

/// `set_effect_intensity(intensity)` — live, no chain rebuild.
#[tauri::command]
pub fn set_effect_intensity(state: State<'_, AppState>, intensity: f32) -> Result<()> {
    state.audio.set_intensity(intensity.clamp(0.0, 1.0));
    Ok(())
}

/// `set_effect_module_enabled(module, enabled)` — live, no chain rebuild.
#[tauri::command]
pub fn set_effect_module_enabled(
    state: State<'_, AppState>,
    module: String,
    enabled: bool,
) -> Result<()> {
    state.audio.set_module_enabled(module, enabled);
    Ok(())
}

/// `set_mute(muted)`.
#[tauri::command]
pub fn set_mute(state: State<'_, AppState>, muted: bool) -> Result<()> {
    state.audio.set_mute(muted);
    Ok(())
}

/// `set_monitoring(enabled, volume)`.
#[tauri::command]
pub fn set_monitoring(state: State<'_, AppState>, enabled: bool, volume: f32) -> Result<()> {
    state.audio.set_monitoring(enabled, volume);
    Ok(())
}

/// `set_noise_filter(enabled, amount)`.
#[tauri::command]
pub fn set_noise_filter(state: State<'_, AppState>, enabled: bool, amount: f32) -> Result<()> {
    state.audio.set_noise_filter(enabled, amount);
    Ok(())
}

/// `set_gain(input, output)`.
#[tauri::command]
pub fn set_gain(state: State<'_, AppState>, input: f32, output: f32) -> Result<()> {
    state.audio.set_gain(input, output);
    Ok(())
}

/// Non-contract extra: expose engine + virtual-mic status for diagnostics.
#[tauri::command(async)]
pub fn engine_status(state: State<'_, AppState>) -> Result<crate::audio::EngineStatus> {
    Ok(state.audio.status())
}
