//! Recording commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::{Result, VomicError};
use crate::recording::waveform;
use crate::recording::writer;
use crate::state::AppState;
use crate::types::{AudioFormat, AudioStartConfig, GainPair, RecordingMeta, RecordingOptions};
use std::path::PathBuf;
use tauri::{AppHandle, State};

/// `start_recording(opts) -> RecordingMeta`.
///
/// Ensures the audio engine is actually running and that this take's channel is
/// the engine's active sink, so frames reach the writer. A second call while a
/// take is live is idempotent (returns the existing session) and never creates a
/// second writer set.
#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    mut opts: RecordingOptions,
) -> Result<RecordingMeta> {
    let settings = state.settings.snapshot();
    let default_dir = opts
        .directory
        .clone()
        .map(PathBuf::from)
        .unwrap_or_else(|| state.recording_dir());

    if !state.audio.is_running() {
        let config = AudioStartConfig {
            input_id: settings.audio.input_device_id.clone(),
            output_id: settings.audio.output_device_id.clone(),
            sample_rate: settings.audio.sample_rate,
            buffer_frames: settings.audio.buffer_frames,
            gain: GainPair {
                input: settings.audio.input_gain,
                output: settings.audio.output_gain,
            },
        };
        let audio = state.audio.clone();
        let app_clone = app.clone();
        tauri::async_runtime::spawn_blocking(move || audio.start(Some(app_clone), &config))
            .await
            .map_err(|e| VomicError::Audio(format!("audio start task failed: {e}")))??;
    }

    // The takes come at the rate of the microphone. Any other number in the file
    // would play them at the wrong speed and pitch.
    opts.sample_rate = state.audio.status().sample_rate;

    let effect_id = state.audio.active_effect_id();
    let accent = if state.audio.rvc_active() {
        "#6D6AE0".to_string()
    } else {
        "#343432".to_string()
    };

    let recorder = state.recorder.clone();
    let rec_dir = state.recording_dir();
    let app_clone = app.clone();
    let meta = tauri::async_runtime::spawn_blocking(move || {
        recorder.start(Some(app_clone), opts, default_dir, effect_id, accent, rec_dir)
    })
    .await
    .map_err(|e| VomicError::Audio(format!("record start task failed: {e}")))??;

    state.audio.set_recording_sink(state.recorder.sink());
    state.audio.set_recording_active(true);
    Ok(meta)
}

/// `pause_recording()`.
#[tauri::command]
pub fn pause_recording(state: State<'_, AppState>) -> Result<()> {
    state.recorder.pause()
}

/// `resume_recording()`.
#[tauri::command]
pub fn resume_recording(state: State<'_, AppState>) -> Result<()> {
    state.recorder.resume()
}

/// `stop_recording() -> RecordingMeta`.
///
/// Detaches the sink, joins the writer (which flushes + closes every file), then
/// persists a fully-finalized meta so the take appears in the library exactly
/// once.
#[tauri::command]
pub async fn stop_recording(app: AppHandle, state: State<'_, AppState>) -> Result<RecordingMeta> {
    state.audio.set_recording_active(false);
    state.audio.set_recording_sink(None);
    let recorder = state.recorder.clone();
    let mut meta = tauri::async_runtime::spawn_blocking(move || -> Result<RecordingMeta> {
        let mut meta = recorder.stop(Some(app))?;
        let path = PathBuf::from(&meta.path);
        if !path.exists() {
            return Err(VomicError::Io(format!(
                "recording file missing after stop: {}",
                path.display()
            )));
        }
        meta.peaks = waveform::compute_peaks(&path).unwrap_or_default();
        meta.bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        Ok(meta)
    })
    .await
    .map_err(|e| VomicError::Io(format!("stop task failed: {e}")))??;
    meta.effect_id = meta.effect_id.or_else(|| state.audio.active_effect_id());
    state.db.insert_recording(&meta)?;
    Ok(meta)
}

/// `list_recordings() -> RecordingMeta[]`.
#[tauri::command]
pub fn list_recordings(state: State<'_, AppState>) -> Result<Vec<RecordingMeta>> {
    state.db.list_recordings()
}

/// `delete_recording(id)`.
#[tauri::command]
pub fn delete_recording(state: State<'_, AppState>, id: String) -> Result<()> {
    if let Some(meta) = state.db.get_recording(&id)? {
        let _ = std::fs::remove_file(&meta.path);
        if let Some(orig) = &meta.original_path {
            let _ = std::fs::remove_file(orig);
        }
    }
    state.db.delete_recording(&id)
}

