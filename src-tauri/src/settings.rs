//! Typed settings store.
//!
//! Mirrors `AppSettings` in `src/state/useSettingsStore.ts` (§17). The backend
//! copy is authoritative: the frontend pushes it via `put_settings(json)` and
//! pulls it via `get_settings()`. On write we validate ranges and clamp, so a
//! malformed payload can never poison the DSP/audio config.

use crate::error::{Result, VomicError};
use crate::types::{InferenceDevice, PerfPreset, Precision, RvcSettings};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

fn default_audio_shortcuts() -> Vec<ShortcutBinding> {
    vec![
        sb("toggleMute", "Toggle mute", "Ctrl+Shift+M"),
        sb("toggleRecord", "Start / stop recording", "Ctrl+R"),
        sb("pauseRecord", "Pause / resume recording", "Ctrl+Shift+R"),
        sb("toggleMonitor", "Toggle monitoring", "Ctrl+Shift+L"),
        sb("cycleEffect", "Next effect", "Ctrl+]"),
        sb("pushToTalk", "Push to talk", "Ctrl+Space"),
        sb("openSettings", "Open settings", "Ctrl+,"),
    ]
}

fn sb(id: &str, label: &str, accelerator: &str) -> ShortcutBinding {
    ShortcutBinding {
        id: id.into(),
        label: label.into(),
        accelerator: accelerator.into(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShortcutBinding {
    pub id: String,
    pub label: String,
    pub accelerator: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSettings {
    pub input_device_id: Option<String>,
    pub output_device_id: Option<String>,
    pub sample_rate: u32,
    pub buffer_frames: u32,
    pub input_gain: f32,
    pub output_gain: f32,
    pub monitoring: bool,
    pub monitoring_volume: f32,
    pub virtual_mic_enabled: bool,
    /// Keep only the voice of what the microphone hears.
    #[serde(default)]
    pub noise_filter: bool,
    /// 0 = nothing is removed, 1 = as much as possible.
    #[serde(default = "full")]
    pub noise_filter_amount: f32,
}

fn full() -> f32 {
    1.0
}

impl Default for AudioSettings {
    fn default() -> Self {
        Self {
            input_device_id: None,
            output_device_id: None,
            sample_rate: 48000,
            buffer_frames: 128,
            input_gain: 1.0,
            output_gain: 1.0,
            monitoring: false,
            monitoring_volume: 0.8,
            virtual_mic_enabled: false,
            noise_filter: false,
            noise_filter_amount: full(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    pub theme: Theme,
    /// A language of the window (`src/i18n/languages`), or "system".
    #[serde(default = "system_language")]
    pub language: String,
    /// Nothing moves by itself.
    pub reduced_motion: bool,
    #[serde(default)]
    pub motion: MotionSettings,
    pub interface_scale: f32,
    pub visualization_sensitivity: f32,
    pub accent_follows_effect: bool,
    /// "classic" or "side"; none until it has been chosen.
    #[serde(default)]
    pub layout: Option<String>,
}

fn system_language() -> String {
    "system".into()
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            theme: Theme::System,
            language: system_language(),
            reduced_motion: false,
            motion: MotionSettings::default(),
            interface_scale: 1.0,
            visualization_sensitivity: 1.0,
            accent_follows_effect: true,
            layout: None,
        }
    }
}

/// What may move, each by itself.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MotionSettings {
    pub pages: bool,
    pub lists: bool,
    pub controls: bool,
    pub recording: bool,
}

impl Default for MotionSettings {
    fn default() -> Self {
        Self { pages: true, lists: true, controls: true, recording: true }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    pub rvc: RvcSettings,
    pub perf_preset: PerfPreset,
    pub auto_load_model: bool,
    #[serde(default)]
    pub python_path: Option<String>,
    #[serde(default)]
    pub service_path: Option<String>,
    /// AI voice in front of the effects.
    #[serde(default)]
    pub rvc_enabled: bool,
    /// The model used last; offered again on the next start.
    #[serde(default)]
    pub rvc_model_id: Option<String>,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            rvc: RvcSettings::default(),
            perf_preset: PerfPreset::Balanced,
            auto_load_model: false,
            python_path: None,
            service_path: None,
            rvc_enabled: false,
            rvc_model_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingSettings {
    pub format: String,
    pub bit_depth: u16,
    pub sample_rate: u32,
    pub quality: f32,
    pub directory: Option<String>,
    pub filename_template: String,
    pub keep_original: bool,
    pub record_processed: bool,
    /// Where a finished take goes: "list", "microphone" or "none".
    #[serde(default = "open_list")]
    pub after_stop: String,
}

fn open_list() -> String {
    "list".into()
}

impl Default for RecordingSettings {
    fn default() -> Self {
        Self {
            format: "wav".into(),
            bit_depth: 24,
            sample_rate: 48000,
            quality: 0.8,
            directory: None,
            filename_template: "vomic-{date}-{time}".into(),
            keep_original: false,
            record_processed: true,
            after_stop: open_list(),
        }
    }
}

/// The local server for other programs (see `api.rs`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSettings {
    pub enabled: bool,
    pub port: u16,
    /// Made by the interface when the server is first switched on.
    pub key: String,
}

impl Default for ServerSettings {
    fn default() -> Self {
        Self { enabled: false, port: 7755, key: String::new() }
    }
}

/// The full settings tree mirrored from the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub audio: AudioSettings,
    pub appearance: AppearanceSettings,
    pub ai: AiSettings,
    pub recording: RecordingSettings,
    pub shortcuts: Vec<ShortcutBinding>,
    #[serde(default)]
    pub server: ServerSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            audio: AudioSettings::default(),
            appearance: AppearanceSettings::default(),
            ai: AiSettings::default(),
            recording: RecordingSettings::default(),
            shortcuts: default_audio_shortcuts(),
            server: ServerSettings::default(),
        }
    }
}

impl Settings {
    /// Clamp every numeric field to a sane range. Called on every write.
    pub fn sanitize(&mut self) {
        let a = &mut self.audio;
        a.sample_rate = a.sample_rate.clamp(8000, 192_000);
        a.buffer_frames = a.buffer_frames.clamp(16, 4096);
        a.input_gain = a.input_gain.clamp(0.0, 8.0);
        a.output_gain = a.output_gain.clamp(0.0, 8.0);
        a.monitoring_volume = a.monitoring_volume.clamp(0.0, 1.0);
        a.noise_filter_amount = a.noise_filter_amount.clamp(0.0, 1.0);

        let ap = &mut self.appearance;
        ap.interface_scale = ap.interface_scale.clamp(0.5, 2.0);
        ap.visualization_sensitivity = ap.visualization_sensitivity.clamp(0.1, 4.0);

        let r = &mut self.ai.rvc;
        r.transpose = r.transpose.clamp(-24.0, 24.0);
        r.index_rate = r.index_rate.clamp(0.0, 1.0);
        r.filter_radius = r.filter_radius.clamp(0.0, 7.0);
        r.rms_mix_rate = r.rms_mix_rate.clamp(0.0, 1.0);
        r.protect = r.protect.clamp(0.0, 0.5);
        r.chunk_ms = r.chunk_ms.clamp(10.0, 1000.0);
        r.crossfade_ms = r.crossfade_ms.clamp(0.0, 200.0);
        r.buffer_ms = r.buffer_ms.clamp(10.0, 1000.0);

        self.server.port = self.server.port.max(1024);

        let rec = &mut self.recording;
        rec.sample_rate = rec.sample_rate.clamp(8000, 192_000);
        rec.bit_depth = match rec.bit_depth {
            16 => 16,
            24 => 24,
            32 => 32,
            _ => 24,
        };
        rec.quality = rec.quality.clamp(0.0, 1.0);
        if !matches!(rec.format.as_str(), "wav" | "flac" | "mp3" | "ogg") {
            rec.format = "wav".into();
        }
        if rec.filename_template.trim().is_empty() {
            rec.filename_template = "vomic-{date}-{time}".into();
        }
        if self.shortcuts.is_empty() {
            self.shortcuts = default_audio_shortcuts();
        }
    }
}

/// Owns the on-disk settings file and the in-memory copy.
pub struct SettingsStore {
    path: PathBuf,
    current: parking_lot::RwLock<Settings>,
    /// Held while settings are changed: commands run on several threads.
    writing: parking_lot::Mutex<()>,
}

impl SettingsStore {
    /// Load (or seed) the settings file under the app config directory.
    pub fn load(dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(dir)?;
        let path = dir.join("settings.json");
        let current = if path.exists() {
            match std::fs::read_to_string(&path) {
                Ok(raw) => match serde_json::from_str::<Settings>(&raw) {
                    Ok(mut s) => {
                        s.sanitize();
                        s
                    }
                    Err(e) => {
                        log::warn!("settings.json unreadable ({e}); using defaults");
                        Settings::default()
                    }
                },
                Err(e) => {
                    log::warn!("cannot read settings.json ({e}); using defaults");
                    Settings::default()
                }
            }
        } else {
            Settings::default()
        };
        Ok(Self {
            path,
            current: parking_lot::RwLock::new(current),
            writing: parking_lot::Mutex::new(()),
        })
    }

    /// The serialized JSON exactly as the frontend expects from `get_settings`.
    pub fn as_json(&self) -> Result<String> {
        Ok(serde_json::to_string(&*self.current.read())?)
    }

    /// Snapshot of the current settings.
    pub fn snapshot(&self) -> Settings {
        self.current.read().clone()
    }

    /// Replace the tree from raw JSON, sanitize, and persist atomically.
    pub fn put_json(&self, json: &str) -> Result<()> {
        let mut incoming: Settings =
            serde_json::from_str(json).map_err(|e| VomicError::Config(e.to_string()))?;
        incoming.sanitize();
        let _one = self.writing.lock();
        self.write(incoming)
    }

    /// Mutate the settings through a closure and persist.
    pub fn mutate<F: FnOnce(&mut Settings)>(&self, f: F) -> Result<()> {
        let _one = self.writing.lock();
        let mut next = self.current.read().clone();
        f(&mut next);
        next.sanitize();
        self.write(next)
    }

    fn write(&self, next: Settings) -> Result<()> {
        let json = serde_json::to_string_pretty(&next)?;
        // Write to a temp file then rename, so a crash mid-write cannot leave a
        // truncated settings.json behind.
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, json.as_bytes())?;
        std::fs::rename(&tmp, &self.path)?;
        *self.current.write() = next;
        Ok(())
    }
}

/// Guard for settings that may only be applied when a hardware backend is live.
#[allow(dead_code)]
pub fn inference_device_supported(dev: InferenceDevice) -> bool {
    matches!(dev, InferenceDevice::Auto | InferenceDevice::Cpu | InferenceDevice::Cuda | InferenceDevice::Directml)
}

/// Useful for validating persisted precision values.
#[allow(dead_code)]
pub fn precision_is_valid(p: Precision) -> bool {
    matches!(p, Precision::Fp16 | Precision::Fp32)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Older files still name a choice that is gone.
    #[test]
    fn an_older_settings_file_is_still_read() {
        let dir = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut old = serde_json::to_value(Settings::default()).unwrap();
        old["privacy"] = serde_json::json!({ "dataCollection": true });
        old["ai"]["rvc"]["transpose"] = 7.into();
        for new in ["layout", "motion", "language"] {
            old["appearance"].as_object_mut().unwrap().remove(new);
        }
        old["recording"].as_object_mut().unwrap().remove("afterStop");
        std::fs::write(dir.join("settings.json"), old.to_string()).unwrap();

        let store = SettingsStore::load(&dir).unwrap();
        assert_eq!(store.snapshot().ai.rvc.transpose, 7.0);
        assert_eq!(store.snapshot().appearance.layout, None);
        assert!(store.snapshot().appearance.motion.pages);
        assert_eq!(store.snapshot().recording.after_stop, "list");
        store.mutate(|s| s.appearance.layout = Some("side".into())).unwrap();
        assert_eq!(SettingsStore::load(&dir).unwrap().snapshot().appearance.layout.as_deref(), Some("side"));
        assert!(!std::fs::read_to_string(dir.join("settings.json")).unwrap().contains("dataCollection"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
