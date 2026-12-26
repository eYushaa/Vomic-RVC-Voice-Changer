//! Shared serde types.
//!
//! These mirror `src/core/audio/types.ts` and `src/core/effects/types.ts`
//! one-for-one. Every struct uses `#[serde(rename_all = "camelCase")]` and
//! every enum serializes to the exact lowercase / camelCase string literal the
//! TypeScript union expects, so JSON round-trips without adapters.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/* ================================================================= audio == */

/// `AudioAnalysisSnapshot` — one immutable analysis frame.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioAnalysisSnapshot {
    pub rms: f32,
    pub peak: f32,
    pub clipping: bool,
    pub bands: Vec<f32>,
    pub waveform: Vec<f32>,
    pub peak_hold: Vec<f32>,
    pub timestamp_ms: f64,
}

/// `AudioDevice` — a single capture or playback endpoint.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub native_id: String,
    pub kind: DeviceKind,
    pub is_default: bool,
    pub sample_rate: Option<u32>,
    pub channels: Option<u16>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DeviceKind {
    Input,
    Output,
}

/// `DeviceList` — the payload for `list_devices` and `vomic://devices`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceList {
    pub inputs: Vec<AudioDevice>,
    pub outputs: Vec<AudioDevice>,
    pub backend: AudioBackend,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioBackend {
    Wasapi,
    Asio,
    Coreaudio,
    Webaudio,
    Unknown,
}

/// `PerfStats` — the payload for `rvc_perf_stats` and `vomic://perf`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfStats {
    pub latency_ms: f64,
    pub cpu_load: f32,
    pub xruns: u64,
    pub inference_ms: Option<f64>,
    pub sample_rate: u32,
    pub buffer_frames: u32,
}

/// `HardwareInfo` — the payload for `rvc_hardware`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareInfo {
    pub cpu: String,
    pub cores: usize,
    pub total_ram_bytes: u64,
    pub accelerators: Vec<Accelerator>,
    pub gpu: Option<String>,
    pub recommended_device: InferenceDevice,
    pub recommended_preset: PerfPreset,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Accelerator {
    Cuda,
    Directml,
    Cpu,
}

/// `RecordingMeta` — a finished (or in-progress) recording.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingMeta {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub duration_ms: f64,
    pub effect_id: Option<String>,
    pub accent: String,
    pub path: String,
    pub original_path: Option<String>,
    pub format: AudioFormat,
    pub sample_rate: u32,
    pub bit_depth: u16,
    pub channels: u16,
    pub bytes: u64,
    pub peaks: Vec<f32>,
    pub favorite: bool,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioFormat {
    Wav,
    Flac,
    Mp3,
    Ogg,
}

impl AudioFormat {
    pub fn extension(self) -> &'static str {
        match self {
            AudioFormat::Wav => "wav",
            AudioFormat::Flac => "flac",
            AudioFormat::Mp3 => "mp3",
            AudioFormat::Ogg => "ogg",
        }
    }
}

/// `RecordingOptions` — argument object for `start_recording`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingOptions {
    pub source: RecordSource,
    pub format: AudioFormat,
    pub bit_depth: u16,
    pub sample_rate: u32,
    pub filename_template: String,
    pub directory: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RecordSource {
    Processed,
    Original,
    Both,
}

/// `ModelLoadProgress` — the payload for `vomic://model`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelLoadProgress {
    pub model_id: String,
    pub progress: f32,
    pub phase: LoadPhase,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LoadPhase {
    Downloading,
    Verifying,
    Loading,
    Warming,
    Ready,
    Error,
}

/// `RecordingEvent` — the payload for `vomic://recording`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingEvent {
    pub state: RecorderState,
    pub duration_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<RecordingMeta>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RecorderState {
    Idle,
    Recording,
    Paused,
    Stopped,
}

/// Nested `gain` object for `start_audio`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GainPair {
    pub input: f32,
    pub output: f32,
}

/// `AudioStartConfig` — argument object for `start_audio`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStartConfig {
    pub input_id: Option<String>,
    pub output_id: Option<String>,
    pub sample_rate: u32,
    pub buffer_frames: u32,
    pub gain: GainPair,
}

/* ================================================ effects / chain types == */

/// `ProcessorKind` — every DSP node the engine can build.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProcessorKind {
    NoiseGate,
    Denoise,
    Highpass,
    Lowpass,
    Bandpass,
    PeakingEq,
    LowShelf,
    HighShelf,
    PitchShift,
    FormantShift,
    Compressor,
    Limiter,
    DeEsser,
    Agc,
    Saturation,
    Bitcrush,
    RingMod,
    Autowah,
    Distortion,
    Chorus,
    Flanger,
    Phaser,
    Delay,
    Reverb,
    Telephone,
    Megaphone,
    Spatial,
    Vocoder,
    SubSynth,
    Radio,
}

/// `ModuleParam` — one tunable on a chain node.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleParam {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    pub min: f32,
    pub max: f32,
    pub step: f32,
    pub value: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<ParamOption>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compact: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub smoothing_ms: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParamOption {
    pub value: f32,
    pub label: String,
}

