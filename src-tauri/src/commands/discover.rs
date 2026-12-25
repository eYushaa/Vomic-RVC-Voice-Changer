//! Discover / pack commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::Result;
use crate::state::AppState;
use crate::types::{DiscoverItem, PackUpdateStatus};
use tauri::{AppHandle, State};

/// `discover_catalog() -> DiscoverItem[]`.
#[tauri::command]
pub fn discover_catalog(state: State<'_, AppState>) -> Result<Vec<DiscoverItem>> {
    state.packs.discover()
}

/// `install_pack(id)` — progress pushed on `vomic://pack` (and `vomic://model`
/// when the pack carries AI models per the contract note).
#[tauri::command]
pub fn install_pack(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    state.packs.install(Some(app), &id)
}

/// `uninstall_pack(id)`.
#[tauri::command]
pub fn uninstall_pack(state: State<'_, AppState>, id: String) -> Result<()> {
    state.packs.uninstall(&id)
}

/// `check_pack_update(id) -> { updateAvailable, version }`.
#[tauri::command]
pub fn check_pack_update(state: State<'_, AppState>, id: String) -> Result<PackUpdateStatus> {
    state.packs.check_update(&id)
}
