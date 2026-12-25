//! Tauri command layer.
//!
//! One module per area; every function is a `#[tauri::command]` returning
//! [`crate::error::Result`]. Names and argument names match the frontend
//! contract in `src/core/audio/tauri-bridge.ts` exactly (Tauri maps the JS
//! camelCase keys onto these snake_case parameters).

pub mod audio;
pub mod devices;
pub mod discover;
pub mod recording;
pub mod rvc;
pub mod server;
pub mod settings;
pub mod window;