/// `ChainModule` — one node in an effect's processing graph.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChainModule {
    pub kind: ProcessorKind,
    pub id: String,
    pub label: String,
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mix: Option<f32>,
    pub params: Vec<ModuleParam>,
}

impl ChainModule {
    /// Look up a parameter's value by id, falling back to `default`.
    pub fn param(&self, id: &str) -> Option<f32> {
        self.params.iter().find(|p| p.id == id).map(|p| p.value)
    }

    pub fn param_or(&self, id: &str, default: f32) -> f32 {
        self.param(id).unwrap_or(default)
    }
}

/* ============================================================= AI voice == */

/// `RvcModel` — a trained voice-conversion checkpoint.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RvcModel {
    pub id: String,
    pub name: String,
    pub description: String,
    pub accent: String,
    pub icon: String,
    pub width: f32,
    pub created_at: String,
    pub updated_at: String,
    pub model_path: String,
    pub index_path: Option<String>,
    pub sha256: String,
    pub format: String,
    pub sample_rate: u32,
    pub loaded: bool,
    pub pack_id: Option<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
}

/// `RvcSettings` — inference configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RvcSettings {
    pub transpose: f32,
    pub index_rate: f32,
    pub f0_method: F0Method,
    pub filter_radius: f32,
    pub rms_mix_rate: f32,
    pub protect: f32,
    pub chunk_ms: f32,
    pub crossfade_ms: f32,
    pub buffer_ms: f32,
    pub device: InferenceDevice,
    pub precision: Precision,
    /// Go ahead of every other program on the graphics card. Off by default:
    /// NVIDIA drivers can freeze with it.
    #[serde(default)]
    pub gpu_first: bool,
}

impl Default for RvcSettings {
    fn default() -> Self {
        Self {
            transpose: 0.0,
            index_rate: 0.5,
            f0_method: F0Method::Rmvpe,
            filter_radius: 3.0,
            rms_mix_rate: 0.25,
            protect: 0.33,
            chunk_ms: 80.0,
            crossfade_ms: 18.0,
            buffer_ms: 160.0,
            device: InferenceDevice::Auto,
            precision: Precision::Fp32,
            gpu_first: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum F0Method {
    Rmvpe,
    Fcpe,
    Harvest,
    Crepe,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum InferenceDevice {
    Auto,
    Cuda,
    Cpu,
    Directml,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PerfPreset {
    LowLatency,
    Balanced,
    HighQuality,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Precision {
    Fp32,
    Fp16,
}

/* ============================================================ discover == */

/// `DiscoverItem` — a marketplace package listing.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverItem {
    pub id: String,
    pub name: String,
    pub description: String,
    pub accent: String,
    pub icon: String,
    pub creator: String,
    pub version: String,
    pub size: u64,
    pub min_app_version: String,
    pub license: String,
    pub rating: f32,
    pub downloads: u64,
    pub published_at: String,
    pub sections: Vec<DiscoverSection>,
    pub kind: PackKind,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub update_available: bool,
    pub preview_path: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiscoverSection {
    Featured,
    Trending,
    Recent,
    Popular,
    Ai,
    Professional,
    Community,
    Collections,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PackKind {
    #[serde(rename = "effect")]
    Effect,
    #[serde(rename = "preset-collection")]
    PresetCollection,
    #[serde(rename = "ai-voice")]
    AiVoice,
}

/// Result of `check_pack_update`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackUpdateStatus {
    pub update_available: bool,
    pub version: Option<String>,
}

/* ======================================================== pack manifest == */

/// `PackManifest` — declarative package descriptor (never executable code).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackManifest {
    pub manifest_version: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub author: ManifestAuthor,
    pub license: String,
    pub kind: PackKind,
    pub min_app_version: String,
    pub accent: String,
    pub icon: String,
    pub width: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<ManifestEffect>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<ManifestPreset>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub models: Option<Vec<ManifestModelRef>>,
    /// SHA-256 of every payload file, keyed by relative filename.
    #[serde(default)]
    pub integrity: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestAuthor {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub homepage: Option<String>,
}

/// `EffectDefinition` minus the store-assigned `id`/`index`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestEffect {
    pub name: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blurb: Option<String>,
    pub category: String,
    pub accent: String,
    pub width: f32,
    pub icon: String,
    pub chain: Vec<ChainModule>,
    pub intensity: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub featured: Option<bool>,
}

/// `CustomPreset` minus the generated `id`/timestamps.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPreset {
    pub name: String,
    pub description: String,
    pub accent: String,
    pub icon: String,
    pub width: f32,
    pub chain: Vec<ChainModule>,
    pub intensity: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestModelRef {
    pub filename: String,
    pub sha256: String,
    pub bytes: u64,
}

/* ============================================================= shortcuts == */

/// `{ id, accelerator }` entry for `global_shortcuts_set`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutDef {
    pub id: String,
    pub accelerator: String,
}

/// A plain `{ ok }` acknowledgement.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OkResponse {
    pub ok: bool,
}

impl OkResponse {
    pub fn yes() -> Self {
        OkResponse { ok: true }
    }
}
