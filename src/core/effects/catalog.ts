/**
 * Vomic effect catalog.
 *
 * Every entry is a declarative `EffectDefinition`: metadata for the asymmetric
 * strip UI plus a real `chain` of `ChainModule`s that the Rust DSP engine
 * compiles into an audio graph. Nothing here executes — the catalog is pure
 * data, which is exactly what makes marketplace packs safe to load.
 *
 * Widths are deliberately irregular (0.5–0.9) so the collection reads as a
 * frequency spectrum rather than a tidy list of equal bars. The widths are
 * stable constants, never randomised, so the silhouette is identical on every
 * launch.
 */

import { t, type TextKey } from "@/i18n";
import type {
    ChainModule,
    EffectCategory,
    EffectDefinition,
    ModuleParam,
    ProcessorKind,
} from "./types";

/* --------------------------------------------------------------- param DSL */

/** Compact constructor for a `ModuleParam` with sane, meaningful ranges. */
function param(
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
    unit?: string,
    extra?: Partial<ModuleParam>,
): ModuleParam {
    return { id, label, min, max, step, value, unit, ...extra };
}

/** Compact constructor for a `ChainModule`. Most modules start enabled. */
function mod(
    kind: ProcessorKind,
    id: string,
    label: string,
    params: ModuleParam[],
    opts?: { enabled?: boolean; mix?: number },
): ChainModule {
    return {
        kind,
        id,
        label,
        enabled: opts?.enabled ?? true,
        mix: opts?.mix,
        params,
    };
}

/* ------------------------------------------------------- reusable sub-graphs */

/** Tone-shaping compressor used across the "studio" style voices. */
function compressor(overrides: Partial<Record<string, number>> = {}): ChainModule {
    return mod("compressor", "comp", "compressor", [
        param("threshold", "threshold", -60, 0, 0.5, overrides.threshold ?? -20, "dB"),
        param("ratio", "ratio", 1, 20, 0.1, overrides.ratio ?? 3, "x"),
        param("attack", "attack", 0.1, 200, 0.1, overrides.attack ?? 8, "ms"),
        param("release", "release", 10, 1000, 1, overrides.release ?? 120, "ms"),
        param("makeup", "makeup", 0, 24, 0.5, overrides.makeup ?? 3, "dB"),
    ]);
}

/** Brick-wall safety limiter always placed last in a chain. */
function limiter(ceiling = -1): ChainModule {
    return mod("limiter", "limiter", "limiter", [
        param("ceiling", "ceiling", -12, 0, 0.1, ceiling, "dB"),
        param("release", "release", 5, 200, 1, 40, "ms"),
    ]);
}

function highpass(freq: number): ChainModule {
    return mod("highpass", "hp", "highPass", [
        param("frequency", "frequency", 20, 400, 1, freq, "Hz"),
        param("q", "q", 0.1, 8, 0.05, 0.707),
    ]);
}

function lowpass(freq: number): ChainModule {
    return mod("lowpass", "lp", "lowPass", [
        param("frequency", "frequency", 200, 20000, 10, freq, "Hz"),
        param("q", "q", 0.1, 8, 0.05, 0.707),
    ]);
}

function noiseGate(threshold = -55, attack = 2, release = 180, hold = 45): ChainModule {
    return mod("noiseGate", "gate", "noiseGate", [
        param("threshold", "threshold", -80, -20, 1, threshold, "dB"),
        param("attack", "attack", 0.1, 20, 0.1, attack, "ms"),
        param("release", "release", 20, 500, 1, release, "ms"),
        param("hold", "hold", 0, 250, 5, hold, "ms"),
    ]);
}

function deEsser(frequency = 6500, amount = 0.45, threshold = -28): ChainModule {
    return mod("deEsser", "deess", "deEsser", [
        param("frequency", "frequency", 4000, 10000, 100, frequency, "Hz"),
        param("amount", "amount", 0, 1, 0.01, amount),
        param("threshold", "threshold", -50, -10, 1, threshold, "dB"),
    ]);
}

/* -------------------------------------------------------------- BASIC BANK */

/** Name and description are in `src/i18n/languages`, under "effect.<id>". */
type Plain = Omit<EffectDefinition, "name" | "description">;

function named(effects: Plain[]): EffectDefinition[] {
    return effects.map((effect) => ({
        ...effect,
        get name() { return t(`effect.${effect.id}.name` as TextKey); },
        get description() { return t(`effect.${effect.id}.description` as TextKey); },
    }));
}

