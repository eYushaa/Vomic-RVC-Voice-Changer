//! Event emission helpers.
//!
//! Centralizes the `vomic://*` event names so the command layer never spells
//! them wrong. All five events originate here.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::types::{
    AudioAnalysisSnapshot, DeviceList, ModelLoadProgress, PerfStats, RecordingEvent,
};
use tauri::{AppHandle, Emitter};

pub const EVT_ANALYSIS: &str = "vomic://analysis";
pub const EVT_RECORDING: &str = "vomic://recording";
pub const EVT_PERF: &str = "vomic://perf";
pub const EVT_MODEL: &str = "vomic://model";
pub const EVT_DEVICES: &str = "vomic://devices";
pub const EVT_SETUP: &str = "vomic://setup";
/// Another program asks for a change (see `api.rs`).
pub const EVT_API: &str = "vomic://api";
/// Something was chosen in the menu next to the clock: "voice" or "settings".
pub const EVT_TRAY: &str = "vomic://tray";
/// Extension event used for pack install progress (documented in the contract).
pub const EVT_PACK: &str = "vomic://pack";

pub fn emit_analysis(app: &AppHandle, payload: AudioAnalysisSnapshot) {
    let _ = app.emit(EVT_ANALYSIS, payload);
}

pub fn emit_recording(app: &AppHandle, payload: RecordingEvent) {
    let _ = app.emit(EVT_RECORDING, payload);
}

pub fn emit_perf(app: &AppHandle, payload: PerfStats) {
    let _ = app.emit(EVT_PERF, payload);
}

pub fn emit_model(app: &AppHandle, payload: ModelLoadProgress) {
    let _ = app.emit(EVT_MODEL, payload);
}

pub fn emit_devices(app: &AppHandle, payload: DeviceList) {
    let _ = app.emit(EVT_DEVICES, payload);
}

/// Progress of the AI voice set-up.
pub fn emit_setup(app: &AppHandle, payload: crate::rvc::setup::SetupProgress) {
    let _ = app.emit(EVT_SETUP, payload);
}

pub fn emit_api(app: &AppHandle, payload: serde_json::Value) {
    let _ = app.emit(EVT_API, payload);
}

pub fn emit_tray(app: &AppHandle, chosen: &str) {
    let _ = app.emit(EVT_TRAY, chosen);
}

/// Best-effort pack progress. Payload mirrors `ModelLoadProgress`.
pub fn emit_pack(app: &AppHandle, payload: ModelLoadProgress) {
    let _ = app.emit(EVT_PACK, payload);
}