/// `trim_recording(id, start, end) -> RecordingMeta` (ms).
#[tauri::command]
pub async fn trim_recording(
    state: State<'_, AppState>,
    id: String,
    start: f64,
    end: f64,
) -> Result<RecordingMeta> {
    let mut meta = state
        .db
        .get_recording(&id)?
        .ok_or_else(|| VomicError::Io(format!("recording not found: {id}")))?;
    let src = PathBuf::from(&meta.path);
    let stem = src
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "trim".into());
    let dst = src.with_file_name(format!("{stem}-trim.{}", meta.format.extension()));
    let (frames, bytes, peaks) =
        tauri::async_runtime::spawn_blocking(move || -> Result<(u64, u64, Vec<f32>)> {
            let frames = waveform::trim(&src, &dst, start, end)?;
            let bytes = std::fs::metadata(&dst).map(|m| m.len()).unwrap_or(0);
            let peaks = waveform::compute_peaks(&dst).unwrap_or_default();
            Ok((frames, bytes, peaks))
        })
        .await
        .map_err(|e| VomicError::Io(format!("trim task failed: {e}")))??;

    let dst_final = PathBuf::from(&meta.path)
        .with_file_name(format!("{stem}-trim.{}", meta.format.extension()));
    meta.id = uuid::Uuid::new_v4().to_string();
    meta.path = dst_final.to_string_lossy().to_string();
    meta.duration_ms = frames as f64 / meta.sample_rate.max(1) as f64 * 1000.0;
    meta.bytes = bytes;
    meta.peaks = peaks;
    meta.name = format!("{}-trim", meta.name);
    state.db.insert_recording(&meta)?;
    Ok(meta)
}

/// `read_recording_audio(id) -> ArrayBuffer` — raw file bytes for in-app playback.
#[tauri::command]
pub async fn read_recording_audio(
    state: State<'_, AppState>,
    id: String,
) -> Result<tauri::ipc::Response> {
    let meta = state
        .db
        .get_recording(&id)?
        .ok_or_else(|| VomicError::Io(format!("recording not found: {id}")))?;
    let path = meta.path.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        std::fs::read(&path).map_err(|e| VomicError::Io(format!("read {path}: {e}")))
    })
    .await
    .map_err(|e| VomicError::Io(format!("read task failed: {e}")))??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// `export_recording(id, format, bitDepth, sampleRate, dest?) -> string`.
///
/// When `dest` is given (chosen through the save dialog) the file is written
/// exactly there; otherwise it lands in the app's `exports` folder.
#[tauri::command]
pub async fn export_recording(
    state: State<'_, AppState>,
    id: String,
    format: AudioFormat,
    bit_depth: u16,
    sample_rate: u32,
    dest: Option<String>,
) -> Result<String> {
    let meta = state
        .db
        .get_recording(&id)?
        .ok_or_else(|| VomicError::Io(format!("recording not found: {id}")))?;
    let src = PathBuf::from(&meta.path);
    let exports = state.dirs.data.join("exports");

    if !writer::is_supported(format) || format != AudioFormat::Wav {
        // We can only guarantee WAV. Return a clear typed error; the frontend
        // can offer a WAV export instead.
        return Err(writer::unsupported_error(format));
    }

    let out = tauri::async_runtime::spawn_blocking(move || -> Result<String> {
        std::fs::create_dir_all(&exports)?;
        let stem = src
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "export".into());
        let dst = match dest {
            Some(d) if !d.trim().is_empty() => {
                let p = PathBuf::from(d);
                if let Some(parent) = p.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                p
            }
            _ => exports.join(format!("{stem}.wav")),
        };
        crate::recording::export::export_wav(&src, &dst, bit_depth, sample_rate)?;
        Ok(dst.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| VomicError::Io(format!("export task failed: {e}")))??;
    Ok(out)
}

/// `set_output_format(format, bitDepth, sampleRate)`.
#[tauri::command]
pub fn set_output_format(
    state: State<'_, AppState>,
    format: AudioFormat,
    bit_depth: u16,
    sample_rate: u32,
) -> Result<()> {
    state.recorder.set_output_format(format, bit_depth, sample_rate);
    *state.output_format.write() = crate::recording::OutputFormat {
        format,
        bit_depth,
        sample_rate,
    };
    Ok(())
}
