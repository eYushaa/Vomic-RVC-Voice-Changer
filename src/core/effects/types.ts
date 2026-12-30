/**
 * Effect & signal-chain type system.
 *
 * The exact same parameter schema is mirrored in Rust
 * (`src-tauri/src/dsp/mod.rs`). Keeping one declarative shape means:
 *   - the UI can render any effect's controls generically,
 *   - the Rust DSP engine can build a chain from a JSON preset,
 *   - marketplace packages are pure data, never arbitrary code.
 */

/* ------------------------------------------------------------------ module */

export type ProcessorKind =
    | "noiseGate"
    | "denoise"
    | "highpass"
    | "lowpass"
    | "bandpass"
    | "peakingEq"
    | "lowShelf"
    | "highShelf"
    | "pitchShift"
    | "formantShift"
    | "compressor"
    | "limiter"
    | "deEsser"
    | "agc"
    | "saturation"
    | "bitcrush"
    | "ringMod"
    | "autowah"
    | "distortion"
    | "chorus"
    | "flanger"
    | "phaser"
    | "delay"
    | "reverb"
    | "telephone"
    | "megaphone"
    | "spatial"
    | "vocoder"
    | "subSynth"
    | "radio";

export interface ModuleParam {
    /** Stable key used by the Rust side. */
    id: string;
    label: string;
    /** Unit suffix rendered in the value read-out. */
    unit?: string;
    min: number;
    max: number;
    step: number;
    /** Default value, always inside [min, max]. */
    value: number;
    /** Discrete option set — renders as a segmented control, not a slider. */
    options?: { value: number; label: string }[];
    /** Rendered at half width in the grid. */
    compact?: boolean;
    /** Smoothing time-constant override in ms (Rust `SmoothedParam`). */
    smoothingMs?: number;
}

/** A single node in an effect's processing graph. */
export interface ChainModule {
    kind: ProcessorKind;
    /** Unique within the chain; also the reorder handle. */
    id: string;
    label: string;
    enabled: boolean;
    /** Wet/dry mix for this node, 0-1. */
    mix?: number;
    params: ModuleParam[];
}

/* ------------------------------------------------------------------ effect */

export type EffectCategory =
    | "basic"
    | "creative"
    | "professional"
    | "ai"
    | "custom";

/** Made to tell AI voices apart; see `voiceIcons.ts`. */
export type VoiceIconName =
    | "woman"
    | "man"
    | "girl"
    | "boy"
    | "beard"
    | "grandma"
    | "grandpa"
    | "headset"
    | "robot"
    | "angel"
    | "devil"
    | "skull"
    | "cat"
    | "crown"
    | "mic"
    | "note"
    | "heart"
    | "star"
    | "flame"
    | "bolt"
    | "moon";

export type EffectIconName =
    | "none"
    | "wave"
    | "depth"
    | "balloon"
    | "circuit"
    | "broadcast"
    | "ripple"
    | "fang"
    | "hush"
    | "film"
    | "reel"
    | "spark"
    | "sliders"
    | "alien"
    | "ghost"
    | "tape"
    | "chip"
    | "radio"
    | "cathedral"
    | "cyber"
    | "dive"
    | "orbit"
    | VoiceIconName;

export interface EffectDefinition {
    id: string;
    name: string;
    /** One-line description shown under the microphone. */
    description: string;
    /** More words the search finds it by. Not shown. */
    blurb?: string;
    category: EffectCategory;
    /** Signature accent colour, `#rrggbb`. */
    accent: string;
    /**
     * Resting width as a fraction of the available strip track.
     * Deliberately irregular so the collection reads as a frequency spectrum.
     * Stable across launches.
     */
    width: number;
    icon: EffectIconName;
    /** Small monospaced index shown on the strip. */
    index: number;
    /** Processing graph, applied in order. */
    chain: ChainModule[];
    /** Recommended default intensity (0-1). */
    intensity: number;
    /** Marks the four "hero" effects that ship enabled by default. */
    featured?: boolean;
}

