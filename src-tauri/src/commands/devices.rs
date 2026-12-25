//! Device commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts
//!
//! Whatever talks to Windows about devices is `async`: other commands run on the
//! thread of the window, which would freeze for as long as they take.

use crate::error::Result;
use crate::types::{AudioDevice, DeviceList};
use crate::audio::devices;

/// `list_devices() -> DeviceList`.
#[tauri::command(async)]
pub fn list_devices() -> Result<DeviceList> {
    devices::list()
}

/// Contract-compatible aliases some frontends probe.
#[tauri::command(async)]
pub fn list_input_devices() -> Result<Vec<AudioDevice>> {
    Ok(devices::list()?.inputs)
}

#[tauri::command(async)]
pub fn list_output_devices() -> Result<Vec<AudioDevice>> {
    Ok(devices::list()?.outputs)
}
