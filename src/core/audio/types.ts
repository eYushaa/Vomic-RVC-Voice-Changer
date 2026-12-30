/**
 * Audio-domain types shared between the Tauri bridge, the audio engines and
 * the visualisers. These mirror the payloads the Rust backend pushes over
 * events (`vomic://analysis`, `vomic://perf`, …).
 */

/** Immutable per-frame analysis snapshot. */
export interface AudioAnalysisSnapshot {
    /** Root-mean-square level, 0-1. */
    rms: number;
    /** Absolute peak level, 0-1. */
    peak: number;
    /** True when the signal has touched full scale since the last reset. */
    clipping: boolean;
    /** 16 log-spaced frequency-band magnitudes, 0-1. */
    bands: number[];
    /** ~64 downsampled waveform samples in the range -1..1. */
    waveform: number[];
    /** Decaying per-band peak-hold values, 0-1. */
    peakHold: number[];
    /** Monotonic timestamp in milliseconds. */
    timestampMs: number;
}

export interface AudioDevice {
    id: string;
    /** Human label, e.g. "Shure MV7". */
    name: string;
    /** OS-level identifier (WASAPI endpoint id). */
    nativeId: string;
    kind: "input" | "output";
    isDefault: boolean;
    /** Reported native sample rate in Hz, if known. */
    sampleRate: number | null;
    /** Reported channel count, if known. */
    channels: number | null;
}

export interface DeviceList {
    inputs: AudioDevice[];
    outputs: AudioDevice[];
    /** WebAudio/backend that produced the list. */
    backend: "wasapi" | "asio" | "coreaudio" | "webaudio" | "unknown";
}

export interface PerfStats {
    /** End-to-end audio round-trip latency in ms. */
    latencyMs: number;
    /** DSP engine CPU load, 0-1. */
    cpuLoad: number;
    /** Dropped buffers since the engine started. */
    xruns: number;
    /** RVC inference time per chunk in ms, when a model is active. */
    inferenceMs: number | null;
    /** Effective device sample rate. */
    sampleRate: number;
    /** Effective device buffer size in frames. */
    bufferFrames: number;
}

export interface HardwareInfo {
    /** CPU model string. */
    cpu: string;
    cores: number;
    /** Total system RAM in bytes. */
    totalRamBytes: number;
    /** Detected accelerators, most capable first. */
    accelerators: ("cuda" | "directml" | "cpu")[];
    /** GPU name, if any. */
    gpu: string | null;
    /** Recommended inference device + performance preset for this machine. */
    recommendedDevice: "cuda" | "directml" | "cpu";
    recommendedPreset: "lowLatency" | "balanced" | "highQuality";
}

export interface RecordingMeta {
    id: string;
    name: string;
    /** ISO timestamp when recording began. */
    createdAt: string;
    /** Duration in milliseconds. */
    durationMs: number;
    /** Applied effect id at record time, or null for the dry signal. */
    effectId: string | null;
    /** Accent hex captured for the list colour indicator. */
    accent: string;
    /** Absolute path of the processed file. */
    path: string;
    /** Absolute path of the dry/original rendering, when kept. */
    originalPath: string | null;
    /** Container format. */
    format: "wav" | "flac" | "mp3" | "ogg";
    sampleRate: number;
    /** Bit depth for PCM formats (ignored for lossy). */
    bitDepth: 16 | 24 | 32;
    channels: number;
    /** File size in bytes. */
    bytes: number;
    /** Downsampled peak envelope for waveform rendering, -1..1. */
    peaks: number[];
    favorite: boolean;
    tags: string[];
}

export interface ModelLoadProgress {
    modelId: string;
    /** 0-1 overall progress. */
    progress: number;
    /** Coarse phase label for the status line. */
    phase: "downloading" | "verifying" | "loading" | "warming" | "ready" | "error";
    message?: string;
}

/** Options passed to `start_recording`. */
export interface RecordingOptions {
    /** Record the processed signal, the dry original, or both. */
    source: "processed" | "original" | "both";
    format: "wav" | "flac" | "mp3" | "ogg";
    bitDepth: 16 | 24 | 32;
    sampleRate: number;
    /** Filename template, e.g. `vomic-{date}-{time}`. */
    filenameTemplate: string;
    /** Directory to write into; null uses the configured default. */
    directory: string | null;
}

/** The event names the backend uses to push state to the frontend. */
export const VOMIC_EVENTS = {
    analysis: "vomic://analysis",
    recording: "vomic://recording",
    perf: "vomic://perf",
    model: "vomic://model",
    devices: "vomic://devices",
    shortcut: "vomic://shortcut",
    setup: "vomic://setup",
    api: "vomic://api",
    tray: "vomic://tray",
} as const;

export type VomicEvent = (typeof VOMIC_EVENTS)[keyof typeof VOMIC_EVENTS];

/** A change another program asked for through the local server. */
export interface ApiRequest {
    id: number;
    change: unknown;
}

export interface ServerStatus {
    running: boolean;
    port: number;
    /** Why it is not running although it should. */
    problem: string | null;
}

/** What setting up the AI voice engine would do on this computer. */
export interface SetupPlan {
    /** An interpreter with PyTorch is there; nothing to install. */
    ready: boolean;
    running: boolean;
    /** Name of the NVIDIA card, if any. */
    graphics: string | null;
    note: string | null;
    downloadBytes: number;
    diskBytes: number;
    /** 0 when unknown. */
    freeBytes: number;
    folder: string;
    progress: SetupProgress | null;
}

export interface SetupProgress {
    /** 0..1 over the whole set-up. */
    progress: number;
    message: string;
}

export interface ShortcutEvent {
    accelerator: string;
    state: "pressed" | "released";
}

export interface SidecarCapabilities {
    mode?: "real" | "passthrough";
    torch?: boolean;
    cuda?: boolean;
    gpuName?: string | null;
    directml?: boolean;
    vendor?: boolean;
    /** Pitch methods whose packages are installed. */
    f0Methods?: string[];
    reason?: string | null;
}

export interface RvcSidecarStatus {
    ready: boolean;
    reason: string | null;
    pythonPath: string | null;
    servicePath: string | null;
    running: boolean;
    loadedModelId: string | null;
    capabilities: SidecarCapabilities | null;
}

export type BackendVirtualMicStatus =
    | "disabled"
    | { active: { deviceId: string } }
    | { unavailable: { reason: string } };

export interface EngineStatusSnapshot {
    running: boolean;
    sampleRate: number;
    bufferFrames: number;
    virtualMic: BackendVirtualMicStatus;
    latencyMs: number;
    monitoring: boolean;
    muted: boolean;
}

/** Payload for `vomic://recording`. */
export interface RecordingEvent {
    state: "idle" | "recording" | "paused" | "stopped";
    durationMs: number;
    /** Present when a recording is finalised. */
    meta?: RecordingMeta;
}