/* --------------------------------------------------------------- AI voices */

export interface RvcModel {
    id: string;
    name: string;
    description: string;
    accent: string;
    icon: EffectIconName;
    width: number;
    createdAt: string;
    updatedAt: string;
    /** Absolute path of the `.pth` checkpoint. */
    modelPath: string;
    /** Optional absolute path of the `.index` feature file. */
    indexPath: string | null;
    /** SHA-256 of the checkpoint, computed on import. */
    sha256: string;
    /** Checkpoint format + sample rate detected on import. */
    format: string;
    sampleRate: number;
    /** True while the sidecar is warming the model. */
    loaded: boolean;
    packId: string | null;
    tags: string[];
    favorite: boolean;
}

/** What is chosen for a voice when it is added or changed. */
export interface VoiceLook {
    name: string;
    icon: EffectIconName;
    /** The stored index, another file to use instead, or null for none. */
    indexPath: string | null;
}

export interface RvcSettings {
    /** Semitone transposition. */
    transpose: number;
    /** Feature-retrieval blending, 0-1. */
    indexRate: number;
    /** F0 extraction backend. */
    f0Method: F0Method;
    /** Median filter radius on the F0 contour. */
    filterRadius: number;
    /** RMS envelope blend between input and converted output. */
    rmsMixRate: number;
    /** Voiceless-protection strength, 0-1. */
    protect: number;
    /** Inference chunk size in ms. */
    chunkMs: number;
    /** Crossfade between inference chunks in ms. */
    crossfadeMs: number;
    /** Audio buffer size in ms. */
    bufferMs: number;
    /** Inference backend. */
    device: InferenceDevice;
    /** Numeric precision. */
    precision: "fp32" | "fp16";
    /** Go ahead of every other program on the graphics card. */
    gpuFirst: boolean;
}

export type F0Method = "rmvpe" | "fcpe" | "harvest" | "crepe";

export type InferenceDevice = "auto" | "cuda" | "cpu" | "directml";

export type PerfPreset = "lowLatency" | "balanced" | "highQuality";

/* ------------------------------------------------------------------ presets */

export interface CustomPreset {
    id: string;
    name: string;
    description: string;
    accent: string;
    icon: EffectIconName;
    width: number;
    chain: ChainModule[];
    intensity: number;
    createdAt: string;
    updatedAt: string;
}

/* ------------------------------------------------------------- marketplaces */

export interface DiscoverItem {
    id: string;
    name: string;
    description: string;
    accent: string;
    icon: EffectIconName;
    creator: string;
    version: string;
    /** Bytes. */
    size: number;
    /** Minimum Vomic version required, semver. */
    minAppVersion: string;
    license: string;
    /** Aggregated rating, 0-5. */
    rating: number;
    downloads: number;
    /** ISO date of publication. */
    publishedAt: string;
    sections: DiscoverSection[];
    /** AI packs additionally reference model assets. */
    kind: "effect" | "preset-collection" | "ai-voice";
    installed: boolean;
    installedVersion: string | null;
    updateAvailable: boolean;
    /** Local preview clip path once downloaded. */
    previewPath: string | null;
}

export type DiscoverSection =
    | "featured"
    | "trending"
    | "recent"
    | "popular"
    | "ai"
    | "professional"
    | "community"
    | "collections";

export interface PackManifest {
    manifestVersion: 1;
    id: string;
    name: string;
    version: string;
    description: string;
    author: { name: string; homepage?: string };
    license: string;
    kind: DiscoverItem["kind"];
    minAppVersion: string;
    accent: string;
    icon: EffectIconName;
    width: number;
    /** Declarative preset — validated, never executed. */
    effect?: Omit<EffectDefinition, "id" | "index">;
    preset?: Omit<CustomPreset, "id" | "createdAt" | "updatedAt">;
    models?: { filename: string; sha256: string; bytes: number }[];
    /** SHA-256 of every payload file, keyed by relative filename. */
    integrity: Record<string, string>;
}
