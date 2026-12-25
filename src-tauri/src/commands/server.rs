//! Commands of the local server, and what it needs from the app.

use crate::api::{ApiServer, Host, ServerStatus, VoiceBlock};
use crate::error::{Result, VomicError};
use crate::state::AppState;
use serde_json::{json, Value};
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tokio::sync::broadcast;

/// The running app, as the server sees it.
struct App(AppHandle);

impl App {
    fn state(&self) -> State<'_, AppState> {
        self.0.state::<AppState>()
    }
}

impl Host for App {
    fn change(&self, id: u64, change: &Value) {
        crate::events::emit_api(&self.0, json!({ "id": id, "change": change }));
    }

    fn voices(&self) -> Result<Value> {
        let models = super::rvc::rvc_list_models(self.state())?;
        let voices = models
            .iter()
            .map(|m| json!({ "id": m.id, "name": m.name, "loaded": m.loaded, "sampleRate": m.sample_rate }));
        Ok(voices.collect())
    }

    fn recordings(&self) -> Result<Value> {
        let list = self.state().db.list_recordings()?;
        let recordings = list.iter().map(|r| {
            json!({
                "id": r.id, "name": r.name, "createdAt": r.created_at, "durationMs": r.duration_ms,
                "effect": r.effect_id, "sampleRate": r.sample_rate, "bytes": r.bytes,
            })
        });
        Ok(recordings.collect())
    }

    fn recording_path(&self, id: &str) -> Result<Option<PathBuf>> {
        Ok(self.state().db.get_recording(id)?.map(|r| PathBuf::from(r.path)))
    }

    fn levels(&self) -> Value {
        let now = self.state().audio.latest_analysis();
        json!({ "rms": now.rms, "peak": now.peak, "bands": now.bands })
    }

    fn listen(&self) -> broadcast::Receiver<Arc<VoiceBlock>> {
        self.state().audio.listen()
    }

    fn voice_busy(&self) -> bool {
        let audio = &self.state().audio;
        audio.is_running() && audio.rvc_active()
    }

    fn convert(
        &self,
        samples: Vec<f32>,
        sample_rate: u32,
        pitch: Option<f32>,
    ) -> Pin<Box<dyn Future<Output = Result<Vec<f32>>> + Send>> {
        let state = self.state();
        let rvc = state.rvc.clone();
        let mut settings = state.settings.snapshot().ai.rvc;
        if let Some(pitch) = pitch {
            settings.transpose = pitch;
        }
        Box::pin(async move {
            if rvc.loaded_model_id().is_none() {
                return Err(VomicError::Rvc("no voice is loaded; name one with ?voice=".into()));
            }
            tauri::async_runtime::spawn_blocking(move || rvc.convert_file(&samples, sample_rate, &settings))
                .await
                .map_err(|e| VomicError::Rvc(format!("conversion failed: {e}")))?
        })
    }
}

/// Bring the server in line with the settings.
pub fn apply(app: &AppHandle, server: &Arc<ApiServer>, settings: &crate::settings::ServerSettings) {
    server.apply(Arc::new(App(app.clone())), settings);
}

/// `server_status() -> ServerStatus`.
#[tauri::command]
pub fn server_status(state: State<'_, AppState>) -> ServerStatus {
    state.server.status()
}

/// `api_publish(state, effects)` — how things stand, for other programs.
#[tauri::command]
pub fn api_publish(state: State<'_, AppState>, current: Value, effects: Value) {
    state.server.publish(current, effects);
}

/// `api_reply(id, error)` — a change asked for by `vomic://api` is made, or not.
#[tauri::command]
pub fn api_reply(state: State<'_, AppState>, id: u64, error: Option<String>) {
    state.server.reply(id, error);
}