const basic = named([
    {
        // An empty chain: what comes in goes out, sample for sample.
        id: "none",
        category: "basic",
        accent: "#343432",
        width: 0.7,
        icon: "none",
        index: 0,
        intensity: 1,
        chain: [],
    },
    {
        id: "natural",
        blurb: "Transparent broadcast polish: hysteresis gate, subtle noise filter, de-mud & gentle presence.",
        category: "basic",
        accent: "#343432",
        width: 0.76,
        icon: "wave",
        index: 1,
        featured: true,
        intensity: 1,
        chain: [
            noiseGate(-56, 2, 160, 50),
            mod("denoise", "denoise", "noiseFilter", [
                param("amount", "amount", 0, 1, 0.01, 0.25),
            ]),
            highpass(80),
            mod("peakingEq", "demud", "deMud", [
                param("frequency", "frequency", 150, 500, 5, 260, "Hz"),
                param("gain", "gain", -8, 4, 0.1, -1.5, "dB"),
                param("q", "q", 0.3, 4, 0.05, 1.0),
            ]),
            mod("peakingEq", "presence", "presence", [
                param("frequency", "frequency", 1000, 8000, 10, 3400, "Hz"),
                param("gain", "gain", -12, 12, 0.1, 1.8, "dB"),
                param("q", "q", 0.2, 6, 0.05, 0.9),
            ]),
            mod("highShelf", "air", "air", [
                param("frequency", "frequency", 5000, 14000, 100, 10000, "Hz"),
                param("gain", "gain", -6, 8, 0.1, 1.2, "dB"),
            ]),
            compressor({ threshold: -19, ratio: 2.2, attack: 10, release: 110, makeup: 2 }),
            deEsser(6800, 0.3, -28),
            limiter(-1),
        ],
    },
    {
        id: "deep",
        blurb: "Pitch-synchronous, formant-true shift with chest warmth and articulate presence.",
        category: "basic",
        accent: "#5269E8",
        width: 0.64,
        icon: "depth",
        index: 2,
        featured: true,
        intensity: 1,
        chain: [
            highpass(60),
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", -12, 12, 0.1, -3.5, "st", { compact: true }),
                param("formant", "formant", 0.6, 1.4, 0.01, 0.9, "x", { compact: true }),
                param("detune", "detune", -30, 30, 1, 0, "ct", { compact: true }),
                param("sub", "sub", 0, 1, 0.01, 0.12, undefined, { compact: true }),
            ]),
            mod("lowShelf", "chest", "chest", [
                param("frequency", "frequency", 60, 400, 1, 165, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 3.0, "dB"),
            ]),
            mod("peakingEq", "mud", "deMud", [
                param("frequency", "frequency", 180, 600, 1, 310, "Hz"),
                param("gain", "gain", -12, 6, 0.1, -3, "dB"),
                param("q", "q", 0.2, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "presence", "articulation", [
                param("frequency", "frequency", 1800, 6500, 10, 3400, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 2.5, "dB"),
                param("q", "q", 0.3, 5, 0.05, 0.9),
            ]),
            compressor({ threshold: -22, ratio: 3, makeup: 3 }),
            limiter(-1),
        ],
    },
    {
        id: "highpitch",
        blurb: "Formant-tuned, pitch-synchronous lift paired with an air shelf and split-band de-esser.",
        category: "basic",
        accent: "#E8A0C4",
        width: 0.71,
        icon: "balloon",
        index: 3,
        intensity: 1,
        chain: [
            highpass(95),
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", -12, 12, 0.1, 3.5, "st", { compact: true }),
                param("formant", "formant", 0.6, 1.5, 0.01, 1.08, "x", { compact: true }),
                param("detune", "detune", -30, 30, 1, 0, "ct", { compact: true }),
            ]),
            mod("highShelf", "air", "air", [
                param("frequency", "frequency", 4000, 14000, 100, 7500, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 3.5, "dB"),
            ]),
            deEsser(6800, 0.45, -26),
            compressor({ threshold: -20, ratio: 2.5, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "helium",
        blurb: "Upward pitch + high formant shift that shrinks the vocal tract cleanly.",
        category: "basic",
        accent: "#F3BD45",
        width: 0.81,
        icon: "balloon",
        index: 4,
        intensity: 1,
        chain: [
            highpass(135),
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", 0, 24, 0.1, 7.5, "st", { compact: true }),
                param("formant", "formant", 0.8, 1.8, 0.01, 1.34, "x", { compact: true }),
                param("detune", "detune", -30, 30, 1, 0, "ct", { compact: true }),
            ]),
            mod("peakingEq", "spark", "spark", [
                param("frequency", "frequency", 2200, 7000, 10, 3800, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 1.5, "dB"),
                param("q", "q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 3, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "bassboost",
        blurb: "Pitch-tracked sub-octave synth, resonant low shelf and ADAA tube harmonics.",
        category: "basic",
        accent: "#3E7CB1",
        width: 0.59,
        icon: "depth",
        index: 5,
        intensity: 1,
        chain: [
            highpass(40),
            mod("subSynth", "subsynth", "subSynth", [
                param("sub", "sub", 0, 1, 0.01, 0.36),
                param("growl", "growl", 0, 1, 0.01, 0.0),
                param("bite", "bite", 0, 1, 0.01, 0.1),
                param("mix", "mix", 0, 1, 0.01, 0.7),
            ]),
            mod("lowShelf", "sub", "subShelf", [
                param("frequency", "frequency", 40, 200, 1, 95, "Hz"),
                param("gain", "gain", -6, 18, 0.1, 8, "dB"),
            ]),
            mod("saturation", "harmonics", "tubeHarmonics", [
                param("drive", "drive", 0, 1, 0.01, 0.32),
                param("tone", "tone", 0, 1, 0.01, 0.38),
                param("mix", "mix", 0, 1, 0.01, 0.45),
            ]),
            compressor({ threshold: -18, ratio: 3, makeup: 2 }),
            limiter(-1.5),
        ],
    },
    {
        id: "warm",
        blurb: "Broadcast close-mic warmth: hysteresis gate, chest lift, ADAA tape polish & silky top.",
        category: "basic",
        accent: "#C98A5E",
        width: 0.68,
        icon: "spark",
        index: 6,
        intensity: 1,
        chain: [
            noiseGate(-56, 2, 170, 50),
            mod("denoise", "denoise", "noiseFilter", [
                param("amount", "amount", 0, 1, 0.01, 0.25),
            ]),
            highpass(70),
            mod("lowShelf", "body", "chestWarmth", [
                param("frequency", "frequency", 80, 320, 5, 145, "Hz"),
                param("gain", "gain", -6, 8, 0.1, 4.5, "dB"),
            ]),
            mod("peakingEq", "demud", "boxinessTrim", [
                param("frequency", "frequency", 180, 600, 5, 320, "Hz"),
                param("gain", "gain", -8, 4, 0.1, -3.0, "dB"),
                param("q", "q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("saturation", "tape", "tape", [
                param("drive", "drive", 0, 1, 0.01, 0.42),
                param("tone", "tone", 0, 1, 0.01, 0.35),
                param("mix", "mix", 0, 1, 0.01, 0.8),
            ]),
            mod("highShelf", "silk", "silk", [
                param("frequency", "frequency", 6000, 14000, 100, 9000, "Hz"),
                param("gain", "gain", -8, 4, 0.1, -3.5, "dB"),
            ]),
            compressor({ threshold: -20, ratio: 2.5, attack: 12, release: 140, makeup: 2.5 }),
            deEsser(6500, 0.35, -28),
            limiter(-1),
        ],
    },
    {
        id: "crystal",
        blurb: "AI noise filter, de-mud trim, vocal clarity & air lift with program compression.",
        category: "basic",
        accent: "#48B8C4",
        width: 0.73,
        icon: "spark",
        index: 7,
        intensity: 1,
        chain: [
            noiseGate(-54, 2, 160, 45),
            mod("denoise", "denoise", "noiseFilter", [
                param("amount", "amount", 0, 1, 0.01, 0.55),
            ]),
            highpass(85),
            mod("peakingEq", "demud", "deMud", [
                param("frequency", "frequency", 160, 500, 5, 280, "Hz"),
                param("gain", "gain", -8, 4, 0.1, -2.5, "dB"),
                param("q", "q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "clarity", "clarity", [
                param("frequency", "frequency", 2000, 8000, 10, 3800, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 3.2, "dB"),
                param("q", "q", 0.2, 6, 0.05, 0.85),
            ]),
            mod("highShelf", "air", "air", [
                param("frequency", "frequency", 5000, 14000, 100, 10500, "Hz"),
                param("gain", "gain", -4, 8, 0.1, 2.8, "dB"),
            ]),
            deEsser(6500, 0.5, -27),
            compressor({ threshold: -18, ratio: 2.8, attack: 6, release: 105, makeup: 2.5 }),
            limiter(-1),
        ],
    },
    {
        id: "whisper",
        blurb: "Resynthesised breath with no trace of pitch, close-ear spatial widener and intimate room.",
        category: "basic",
        accent: "#A3A8C8",
        width: 0.84,
        icon: "hush",
        index: 8,
        intensity: 1,
        chain: [
            highpass(190),
            mod("vocoder", "whisper", "whisperVocoder", [
                param("noise", "breath", 0.5, 1, 0.01, 1.0),
                param("formant", "formant", 0.7, 1.4, 0.01, 1.03, "x"),
                param("release", "release", 8, 80, 1, 20, "ms"),
                param("mix", "mix", 0, 1, 0.01, 1.0),
            ]),
            mod("highShelf", "air", "breathAir", [
                param("frequency", "frequency", 3500, 11000, 100, 5800, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 0.0, "dB"),
            ]),
            deEsser(6500, 0.45, -26),
            mod("spatial", "close", "closeEar", [
                param("width", "width", 0, 2, 0.01, 1.15, "x"),
            ]),
            mod("reverb", "intimate", "room", [
                param("size", "size", 0, 1, 0.01, 0.22),
                param("decay", "decay", 0.1, 3, 0.05, 0.55, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.7),
                param("mix", "mix", 0, 1, 0.01, 0.16),
            ]),
            compressor({ threshold: -28, ratio: 3.5, makeup: 1 }),
            limiter(-1),
        ],
    },
    {
        id: "studio",
        blurb: "Reference broadcast strip: hysteresis gate, noise filter, proximity warmth, subtle tube polish & optical comp.",
        category: "basic",
        accent: "#4F6E8C",
        width: 0.66,
        icon: "sliders",
        index: 9,
        intensity: 1,
        chain: [
            noiseGate(-54, 2.5, 180, 55),
            mod("denoise", "denoise", "noiseFilter", [
                param("amount", "amount", 0, 1, 0.01, 0.45),
            ]),
            highpass(85),
            mod("lowShelf", "proximity", "proximity", [
                param("frequency", "frequency", 70, 260, 5, 130, "Hz"),
                param("gain", "gain", -6, 8, 0.1, 3.5, "dB"),
            ]),
            mod("peakingEq", "body", "boxinessTrim", [
                param("frequency", "frequency", 150, 500, 5, 290, "Hz"),
                param("gain", "gain", -8, 6, 0.1, -2.8, "dB"),
                param("q", "q", 0.2, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "presence", "presence", [
                param("frequency", "frequency", 2000, 9000, 10, 3500, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 4.0, "dB"),
                param("q", "q", 0.2, 6, 0.05, 0.9),
            ]),
            mod("highShelf", "air", "air", [
                param("frequency", "frequency", 5000, 14000, 100, 10000, "Hz"),
                param("gain", "gain", -4, 8, 0.1, 3.5, "dB"),
            ]),
            mod("saturation", "polish", "tubePolish", [
                param("drive", "drive", 0, 1, 0.01, 0.22),
                param("tone", "tone", 0, 1, 0.01, 0.55),
                param("mix", "mix", 0, 1, 0.01, 0.5),
            ]),
            compressor({ threshold: -25, ratio: 4, attack: 5, release: 110, makeup: 5 }),
            deEsser(6600, 0.48, -27),
            limiter(-1),
        ],
    },
    {
        id: "telephone",
        blurb: "4th-order 300–3400 Hz passband with dual handset peaks and carbon-button grit.",
        category: "basic",
        accent: "#7C8A3E",
        width: 0.57,
        icon: "broadcast",
        index: 10,
        intensity: 1,
        chain: [
            mod("telephone", "phone", "telephone", [
                param("lowCut", "lowCut", 200, 600, 10, 300, "Hz"),
                param("highCut", "highCut", 2400, 4000, 10, 3400, "Hz"),
                param("drive", "drive", 0, 1, 0.01, 0.45),
            ]),
            compressor({ threshold: -22, ratio: 4, attack: 3, release: 90, makeup: 3 }),
            limiter(-2),
        ],
    },
    {
        id: "radio",
        blurb: "Narrow speaker band, valve drive, light static and tight broadcast compression.",
        category: "basic",
        accent: "#ED784A",
        width: 0.58,
        icon: "radio",
        index: 11,
        intensity: 1,
        chain: [
            mod("radio", "tx", "broadcastBand", [
                param("lowCut", "lowCut", 80, 500, 10, 260, "Hz"),
                param("highCut", "highCut", 3500, 12000, 100, 4300, "Hz"),
                param("drive", "drive", 0, 1, 0.01, 0.5),
                param("static", "static", 0, 1, 0.01, 0.05),
                param("squelch", "squelch", 0, 1, 0.01, 0.0),
                param("mix", "mix", 0, 1, 0.01, 1.0),
            ]),
            mod("lowShelf", "punch", "broadcastLow", [
                param("frequency", "frequency", 80, 240, 5, 140, "Hz"),
                param("gain", "gain", -4, 8, 0.1, 3, "dB"),
            ]),
            mod("peakingEq", "sparkle", "sparkle", [
                param("frequency", "frequency", 3000, 9000, 10, 3000, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 3.0, "dB"),
                param("q", "q", 0.2, 4, 0.05, 0.7),
            ]),
            compressor({ threshold: -28, ratio: 6, attack: 2, release: 90, makeup: 6 }),
            limiter(-0.5),
        ],
    },
    {
        id: "megaphone",
        blurb: "Dual-cone horn resonance, throat comb reflection and ADAA bullhorn overdrive.",
        category: "basic",
        accent: "#C94F3D",
        width: 0.62,
        icon: "broadcast",
        index: 12,
        intensity: 1,
        chain: [
            mod("megaphone", "mega", "megaphone", [
                param("frequency", "frequency", 600, 2600, 10, 1600, "Hz"),
                param("resonance", "resonance", 0, 1, 0.01, 0.45),
                param("drive", "drive", 0, 1, 0.01, 0.45),
            ]),
            mod("delay", "slap", "hornSlap", [
                param("time", "time", 15, 160, 1, 55, "ms"),
                param("feedback", "feedback", 0, 0.6, 0.01, 0.2),
                param("tone", "tone", 0, 1, 0.01, 0.45),
                param("mix", "mix", 0, 1, 0.01, 0.18),
            ]),
            limiter(-1),
        ],
    },
]);

/* ----------------------------------------------------------- CREATIVE BANK */

const creative = named([
    {
        id: "robot",
        blurb: "28-band PolyBLEP sawtooth channel vocoder with chord harmonics and a light metallic comb.",
        category: "creative",
        accent: "#8B70E8",
        width: 0.7,
        icon: "circuit",
        index: 13,
        featured: true,
        intensity: 1,
        chain: [
            compressor({ threshold: -24, ratio: 5, attack: 2, release: 80, makeup: 4 }),
            mod("vocoder", "vocoder", "28BandVocoder", [
                param("carrier", "carrier", 55, 280, 1, 105, "Hz"),
                param("chord", "chord", 0, 1, 0.01, 0.25),
                param("noise", "breath", 0, 1, 0.01, 0.08),
                param("track", "track", 0, 1, 0.01, 0.0),
                param("formant", "formant", 0.6, 1.5, 0.01, 0.96, "x"),
                param("mix", "mix", 0, 1, 0.01, 1.0),
            ]),
            mod("flanger", "comb", "metallicComb", [
                param("rate", "rate", 0.05, 4, 0.01, 0.25, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.35),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.35),
                param("mix", "mix", 0, 1, 0.01, 0.12),
            ]),
            mod("peakingEq", "edge", "edge", [
                param("frequency", "frequency", 1200, 6000, 10, 2600, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 2.0, "dB"),
                param("q", "q", 0.5, 6, 0.05, 1.3),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "alien",
        blurb: "Pitch + formant warp, sweeping phaser, flanger and cosmic shimmer tail.",
        category: "creative",
        accent: "#6FD08C",
        width: 0.6,
        icon: "alien",
        index: 14,
        intensity: 1,
        chain: [
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", -12, 12, 0.1, 2.5, "st", { compact: true }),
                param("formant", "formant", 0.6, 1.6, 0.01, 1.32, "x", { compact: true }),
                param("detune", "detune", -30, 30, 1, 10, "ct", { compact: true }),
            ]),
            mod("phaser", "warp", "warp", [
                param("rate", "rate", 0.05, 6, 0.01, 0.6, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.6),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.4),
                param("mix", "mix", 0, 1, 0.01, 0.4),
            ]),
            mod("flanger", "flutter", "flutter", [
                param("rate", "rate", 0.05, 5, 0.01, 0.8, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.35),
                param("feedback", "feedback", 0, 0.85, 0.01, 0.35),
                param("mix", "mix", 0, 1, 0.01, 0.25),
            ]),
            mod("reverb", "shimmer", "cosmicShimmer", [
                param("size", "size", 0, 1, 0.01, 0.65),
                param("decay", "decay", 0.3, 8, 0.05, 1.4, "s"),
                param("shimmer", "shimmer", 0, 1, 0.01, 0.45),
                param("mix", "mix", 0, 1, 0.01, 0.22),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "monster",
        blurb: "Deep pitch-synchronous shift + giant formant, throat growl SubSynth and dark cavern reverb.",
        category: "creative",
        accent: "#D84F52",
        width: 0.67,
        icon: "fang",
        index: 15,
        intensity: 1,
        chain: [
            noiseGate(-55, 2, 180, 45),
            highpass(65),
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", -18, 0, 0.1, -6.5, "st", { compact: true }),
                param("formant", "formant", 0.5, 1.1, 0.01, 0.68, "x", { compact: true }),
                param("sub", "subOct", 0, 1, 0.01, 0.45, undefined, { compact: true }),
            ]),
            mod("subSynth", "creature", "throatGrowl", [
                param("sub", "sub", 0, 1, 0.01, 0.4),
                param("growl", "growl", 0, 1, 0.01, 0.62),
                param("bite", "bite", 0, 1, 0.01, 0.58),
                param("mix", "mix", 0, 1, 0.01, 0.85),
            ]),
            mod("lowShelf", "sub", "sub", [
                param("frequency", "frequency", 40, 160, 1, 85, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 3.0, "dB"),
            ]),
            mod("peakingEq", "demud", "deMud", [
                param("frequency", "frequency", 160, 500, 5, 280, "Hz"),
                param("gain", "gain", -10, 4, 0.1, -3.5, "dB"),
                param("q", "q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("reverb", "cavern", "cavern", [
                param("size", "size", 0, 1, 0.01, 0.65),
                param("decay", "decay", 0.2, 6, 0.05, 1.3, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.72),
                param("mix", "mix", 0, 1, 0.01, 0.18),
            ]),
            compressor({ threshold: -20, ratio: 3.5, makeup: 3 }),
            limiter(-1),
        ],
    },
    {
        id: "demon",
        blurb: "Dual-octave dark pitch, throat snarl, 3-voice chorus, ADAA grit and abyssal reverb.",
        category: "creative",
        accent: "#7A2E3A",
        width: 0.63,
        icon: "fang",
        index: 16,
        intensity: 1,
        chain: [
            noiseGate(-54, 2, 180, 45),
            highpass(65),
            mod("pitchShift", "pitch", "pitchFormant", [
                param("semitones", "shift", -18, 0, 0.1, -5.0, "st", { compact: true }),
                param("formant", "formant", 0.55, 1.1, 0.01, 0.74, "x", { compact: true }),
                param("sub", "subOct", 0, 1, 0.01, 0.55, undefined, { compact: true }),
                param("detune", "detune", -30, 30, 1, -14, "ct", { compact: true }),
            ]),
            mod("subSynth", "creature", "infernalSnarl", [
                param("sub", "sub", 0, 1, 0.01, 0.38),
                param("growl", "growl", 0, 1, 0.01, 0.45),
                param("bite", "bite", 0, 1, 0.01, 0.48),
                param("mix", "mix", 0, 1, 0.01, 0.75),
            ]),
            mod("chorus", "detune", "legionChorus", [
                param("rate", "rate", 0.05, 3, 0.01, 0.45, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.65),
                param("mix", "mix", 0, 1, 0.01, 0.42),
            ]),
            mod("saturation", "grit", "grit", [
                param("drive", "drive", 0, 1, 0.01, 0.38),
                param("tone", "tone", 0, 1, 0.01, 0.36),
                param("mix", "mix", 0, 1, 0.01, 0.55),
            ]),
            mod("reverb", "abyss", "abyss", [
                param("size", "size", 0, 1, 0.01, 0.85),
                param("decay", "decay", 0.2, 8, 0.05, 3.4, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.62),
                param("predelay", "preDelay", 0, 150, 1, 25, "ms"),
                param("mix", "mix", 0, 1, 0.01, 0.36),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "ghost",
        blurb: "Cepstral formant lift, whisper mist layer, 3-voice chorus and ethereal shimmer tail.",
        category: "creative",
        accent: "#9FB4C9",
        width: 0.75,
        icon: "ghost",
        index: 17,
        intensity: 1,
        chain: [
            highpass(180),
            mod("formantShift", "formant", "formant", [
                param("ratio", "ratio", 1.0, 1.5, 0.01, 1.16, "x"),
            ]),
            mod("vocoder", "mistvoice", "whisperMist", [
                param("noise", "breath", 0.5, 1, 0.01, 0.95),
                param("formant", "formant", 0.7, 1.4, 0.01, 1.12, "x"),
                param("mix", "mix", 0, 1, 0.01, 0.45),
            ]),
            mod("chorus", "shimmer", "ensemble", [
                param("rate", "rate", 0.05, 3, 0.01, 0.55, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.5),
                param("mix", "mix", 0, 1, 0.01, 0.25),
            ]),
            mod("phaser", "drift", "drift", [
                param("rate", "rate", 0.02, 2, 0.01, 0.28, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.45),
                param("feedback", "feedback", 0, 0.8, 0.01, 0.35),
                param("mix", "mix", 0, 1, 0.01, 0.2),
            ]),
            mod("delay", "wisp", "wisp", [
                param("time", "time", 40, 400, 1, 320, "ms"),
                param("feedback", "feedback", 0, 0.8, 0.01, 0.4),
                param("tone", "tone", 0, 1, 0.01, 0.7),
                param("mix", "mix", 0, 1, 0.01, 0.1),
            ]),
            mod("reverb", "mist", "mistShimmer", [
                param("size", "size", 0, 1, 0.01, 0.9),
                param("decay", "decay", 0.2, 8, 0.05, 3.6, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.5),
                param("shimmer", "shimmer", 0, 1, 0.01, 0.35),
                param("mix", "mix", 0, 1, 0.01, 0.42),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "underwater",
        blurb: "Steep low-pass with swirling resonance, 3-voice chorus and watery echo.",
        category: "creative",
        accent: "#2E8B9E",
        width: 0.69,
        icon: "dive",
        index: 18,
        intensity: 1,
        chain: [
            mod("autowah", "swirl", "swirl", [
                param("rate", "rate", 0.05, 4, 0.01, 0.3, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.65),
                param("resonance", "resonance", 0, 0.95, 0.01, 0.45),
                param("mix", "mix", 0, 1, 0.01, 0.45),
            ]),
            lowpass(720),
            mod("lowpass", "depth", "depth", [
                param("frequency", "frequency", 200, 20000, 10, 1000, "Hz"),
                param("q", "q", 0.1, 8, 0.05, 0.707),
            ]),
            mod("chorus", "bubbles", "current", [
                param("rate", "rate", 0.1, 4, 0.01, 0.4, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.55),
                param("mix", "mix", 0, 1, 0.01, 0.3),
            ]),
            mod("delay", "ripple", "ripple", [
                param("time", "time", 30, 300, 1, 160, "ms"),
                param("feedback", "feedback", 0, 0.8, 0.01, 0.42),
                param("tone", "tone", 0, 1, 0.01, 0.25),
                param("mix", "mix", 0, 1, 0.01, 0.14),
            ]),
            limiter(-2),
        ],
    },
    {
        id: "space",
        blurb: "Long delays feeding a Dattorro Figure-of-8 shimmer nebula reverb.",
        category: "creative",
        accent: "#5A6BC4",
        width: 0.77,
        icon: "orbit",
        index: 19,
        intensity: 1,
        chain: [
            mod("delay", "pingpong", "orbitDelay", [
                param("time", "time", 80, 900, 1, 410, "ms"),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.52),
                param("tone", "tone", 0, 1, 0.01, 0.65),
                param("mix", "mix", 0, 1, 0.01, 0.38),
            ]),
            mod("reverb", "nebula", "nebula", [
                param("size", "size", 0, 1, 0.01, 0.92),
                param("decay", "decay", 0.5, 10, 0.05, 5.4, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.32),
                param("predelay", "preDelay", 0, 200, 1, 35, "ms"),
                param("shimmer", "shimmer", 0, 1, 0.01, 0.6),
                param("mix", "mix", 0, 1, 0.01, 0.48),
            ]),
            mod("highShelf", "sparkle", "sparkle", [
                param("frequency", "frequency", 4000, 14000, 100, 9000, "Hz"),
                param("gain", "gain", -6, 8, 0.1, 3, "dB"),
            ]),
            limiter(-1.5),
        ],
    },
    {
        id: "cybernetic",
        blurb: "Pitch-tracked chromatic vocoder, ADAA harmonic exciter and servo flanger.",
        category: "creative",
        accent: "#38C6D9",
        width: 0.61,
        icon: "cyber",
        index: 20,
        intensity: 1,
        chain: [
            noiseGate(-54, 1.5, 140, 35),
            mod("vocoder", "cyber", "quantisedVocoder", [
                param("carrier", "basePitch", 55, 280, 1, 130, "Hz"),
                param("track", "track", 0, 1, 0.01, 1.0),
                param("quantize", "quantise", 0, 1, 0.01, 1.0),
                param("chord", "chord", 0, 1, 0.01, 0.25),
                param("noise", "breath", 0, 1, 0.01, 0.15),
                param("formant", "formant", 0.6, 1.4, 0.01, 0.94, "x"),
                param("mix", "mix", 0, 1, 0.01, 0.4),
            ]),
            mod("saturation", "exciter", "exciter", [
                param("drive", "drive", 0, 1, 0.01, 0.3),
                param("tone", "tone", 0, 1, 0.01, 0.7),
                param("mix", "mix", 0, 1, 0.01, 0.5),
            ]),
            mod("flanger", "servo", "servoComb", [
                param("rate", "rate", 0.05, 5, 0.01, 0.4, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.45),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.5),
                param("mix", "mix", 0, 1, 0.01, 0.3),
            ]),
            mod("peakingEq", "metal", "metal", [
                param("frequency", "frequency", 2000, 9000, 10, 4200, "Hz"),
                param("gain", "gain", -6, 12, 0.1, 3.0, "dB"),
                param("q", "q", 1, 12, 0.1, 1.5),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "glitch",
        blurb: "Low-bit quantisation with a broken delay that misfires the tail.",
        category: "creative",
        accent: "#B14FD8",
        width: 0.64,
        icon: "chip",
        index: 21,
        intensity: 1,
        chain: [
            mod("bitcrush", "crush", "crush", [
                param("bits", "bits", 3, 12, 1, 6),
                param("rate", "rate", 0.1, 1, 0.01, 0.35, "x"),
            ]),
            mod("delay", "stutter", "stutter", [
                param("time", "time", 10, 120, 1, 45, "ms"),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.62),
                param("tone", "tone", 0, 1, 0.01, 0.85),
                param("mix", "mix", 0, 1, 0.01, 0.45),
            ]),
            limiter(-1.5),
        ],
    },
    {
        id: "echo",
        blurb: "A bright, interpolated delay with clean low-cut feedback that trails a phrase.",
        category: "creative",
        accent: "#49A8A0",
        width: 0.74,
        icon: "ripple",
        index: 22,
        featured: true,
        intensity: 1,
        chain: [
            mod("delay", "echo", "echo", [
                param("time", "time", 40, 800, 1, 260, "ms"),
                param("feedback", "feedback", 0, 0.85, 0.01, 0.42),
                param("tone", "tone", 0, 1, 0.01, 0.6),
                param("mix", "mix", 0, 1, 0.01, 0.4),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "cathedral",
        blurb: "Deep speech-ducked Dattorro stone hall with commanding early reflections and high roll-off.",
        category: "creative",
        accent: "#8A7FB8",
        width: 0.66,
        icon: "cathedral",
        index: 23,
        intensity: 1,
        chain: [
            highpass(90),
            mod("reverb", "hall", "hall", [
                param("size", "size", 0, 1, 0.01, 0.88),
                param("decay", "decay", 0.5, 12, 0.05, 5.8, "s"),
                param("predelay", "preDelay", 0, 200, 1, 48, "ms"),
                param("damping", "damping", 0, 1, 0.01, 0.52),
                param("er", "reflections", 0, 1, 0.01, 0.55),
                param("duck", "speechDuck", 0, 1, 0.01, 0.35),
                param("shimmer", "airBloom", 0, 1, 0.01, 0.05),
                param("mix", "mix", 0, 1, 0.01, 0.46),
            ]),
            lowpass(7500),
            limiter(-2),
        ],
    },
    {
        id: "vintagetape",
        blurb: "3-voice flutter, ADAA tape saturation and a rolled-off top like a well-used reel.",
        category: "creative",
        accent: "#B78A5B",
        width: 0.6,
        icon: "tape",
        index: 24,
        intensity: 1,
        chain: [
            highpass(95),
            mod("chorus", "flutter", "flutter", [
                param("rate", "rate", 0.05, 2, 0.01, 0.35, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.28),
                param("mix", "mix", 0, 1, 0.01, 0.35),
            ]),
            mod("saturation", "tape", "tape", [
                param("drive", "drive", 0, 1, 0.01, 0.38),
                param("tone", "tone", 0, 1, 0.01, 0.25),
                param("mix", "mix", 0, 1, 0.01, 0.85),
            ]),
            lowpass(8500),
            limiter(-1),
        ],
    },
    {
        id: "cinematic",
        blurb: "Sub weight, studio compression, ensemble width and a lush Dattorro plate reverb.",
        category: "creative",
        accent: "#355C79",
        width: 0.62,
        icon: "film",
        index: 25,
        featured: true,
        intensity: 1,
        chain: [
            noiseGate(-56, 2, 180, 50),
            mod("lowShelf", "sub", "sub", [
                param("frequency", "frequency", 40, 160, 1, 95, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 4, "dB"),
            ]),
            mod("peakingEq", "demud", "focus", [
                param("frequency", "frequency", 180, 500, 5, 280, "Hz"),
                param("gain", "gain", -8, 4, 0.1, -2.5, "dB"),
                param("q", "q", 0.3, 4, 0.05, 1.0),
            ]),
            mod("highShelf", "air", "air", [
                param("frequency", "frequency", 4000, 14000, 100, 7500, "Hz"),
                param("gain", "gain", -4, 8, 0.1, 2.5, "dB"),
            ]),
            compressor({ threshold: -20, ratio: 3.2, attack: 6, release: 130, makeup: 3 }),
            mod("spatial", "width", "width", [
                param("width", "width", 0, 2, 0.01, 1.35, "x"),
            ]),
            mod("reverb", "plate", "plate", [
                param("size", "size", 0, 1, 0.01, 0.72),
                param("decay", "decay", 0.3, 10, 0.05, 3.2, "s"),
                param("damping", "damping", 0, 1, 0.01, 0.45),
                param("predelay", "preDelay", 0, 150, 1, 22, "ms"),
                param("mix", "mix", 0, 1, 0.01, 0.35),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "eightbit",
        blurb: "Aggressive sample-rate and bit reduction for authentic retro-game voice.",
        category: "creative",
        accent: "#4FA84F",
        width: 0.58,
        icon: "chip",
        index: 26,
        intensity: 1,
        chain: [
            mod("bitcrush", "crush", "crush", [
                param("bits", "bits", 2, 8, 1, 4),
                param("rate", "rate", 0.05, 0.5, 0.01, 0.2, "x"),
            ]),
            highpass(300),
            limiter(-2),
        ],
    },
    {
        id: "walkietalkie",
        blurb: "Tactical VHF band-limit, RF static, FET compander clip and authentic squelch tail.",
        category: "creative",
        accent: "#8C8C4A",
        width: 0.55,
        icon: "radio",
        index: 27,
        intensity: 1,
        chain: [
            mod("radio", "vhf", "vHFTransceiver", [
                param("lowCut", "lowCut", 200, 800, 10, 420, "Hz"),
                param("highCut", "highCut", 1800, 4200, 10, 2900, "Hz"),
                param("drive", "drive", 0, 1, 0.01, 0.5),
                param("static", "static", 0, 1, 0.01, 0.06),
                param("squelch", "squelch", 0, 1, 0.01, 0.55),
            ]),
            limiter(-1),
        ],
    },
]);

/* ----------------------------------------------------- PROFESSIONAL PRESETS */

const professional = named([
    {
        id: "pro-noise-suppression",
        blurb: "Voice-band hysteresis gate into AI noise filter, de-esser & clarity lift.",
        category: "professional",
        accent: "#5B7C99",
        width: 0.72,
        icon: "sliders",
        index: 28,
        intensity: 1,
        chain: [
            noiseGate(-50, 2, 200, 55),
            mod("denoise", "denoise", "noiseFilter", [
                param("amount", "amount", 0, 1, 0.01, 0.78),
            ]),
            highpass(90),
            deEsser(6500, 0.4, -28),
            mod("peakingEq", "clarity", "clarity", [
                param("frequency", "frequency", 1800, 6500, 10, 3500, "Hz"),
                param("gain", "gain", -6, 8, 0.1, 2.0, "dB"),
                param("q", "q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 2.2, attack: 8, release: 120, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "pro-parametric-eq",
        blurb: "A four-band parametric with low/high shelves and two peaking bands.",
        category: "professional",
        accent: "#3E7FA0",
        width: 0.79,
        icon: "sliders",
        index: 29,
        intensity: 1,
        chain: [
            mod("lowShelf", "low", "lowShelf", [
                param("frequency", "frequency", 40, 300, 1, 120, "Hz"),
                param("gain", "gain", -12, 12, 0.1, 0, "dB"),
            ]),
            mod("peakingEq", "loMid", "lowMid", [
                param("frequency", "frequency", 200, 1200, 10, 400, "Hz"),
                param("gain", "gain", -12, 12, 0.1, 0, "dB"),
                param("q", "q", 0.3, 6, 0.05, 1.0),
            ]),
            mod("peakingEq", "hiMid", "highMid", [
                param("frequency", "frequency", 1200, 6000, 10, 2800, "Hz"),
                param("gain", "gain", -12, 12, 0.1, 0, "dB"),
                param("q", "q", 0.3, 6, 0.05, 1.0),
            ]),
            mod("highShelf", "high", "highShelf", [
                param("frequency", "frequency", 4000, 14000, 100, 8000, "Hz"),
                param("gain", "gain", -12, 12, 0.1, 0, "dB"),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-compressor",
        blurb: "Feed-forward compressor with sidechain HPF and makeup gain for glue.",
        category: "professional",
        accent: "#4B6B8A",
        width: 0.61,
        icon: "sliders",
        index: 30,
        intensity: 1,
        chain: [
            compressor({ threshold: -20, ratio: 3, attack: 8, release: 120, makeup: 3 }),
            limiter(-1),
        ],
    },
    {
        id: "pro-deesser",
        blurb: "Split-band dynamic sibilance reduction focused on the harsh 5–9 kHz band.",
        category: "professional",
        accent: "#8A6BA0",
        width: 0.56,
        icon: "hush",
        index: 31,
        intensity: 1,
        chain: [
            deEsser(6500, 0.55, -28),
            limiter(-1),
        ],
    },
    {
        id: "pro-reverb",
        blurb: "Upfront broadcast compression, architectural chamber slap and speech-ducked hall reverb.",
        category: "professional",
        accent: "#6E7FBF",
        width: 0.74,
        icon: "cathedral",
        index: 32,
        intensity: 1,
        chain: [
            highpass(95),
            mod("peakingEq", "orator", "oratorPresence", [
                param("frequency", "frequency", 1500, 6000, 10, 2900, "Hz"),
                param("gain", "gain", -6, 10, 0.1, 3.0, "dB"),
                param("q", "q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 3.5, attack: 5, release: 95, makeup: 3.5 }),
            deEsser(6400, 0.45, -27),
            mod("delay", "slap", "chamberSlap", [
                param("time", "time", 30, 250, 1, 92, "ms"),
                param("feedback", "feedback", 0, 0.75, 0.01, 0.22),
                param("tone", "tone", 0, 1, 0.01, 0.42),
                param("mix", "mix", 0, 1, 0.01, 0.24),
            ]),
            mod("reverb", "verb", "spokesmanHall", [
                param("size", "size", 0, 1, 0.01, 0.84),
                param("decay", "decay", 0.1, 10, 0.05, 3.4, "s"),
                param("predelay", "preDelay", 0, 200, 1, 58, "ms"),
                param("damping", "damping", 0, 1, 0.01, 0.58),
                param("er", "reflections", 0, 1, 0.01, 0.65),
                param("duck", "speechDuck", 0, 1, 0.01, 0.55),
                param("shimmer", "shimmer", 0, 1, 0.01, 0.0),
                param("mix", "mix", 0, 1, 0.01, 0.44),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-chorus-flanger",
        blurb: "3-voice Dimension chorus paired with a soft-saturated feedback flanger.",
        category: "professional",
        accent: "#4F9EA8",
        width: 0.67,
        icon: "ripple",
        index: 33,
        intensity: 1,
        chain: [
            mod("chorus", "chorus", "chorus", [
                param("rate", "rate", 0.05, 6, 0.01, 0.7, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.4),
                param("mix", "mix", 0, 1, 0.01, 0.4),
            ]),
            mod("flanger", "flanger", "flanger", [
                param("rate", "rate", 0.05, 4, 0.01, 0.3, "Hz"),
                param("depth", "depth", 0, 1, 0.01, 0.5),
                param("feedback", "feedback", 0, 0.9, 0.01, 0.5),
                param("mix", "mix", 0, 1, 0.01, 0.25),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-saturation",
        blurb: "ADAA soft-clip tube/tape waveshaper with tilt tone control and dry/wet blend.",
        category: "professional",
        accent: "#B07A45",
        width: 0.6,
        icon: "spark",
        index: 34,
        intensity: 1,
        chain: [
            mod("saturation", "sat", "saturation", [
                param("drive", "drive", 0, 1, 0.01, 0.4),
                param("tone", "tone", 0, 1, 0.01, 0.5),
                param("mix", "mix", 0, 1, 0.01, 0.8),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-agc",
        blurb: "Slow automatic gain control that keeps loudness consistent without pumping.",
        category: "professional",
        accent: "#5E8A6B",
        width: 0.57,
        icon: "sliders",
        index: 35,
        intensity: 1,
        chain: [
            mod("agc", "agc", "autoGain", [
                param("target", "target", -30, -6, 0.1, -16, "dB"),
                param("speed", "speed", 0, 1, 0.01, 0.4),
                param("maxGain", "maxGain", 0, 30, 0.5, 18, "dB"),
            ]),
            limiter(-1),
        ],
    },
]);

/* ------------------------------------------------------------------ exports */

/**
 * The full catalog, ordered so the strip indices read top-to-bottom: basic,
 * then creative, then the professional preset chains. The AI voice is not an
 * effect: it runs in front of whichever one is selected.
 */
export const allEffects: EffectDefinition[] = [...basic, ...creative, ...professional];

/** Fast id lookup. */
const byId = new Map(allEffects.map((e) => [e.id, e]));

/** Retrieve a single effect by id, or `undefined`. */
export function getEffect(id: string): EffectDefinition | undefined {
    return byId.get(id);
}

/** Effects grouped by category, preserving catalog order. */
export const effectsByCategory: Record<EffectCategory, EffectDefinition[]> = {
    basic,
    creative,
    professional,
    ai: [],
    custom: [],
};

/**
 * A small, clearly-documented example used by tests and the Voice Lab's
 * "start from scratch" action — a single clean echo tap.
 */
export const EFFECT_ECHO: EffectDefinition = {
    id: "example-echo",
    name: "Example Echo",
    description: "A single clean echo tap.",
    blurb: "Reference one-module chain demonstrating the declarative preset shape.",
    category: "custom",
    accent: "#49A8A0",
    width: 0.7,
    icon: "ripple",
    index: 0,
    intensity: 1,
    chain: [
        mod("delay", "echo", "echo", [
            param("time", "time", 40, 800, 1, 260, "ms"),
            param("feedback", "feedback", 0, 0.85, 0.01, 0.4),
            param("mix", "mix", 0, 1, 0.01, 0.45),
        ]),
    ],
};
