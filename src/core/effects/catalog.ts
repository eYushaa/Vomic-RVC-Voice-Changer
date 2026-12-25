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
    return mod("compressor", "comp", "Compressor", [
        param("threshold", "Threshold", -60, 0, 0.5, overrides.threshold ?? -20, "dB"),
        param("ratio", "Ratio", 1, 20, 0.1, overrides.ratio ?? 3, "x"),
        param("attack", "Attack", 0.1, 200, 0.1, overrides.attack ?? 8, "ms"),
        param("release", "Release", 10, 1000, 1, overrides.release ?? 120, "ms"),
        param("makeup", "Makeup", 0, 24, 0.5, overrides.makeup ?? 3, "dB"),
    ]);
}

/** Brick-wall safety limiter always placed last in a chain. */
function limiter(ceiling = -1): ChainModule {
    return mod("limiter", "limiter", "Limiter", [
        param("ceiling", "Ceiling", -12, 0, 0.1, ceiling, "dB"),
        param("release", "Release", 5, 200, 1, 40, "ms"),
    ]);
}

function highpass(freq: number): ChainModule {
    return mod("highpass", "hp", "High-pass", [
        param("frequency", "Frequency", 20, 400, 1, freq, "Hz"),
        param("q", "Q", 0.1, 8, 0.05, 0.707),
    ]);
}

function lowpass(freq: number): ChainModule {
    return mod("lowpass", "lp", "Low-pass", [
        param("frequency", "Frequency", 200, 20000, 10, freq, "Hz"),
        param("q", "Q", 0.1, 8, 0.05, 0.707),
    ]);
}

function noiseGate(threshold = -55, attack = 2, release = 180, hold = 45): ChainModule {
    return mod("noiseGate", "gate", "Noise Gate", [
        param("threshold", "Threshold", -80, -20, 1, threshold, "dB"),
        param("attack", "Attack", 0.1, 20, 0.1, attack, "ms"),
        param("release", "Release", 20, 500, 1, release, "ms"),
        param("hold", "Hold", 0, 250, 5, hold, "ms"),
    ]);
}

function deEsser(frequency = 6500, amount = 0.45, threshold = -28): ChainModule {
    return mod("deEsser", "deess", "De-esser", [
        param("frequency", "Frequency", 4000, 10000, 100, frequency, "Hz"),
        param("amount", "Amount", 0, 1, 0.01, amount),
        param("threshold", "Threshold", -50, -10, 1, threshold, "dB"),
    ]);
}

/* -------------------------------------------------------------- BASIC BANK */

const basic: EffectDefinition[] = [
    {
        id: "natural",
        name: "Natural Voice",
        description: "Your voice, faithfully preserved.",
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
            mod("denoise", "denoise", "Noise Filter", [
                param("amount", "Amount", 0, 1, 0.01, 0.25),
            ]),
            highpass(80),
            mod("peakingEq", "demud", "De-mud", [
                param("frequency", "Frequency", 150, 500, 5, 260, "Hz"),
                param("gain", "Gain", -8, 4, 0.1, -1.5, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 1.0),
            ]),
            mod("peakingEq", "presence", "Presence", [
                param("frequency", "Frequency", 1000, 8000, 10, 3400, "Hz"),
                param("gain", "Gain", -12, 12, 0.1, 1.8, "dB"),
                param("q", "Q", 0.2, 6, 0.05, 0.9),
            ]),
            mod("highShelf", "air", "Air", [
                param("frequency", "Frequency", 5000, 14000, 100, 10000, "Hz"),
                param("gain", "Gain", -6, 8, 0.1, 1.2, "dB"),
            ]),
            compressor({ threshold: -19, ratio: 2.2, attack: 10, release: 110, makeup: 2 }),
            deEsser(6800, 0.3, -28),
            limiter(-1),
        ],
    },
    {
        id: "deep",
        name: "Deep Voice",
        description: "Weight and authority in the low end.",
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
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", -12, 12, 0.1, -3.5, "st", { compact: true }),
                param("formant", "Formant", 0.6, 1.4, 0.01, 0.9, "x", { compact: true }),
                param("detune", "Detune", -30, 30, 1, 0, "ct", { compact: true }),
                param("sub", "Sub", 0, 1, 0.01, 0.12, undefined, { compact: true }),
            ]),
            mod("lowShelf", "chest", "Chest", [
                param("frequency", "Frequency", 60, 400, 1, 165, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 3.0, "dB"),
            ]),
            mod("peakingEq", "mud", "De-mud", [
                param("frequency", "Frequency", 180, 600, 1, 310, "Hz"),
                param("gain", "Gain", -12, 6, 0.1, -3, "dB"),
                param("q", "Q", 0.2, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "presence", "Articulation", [
                param("frequency", "Frequency", 1800, 6500, 10, 3400, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 2.5, "dB"),
                param("q", "Q", 0.3, 5, 0.05, 0.9),
            ]),
            compressor({ threshold: -22, ratio: 3, makeup: 3 }),
            limiter(-1),
        ],
    },
    {
        id: "highpitch",
        name: "High Pitch",
        description: "Brighter, lighter, more youthful.",
        blurb: "Formant-tuned, pitch-synchronous lift paired with an air shelf and split-band de-esser.",
        category: "basic",
        accent: "#E8A0C4",
        width: 0.71,
        icon: "balloon",
        index: 3,
        intensity: 1,
        chain: [
            highpass(95),
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", -12, 12, 0.1, 3.5, "st", { compact: true }),
                param("formant", "Formant", 0.6, 1.5, 0.01, 1.08, "x", { compact: true }),
                param("detune", "Detune", -30, 30, 1, 0, "ct", { compact: true }),
            ]),
            mod("highShelf", "air", "Air", [
                param("frequency", "Frequency", 4000, 14000, 100, 7500, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 3.5, "dB"),
            ]),
            deEsser(6800, 0.45, -26),
            compressor({ threshold: -20, ratio: 2.5, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "helium",
        name: "Helium",
        description: "Balloon-pitched and squeaky.",
        blurb: "Upward pitch + high formant shift that shrinks the vocal tract cleanly.",
        category: "basic",
        accent: "#F3BD45",
        width: 0.81,
        icon: "balloon",
        index: 4,
        intensity: 1,
        chain: [
            highpass(135),
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", 0, 24, 0.1, 7.5, "st", { compact: true }),
                param("formant", "Formant", 0.8, 1.8, 0.01, 1.34, "x", { compact: true }),
                param("detune", "Detune", -30, 30, 1, 0, "ct", { compact: true }),
            ]),
            mod("peakingEq", "spark", "Spark", [
                param("frequency", "Frequency", 2200, 7000, 10, 3800, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 1.5, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 3, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "bassboost",
        name: "Bass Boost",
        description: "Rumble and low-end power.",
        blurb: "Pitch-tracked sub-octave synth, resonant low shelf and ADAA tube harmonics.",
        category: "basic",
        accent: "#3E7CB1",
        width: 0.59,
        icon: "depth",
        index: 5,
        intensity: 1,
        chain: [
            highpass(40),
            mod("subSynth", "subsynth", "Sub Synth", [
                param("sub", "Sub", 0, 1, 0.01, 0.36),
                param("growl", "Growl", 0, 1, 0.01, 0.0),
                param("bite", "Bite", 0, 1, 0.01, 0.1),
                param("mix", "Mix", 0, 1, 0.01, 0.7),
            ]),
            mod("lowShelf", "sub", "Sub Shelf", [
                param("frequency", "Frequency", 40, 200, 1, 95, "Hz"),
                param("gain", "Gain", -6, 18, 0.1, 8, "dB"),
            ]),
            mod("saturation", "harmonics", "Tube Harmonics", [
                param("drive", "Drive", 0, 1, 0.01, 0.32),
                param("tone", "Tone", 0, 1, 0.01, 0.38),
                param("mix", "Mix", 0, 1, 0.01, 0.45),
            ]),
            compressor({ threshold: -18, ratio: 3, makeup: 2 }),
            limiter(-1.5),
        ],
    },
    {
        id: "warm",
        name: "Warm Voice",
        description: "Soft, analogue, close-mic intimacy.",
        blurb: "Broadcast close-mic warmth: hysteresis gate, chest lift, ADAA tape polish & silky top.",
        category: "basic",
        accent: "#C98A5E",
        width: 0.68,
        icon: "spark",
        index: 6,
        intensity: 1,
        chain: [
            noiseGate(-56, 2, 170, 50),
            mod("denoise", "denoise", "Noise Filter", [
                param("amount", "Amount", 0, 1, 0.01, 0.25),
            ]),
            highpass(70),
            mod("lowShelf", "body", "Chest Warmth", [
                param("frequency", "Frequency", 80, 320, 5, 145, "Hz"),
                param("gain", "Gain", -6, 8, 0.1, 4.5, "dB"),
            ]),
            mod("peakingEq", "demud", "Boxiness Trim", [
                param("frequency", "Frequency", 180, 600, 5, 320, "Hz"),
                param("gain", "Gain", -8, 4, 0.1, -3.0, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("saturation", "tape", "Tape", [
                param("drive", "Drive", 0, 1, 0.01, 0.42),
                param("tone", "Tone", 0, 1, 0.01, 0.35),
                param("mix", "Mix", 0, 1, 0.01, 0.8),
            ]),
            mod("highShelf", "silk", "Silk", [
                param("frequency", "Frequency", 6000, 14000, 100, 9000, "Hz"),
                param("gain", "Gain", -8, 4, 0.1, -3.5, "dB"),
            ]),
            compressor({ threshold: -20, ratio: 2.5, attack: 12, release: 140, makeup: 2.5 }),
            deEsser(6500, 0.35, -28),
            limiter(-1),
        ],
    },
    {
        id: "crystal",
        name: "Crystal Clear",
        description: "Studio-polished intelligibility.",
        blurb: "AI noise filter, de-mud trim, vocal clarity & air lift with program compression.",
        category: "basic",
        accent: "#48B8C4",
        width: 0.73,
        icon: "spark",
        index: 7,
        intensity: 1,
        chain: [
            noiseGate(-54, 2, 160, 45),
            mod("denoise", "denoise", "Noise Filter", [
                param("amount", "Amount", 0, 1, 0.01, 0.55),
            ]),
            highpass(85),
            mod("peakingEq", "demud", "De-mud", [
                param("frequency", "Frequency", 160, 500, 5, 280, "Hz"),
                param("gain", "Gain", -8, 4, 0.1, -2.5, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "clarity", "Clarity", [
                param("frequency", "Frequency", 2000, 8000, 10, 3800, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 3.2, "dB"),
                param("q", "Q", 0.2, 6, 0.05, 0.85),
            ]),
            mod("highShelf", "air", "Air", [
                param("frequency", "Frequency", 5000, 14000, 100, 10500, "Hz"),
                param("gain", "Gain", -4, 8, 0.1, 2.8, "dB"),
            ]),
            deEsser(6500, 0.5, -27),
            compressor({ threshold: -18, ratio: 2.8, attack: 6, release: 105, makeup: 2.5 }),
            limiter(-1),
        ],
    },
    {
        id: "whisper",
        name: "Whisper",
        description: "Hushed, breathy, ASMR-quiet.",
        blurb: "Resynthesised breath with no trace of pitch, close-ear spatial widener and intimate room.",
        category: "basic",
        accent: "#A3A8C8",
        width: 0.84,
        icon: "hush",
        index: 8,
        intensity: 1,
        chain: [
            highpass(190),
            mod("vocoder", "whisper", "Whisper Vocoder", [
                param("noise", "Breath", 0.5, 1, 0.01, 1.0),
                param("formant", "Formant", 0.7, 1.4, 0.01, 1.03, "x"),
                param("release", "Release", 8, 80, 1, 20, "ms"),
                param("mix", "Mix", 0, 1, 0.01, 1.0),
            ]),
            mod("highShelf", "air", "Breath Air", [
                param("frequency", "Frequency", 3500, 11000, 100, 5800, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 0.0, "dB"),
            ]),
            deEsser(6500, 0.45, -26),
            mod("spatial", "close", "Close-Ear", [
                param("width", "Width", 0, 2, 0.01, 1.15, "x"),
            ]),
            mod("reverb", "intimate", "Room", [
                param("size", "Size", 0, 1, 0.01, 0.22),
                param("decay", "Decay", 0.1, 3, 0.05, 0.55, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.7),
                param("mix", "Mix", 0, 1, 0.01, 0.16),
            ]),
            compressor({ threshold: -28, ratio: 3.5, makeup: 1 }),
            limiter(-1),
        ],
    },
    {
        id: "studio",
        name: "Studio Voice",
        description: "Broadcast-clean professional presence.",
        blurb: "Reference broadcast strip: hysteresis gate, noise filter, proximity warmth, subtle tube polish & optical comp.",
        category: "basic",
        accent: "#4F6E8C",
        width: 0.66,
        icon: "sliders",
        index: 9,
        intensity: 1,
        chain: [
            noiseGate(-54, 2.5, 180, 55),
            mod("denoise", "denoise", "Noise Filter", [
                param("amount", "Amount", 0, 1, 0.01, 0.45),
            ]),
            highpass(85),
            mod("lowShelf", "proximity", "Proximity", [
                param("frequency", "Frequency", 70, 260, 5, 130, "Hz"),
                param("gain", "Gain", -6, 8, 0.1, 3.5, "dB"),
            ]),
            mod("peakingEq", "body", "Boxiness Trim", [
                param("frequency", "Frequency", 150, 500, 5, 290, "Hz"),
                param("gain", "Gain", -8, 6, 0.1, -2.8, "dB"),
                param("q", "Q", 0.2, 4, 0.05, 1.1),
            ]),
            mod("peakingEq", "presence", "Presence", [
                param("frequency", "Frequency", 2000, 9000, 10, 3500, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 4.0, "dB"),
                param("q", "Q", 0.2, 6, 0.05, 0.9),
            ]),
            mod("highShelf", "air", "Air", [
                param("frequency", "Frequency", 5000, 14000, 100, 10000, "Hz"),
                param("gain", "Gain", -4, 8, 0.1, 3.5, "dB"),
            ]),
            mod("saturation", "polish", "Tube Polish", [
                param("drive", "Drive", 0, 1, 0.01, 0.22),
                param("tone", "Tone", 0, 1, 0.01, 0.55),
                param("mix", "Mix", 0, 1, 0.01, 0.5),
            ]),
            compressor({ threshold: -25, ratio: 4, attack: 5, release: 110, makeup: 5 }),
            deEsser(6600, 0.48, -27),
            limiter(-1),
        ],
    },
    {
        id: "telephone",
        name: "Telephone",
        description: "Narrow-band call-line tone.",
        blurb: "4th-order 300–3400 Hz passband with dual handset peaks and carbon-button grit.",
        category: "basic",
        accent: "#7C8A3E",
        width: 0.57,
        icon: "broadcast",
        index: 10,
        intensity: 1,
        chain: [
            mod("telephone", "phone", "Telephone", [
                param("lowCut", "Low Cut", 200, 600, 10, 300, "Hz"),
                param("highCut", "High Cut", 2400, 4000, 10, 3400, "Hz"),
                param("drive", "Drive", 0, 1, 0.01, 0.45),
            ]),
            compressor({ threshold: -22, ratio: 4, attack: 3, release: 90, makeup: 3 }),
            limiter(-2),
        ],
    },
    {
        id: "radio",
        name: "Radio",
        description: "Small-speaker broadcast with a hint of static.",
        blurb: "Narrow speaker band, valve drive, light static and tight broadcast compression.",
        category: "basic",
        accent: "#ED784A",
        width: 0.58,
        icon: "radio",
        index: 11,
        intensity: 1,
        chain: [
            mod("radio", "tx", "Broadcast Band", [
                param("lowCut", "Low Cut", 80, 500, 10, 260, "Hz"),
                param("highCut", "High Cut", 3500, 12000, 100, 4300, "Hz"),
                param("drive", "Drive", 0, 1, 0.01, 0.5),
                param("static", "Static", 0, 1, 0.01, 0.05),
                param("squelch", "Squelch", 0, 1, 0.01, 0.0),
                param("mix", "Mix", 0, 1, 0.01, 1.0),
            ]),
            mod("lowShelf", "punch", "Broadcast Low", [
                param("frequency", "Frequency", 80, 240, 5, 140, "Hz"),
                param("gain", "Gain", -4, 8, 0.1, 3, "dB"),
            ]),
            mod("peakingEq", "sparkle", "Sparkle", [
                param("frequency", "Frequency", 3000, 9000, 10, 3000, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 3.0, "dB"),
                param("q", "Q", 0.2, 4, 0.05, 0.7),
            ]),
            compressor({ threshold: -28, ratio: 6, attack: 2, release: 90, makeup: 6 }),
            limiter(-0.5),
        ],
    },
    {
        id: "megaphone",
        name: "Megaphone",
        description: "Alley-way hailing, all edges.",
        blurb: "Dual-cone horn resonance, throat comb reflection and ADAA bullhorn overdrive.",
        category: "basic",
        accent: "#C94F3D",
        width: 0.62,
        icon: "broadcast",
        index: 12,
        intensity: 1,
        chain: [
            mod("megaphone", "mega", "Megaphone", [
                param("frequency", "Frequency", 600, 2600, 10, 1600, "Hz"),
                param("resonance", "Resonance", 0, 1, 0.01, 0.45),
                param("drive", "Drive", 0, 1, 0.01, 0.45),
            ]),
            mod("delay", "slap", "Horn Slap", [
                param("time", "Time", 15, 160, 1, 55, "ms"),
                param("feedback", "Feedback", 0, 0.6, 0.01, 0.2),
                param("tone", "Tone", 0, 1, 0.01, 0.45),
                param("mix", "Mix", 0, 1, 0.01, 0.18),
            ]),
            limiter(-1),
        ],
    },
];

/* ----------------------------------------------------------- CREATIVE BANK */

const creative: EffectDefinition[] = [
    {
        id: "robot",
        name: "Robot",
        description: "Metallic, vocoded, monotone.",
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
            mod("vocoder", "vocoder", "28-Band Vocoder", [
                param("carrier", "Carrier", 55, 280, 1, 105, "Hz"),
                param("chord", "Chord", 0, 1, 0.01, 0.25),
                param("noise", "Breath", 0, 1, 0.01, 0.08),
                param("track", "Track", 0, 1, 0.01, 0.0),
                param("formant", "Formant", 0.6, 1.5, 0.01, 0.96, "x"),
                param("mix", "Mix", 0, 1, 0.01, 1.0),
            ]),
            mod("flanger", "comb", "Metallic Comb", [
                param("rate", "Rate", 0.05, 4, 0.01, 0.25, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.35),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.35),
                param("mix", "Mix", 0, 1, 0.01, 0.12),
            ]),
            mod("peakingEq", "edge", "Edge", [
                param("frequency", "Frequency", 1200, 6000, 10, 2600, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 2.0, "dB"),
                param("q", "Q", 0.5, 6, 0.05, 1.3),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "alien",
        name: "Alien",
        description: "Otherworldly, warbling, non-humanoid.",
        blurb: "Pitch + formant warp, sweeping phaser, flanger and cosmic shimmer tail.",
        category: "creative",
        accent: "#6FD08C",
        width: 0.6,
        icon: "alien",
        index: 14,
        intensity: 1,
        chain: [
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", -12, 12, 0.1, 2.5, "st", { compact: true }),
                param("formant", "Formant", 0.6, 1.6, 0.01, 1.32, "x", { compact: true }),
                param("detune", "Detune", -30, 30, 1, 10, "ct", { compact: true }),
            ]),
            mod("phaser", "warp", "Warp", [
                param("rate", "Rate", 0.05, 6, 0.01, 0.6, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.6),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.4),
                param("mix", "Mix", 0, 1, 0.01, 0.4),
            ]),
            mod("flanger", "flutter", "Flutter", [
                param("rate", "Rate", 0.05, 5, 0.01, 0.8, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.35),
                param("feedback", "Feedback", 0, 0.85, 0.01, 0.35),
                param("mix", "Mix", 0, 1, 0.01, 0.25),
            ]),
            mod("reverb", "shimmer", "Cosmic Shimmer", [
                param("size", "Size", 0, 1, 0.01, 0.65),
                param("decay", "Decay", 0.3, 8, 0.05, 1.4, "s"),
                param("shimmer", "Shimmer", 0, 1, 0.01, 0.45),
                param("mix", "Mix", 0, 1, 0.01, 0.22),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "monster",
        name: "Monster",
        description: "Growling, guttural, huge.",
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
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", -18, 0, 0.1, -6.5, "st", { compact: true }),
                param("formant", "Formant", 0.5, 1.1, 0.01, 0.68, "x", { compact: true }),
                param("sub", "Sub Oct", 0, 1, 0.01, 0.45, undefined, { compact: true }),
            ]),
            mod("subSynth", "creature", "Throat Growl", [
                param("sub", "Sub", 0, 1, 0.01, 0.4),
                param("growl", "Growl", 0, 1, 0.01, 0.62),
                param("bite", "Bite", 0, 1, 0.01, 0.58),
                param("mix", "Mix", 0, 1, 0.01, 0.85),
            ]),
            mod("lowShelf", "sub", "Sub", [
                param("frequency", "Frequency", 40, 160, 1, 85, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 3.0, "dB"),
            ]),
            mod("peakingEq", "demud", "De-mud", [
                param("frequency", "Frequency", 160, 500, 5, 280, "Hz"),
                param("gain", "Gain", -10, 4, 0.1, -3.5, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 1.1),
            ]),
            mod("reverb", "cavern", "Cavern", [
                param("size", "Size", 0, 1, 0.01, 0.65),
                param("decay", "Decay", 0.2, 6, 0.05, 1.3, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.72),
                param("mix", "Mix", 0, 1, 0.01, 0.18),
            ]),
            compressor({ threshold: -20, ratio: 3.5, makeup: 3 }),
            limiter(-1),
        ],
    },
    {
        id: "demon",
        name: "Demon",
        description: "Hellish, layered, reverberant dread.",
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
            mod("pitchShift", "pitch", "Pitch & Formant", [
                param("semitones", "Shift", -18, 0, 0.1, -5.0, "st", { compact: true }),
                param("formant", "Formant", 0.55, 1.1, 0.01, 0.74, "x", { compact: true }),
                param("sub", "Sub Oct", 0, 1, 0.01, 0.55, undefined, { compact: true }),
                param("detune", "Detune", -30, 30, 1, -14, "ct", { compact: true }),
            ]),
            mod("subSynth", "creature", "Infernal Snarl", [
                param("sub", "Sub", 0, 1, 0.01, 0.38),
                param("growl", "Growl", 0, 1, 0.01, 0.45),
                param("bite", "Bite", 0, 1, 0.01, 0.48),
                param("mix", "Mix", 0, 1, 0.01, 0.75),
            ]),
            mod("chorus", "detune", "Legion Chorus", [
                param("rate", "Rate", 0.05, 3, 0.01, 0.45, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.65),
                param("mix", "Mix", 0, 1, 0.01, 0.42),
            ]),
            mod("saturation", "grit", "Grit", [
                param("drive", "Drive", 0, 1, 0.01, 0.38),
                param("tone", "Tone", 0, 1, 0.01, 0.36),
                param("mix", "Mix", 0, 1, 0.01, 0.55),
            ]),
            mod("reverb", "abyss", "Abyss", [
                param("size", "Size", 0, 1, 0.01, 0.85),
                param("decay", "Decay", 0.2, 8, 0.05, 3.4, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.62),
                param("predelay", "Pre-delay", 0, 150, 1, 25, "ms"),
                param("mix", "Mix", 0, 1, 0.01, 0.36),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "ghost",
        name: "Ghost",
        description: "Airy, drifting, half-present.",
        blurb: "Cepstral formant lift, whisper mist layer, 3-voice chorus and ethereal shimmer tail.",
        category: "creative",
        accent: "#9FB4C9",
        width: 0.75,
        icon: "ghost",
        index: 17,
        intensity: 1,
        chain: [
            highpass(180),
            mod("formantShift", "formant", "Formant", [
                param("ratio", "Ratio", 1.0, 1.5, 0.01, 1.16, "x"),
            ]),
            mod("vocoder", "mistvoice", "Whisper Mist", [
                param("noise", "Breath", 0.5, 1, 0.01, 0.95),
                param("formant", "Formant", 0.7, 1.4, 0.01, 1.12, "x"),
                param("mix", "Mix", 0, 1, 0.01, 0.45),
            ]),
            mod("chorus", "shimmer", "Ensemble", [
                param("rate", "Rate", 0.05, 3, 0.01, 0.55, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.5),
                param("mix", "Mix", 0, 1, 0.01, 0.25),
            ]),
            mod("phaser", "drift", "Drift", [
                param("rate", "Rate", 0.02, 2, 0.01, 0.28, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.45),
                param("feedback", "Feedback", 0, 0.8, 0.01, 0.35),
                param("mix", "Mix", 0, 1, 0.01, 0.2),
            ]),
            mod("delay", "wisp", "Wisp", [
                param("time", "Time", 40, 400, 1, 320, "ms"),
                param("feedback", "Feedback", 0, 0.8, 0.01, 0.4),
                param("tone", "Tone", 0, 1, 0.01, 0.7),
                param("mix", "Mix", 0, 1, 0.01, 0.1),
            ]),
            mod("reverb", "mist", "Mist Shimmer", [
                param("size", "Size", 0, 1, 0.01, 0.9),
                param("decay", "Decay", 0.2, 8, 0.05, 3.6, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.5),
                param("shimmer", "Shimmer", 0, 1, 0.01, 0.35),
                param("mix", "Mix", 0, 1, 0.01, 0.42),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "underwater",
        name: "Underwater",
        description: "Muffled, submerged, swirling.",
        blurb: "Steep low-pass with swirling resonance, 3-voice chorus and watery echo.",
        category: "creative",
        accent: "#2E8B9E",
        width: 0.69,
        icon: "dive",
        index: 18,
        intensity: 1,
        chain: [
            mod("autowah", "swirl", "Swirl", [
                param("rate", "Rate", 0.05, 4, 0.01, 0.3, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.65),
                param("resonance", "Resonance", 0, 0.95, 0.01, 0.45),
                param("mix", "Mix", 0, 1, 0.01, 0.45),
            ]),
            lowpass(720),
            mod("lowpass", "depth", "Depth", [
                param("frequency", "Frequency", 200, 20000, 10, 1000, "Hz"),
                param("q", "Q", 0.1, 8, 0.05, 0.707),
            ]),
            mod("chorus", "bubbles", "Current", [
                param("rate", "Rate", 0.1, 4, 0.01, 0.4, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.55),
                param("mix", "Mix", 0, 1, 0.01, 0.3),
            ]),
            mod("delay", "ripple", "Ripple", [
                param("time", "Time", 30, 300, 1, 160, "ms"),
                param("feedback", "Feedback", 0, 0.8, 0.01, 0.42),
                param("tone", "Tone", 0, 1, 0.01, 0.25),
                param("mix", "Mix", 0, 1, 0.01, 0.14),
            ]),
            limiter(-2),
        ],
    },
    {
        id: "space",
        name: "Space",
        description: "Vast, weightless, orbiting delay.",
        blurb: "Long delays feeding a Dattorro Figure-of-8 shimmer nebula reverb.",
        category: "creative",
        accent: "#5A6BC4",
        width: 0.77,
        icon: "orbit",
        index: 19,
        intensity: 1,
        chain: [
            mod("delay", "pingpong", "Orbit Delay", [
                param("time", "Time", 80, 900, 1, 410, "ms"),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.52),
                param("tone", "Tone", 0, 1, 0.01, 0.65),
                param("mix", "Mix", 0, 1, 0.01, 0.38),
            ]),
            mod("reverb", "nebula", "Nebula", [
                param("size", "Size", 0, 1, 0.01, 0.92),
                param("decay", "Decay", 0.5, 10, 0.05, 5.4, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.32),
                param("predelay", "Pre-delay", 0, 200, 1, 35, "ms"),
                param("shimmer", "Shimmer", 0, 1, 0.01, 0.6),
                param("mix", "Mix", 0, 1, 0.01, 0.48),
            ]),
            mod("highShelf", "sparkle", "Sparkle", [
                param("frequency", "Frequency", 4000, 14000, 100, 9000, "Hz"),
                param("gain", "Gain", -6, 8, 0.1, 3, "dB"),
            ]),
            limiter(-1.5),
        ],
    },
    {
        id: "cybernetic",
        name: "Cybernetic",
        description: "Machine-enhanced, servo-bright.",
        blurb: "Pitch-tracked chromatic vocoder, ADAA harmonic exciter and servo flanger.",
        category: "creative",
        accent: "#38C6D9",
        width: 0.61,
        icon: "cyber",
        index: 20,
        intensity: 1,
        chain: [
            noiseGate(-54, 1.5, 140, 35),
            mod("vocoder", "cyber", "Quantised Vocoder", [
                param("carrier", "Base Pitch", 55, 280, 1, 130, "Hz"),
                param("track", "Track", 0, 1, 0.01, 1.0),
                param("quantize", "Quantise", 0, 1, 0.01, 1.0),
                param("chord", "Chord", 0, 1, 0.01, 0.25),
                param("noise", "Breath", 0, 1, 0.01, 0.15),
                param("formant", "Formant", 0.6, 1.4, 0.01, 0.94, "x"),
                param("mix", "Mix", 0, 1, 0.01, 0.4),
            ]),
            mod("saturation", "exciter", "Exciter", [
                param("drive", "Drive", 0, 1, 0.01, 0.3),
                param("tone", "Tone", 0, 1, 0.01, 0.7),
                param("mix", "Mix", 0, 1, 0.01, 0.5),
            ]),
            mod("flanger", "servo", "Servo Comb", [
                param("rate", "Rate", 0.05, 5, 0.01, 0.4, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.45),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.5),
                param("mix", "Mix", 0, 1, 0.01, 0.3),
            ]),
            mod("peakingEq", "metal", "Metal", [
                param("frequency", "Frequency", 2000, 9000, 10, 4200, "Hz"),
                param("gain", "Gain", -6, 12, 0.1, 3.0, "dB"),
                param("q", "Q", 1, 12, 0.1, 1.5),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "glitch",
        name: "Glitch",
        description: "Stuttered, bit-broken, unstable.",
        blurb: "Low-bit quantisation with a broken delay that misfires the tail.",
        category: "creative",
        accent: "#B14FD8",
        width: 0.64,
        icon: "chip",
        index: 21,
        intensity: 1,
        chain: [
            mod("bitcrush", "crush", "Crush", [
                param("bits", "Bits", 3, 12, 1, 6),
                param("rate", "Rate", 0.1, 1, 0.01, 0.35, "x"),
            ]),
            mod("delay", "stutter", "Stutter", [
                param("time", "Time", 10, 120, 1, 45, "ms"),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.62),
                param("tone", "Tone", 0, 1, 0.01, 0.85),
                param("mix", "Mix", 0, 1, 0.01, 0.45),
            ]),
            limiter(-1.5),
        ],
    },
    {
        id: "echo",
        name: "Echo",
        description: "Clean, musical, tempo-locked repeats.",
        blurb: "A bright, interpolated delay with clean low-cut feedback that trails a phrase.",
        category: "creative",
        accent: "#49A8A0",
        width: 0.74,
        icon: "ripple",
        index: 22,
        featured: true,
        intensity: 1,
        chain: [
            mod("delay", "echo", "Echo", [
                param("time", "Time", 40, 800, 1, 260, "ms"),
                param("feedback", "Feedback", 0, 0.85, 0.01, 0.42),
                param("tone", "Tone", 0, 1, 0.01, 0.6),
                param("mix", "Mix", 0, 1, 0.01, 0.4),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "cathedral",
        name: "Cathedral",
        description: "Enormous stone-hall orator reverb.",
        blurb: "Deep speech-ducked Dattorro stone hall with commanding early reflections and high roll-off.",
        category: "creative",
        accent: "#8A7FB8",
        width: 0.66,
        icon: "cathedral",
        index: 23,
        intensity: 1,
        chain: [
            highpass(90),
            mod("reverb", "hall", "Hall", [
                param("size", "Size", 0, 1, 0.01, 0.88),
                param("decay", "Decay", 0.5, 12, 0.05, 5.8, "s"),
                param("predelay", "Pre-delay", 0, 200, 1, 48, "ms"),
                param("damping", "Damping", 0, 1, 0.01, 0.52),
                param("er", "Reflections", 0, 1, 0.01, 0.55),
                param("duck", "Speech Duck", 0, 1, 0.01, 0.35),
                param("shimmer", "Air Bloom", 0, 1, 0.01, 0.05),
                param("mix", "Mix", 0, 1, 0.01, 0.46),
            ]),
            lowpass(7500),
            limiter(-2),
        ],
    },
    {
        id: "vintagetape",
        name: "Vintage Tape",
        description: "Wow, flutter and warm hiss.",
        blurb: "3-voice flutter, ADAA tape saturation and a rolled-off top like a well-used reel.",
        category: "creative",
        accent: "#B78A5B",
        width: 0.6,
        icon: "tape",
        index: 24,
        intensity: 1,
        chain: [
            highpass(95),
            mod("chorus", "flutter", "Flutter", [
                param("rate", "Rate", 0.05, 2, 0.01, 0.35, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.28),
                param("mix", "Mix", 0, 1, 0.01, 0.35),
            ]),
            mod("saturation", "tape", "Tape", [
                param("drive", "Drive", 0, 1, 0.01, 0.38),
                param("tone", "Tone", 0, 1, 0.01, 0.25),
                param("mix", "Mix", 0, 1, 0.01, 0.85),
            ]),
            lowpass(8500),
            limiter(-1),
        ],
    },
    {
        id: "cinematic",
        name: "Cinematic",
        description: "Trailer-scale depth and presence.",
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
            mod("lowShelf", "sub", "Sub", [
                param("frequency", "Frequency", 40, 160, 1, 95, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 4, "dB"),
            ]),
            mod("peakingEq", "demud", "Focus", [
                param("frequency", "Frequency", 180, 500, 5, 280, "Hz"),
                param("gain", "Gain", -8, 4, 0.1, -2.5, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 1.0),
            ]),
            mod("highShelf", "air", "Air", [
                param("frequency", "Frequency", 4000, 14000, 100, 7500, "Hz"),
                param("gain", "Gain", -4, 8, 0.1, 2.5, "dB"),
            ]),
            compressor({ threshold: -20, ratio: 3.2, attack: 6, release: 130, makeup: 3 }),
            mod("spatial", "width", "Width", [
                param("width", "Width", 0, 2, 0.01, 1.35, "x"),
            ]),
            mod("reverb", "plate", "Plate", [
                param("size", "Size", 0, 1, 0.01, 0.72),
                param("decay", "Decay", 0.3, 10, 0.05, 3.2, "s"),
                param("damping", "Damping", 0, 1, 0.01, 0.45),
                param("predelay", "Pre-delay", 0, 150, 1, 22, "ms"),
                param("mix", "Mix", 0, 1, 0.01, 0.35),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "eightbit",
        name: "8-Bit",
        description: "Chiptune console crunch.",
        blurb: "Aggressive sample-rate and bit reduction for authentic retro-game voice.",
        category: "creative",
        accent: "#4FA84F",
        width: 0.58,
        icon: "chip",
        index: 26,
        intensity: 1,
        chain: [
            mod("bitcrush", "crush", "Crush", [
                param("bits", "Bits", 2, 8, 1, 4),
                param("rate", "Rate", 0.05, 0.5, 0.01, 0.2, "x"),
            ]),
            highpass(300),
            limiter(-2),
        ],
    },
    {
        id: "walkietalkie",
        name: "Walkie-Talkie",
        description: "Squelchy handheld radio.",
        blurb: "Tactical VHF band-limit, RF static, FET compander clip and authentic squelch tail.",
        category: "creative",
        accent: "#8C8C4A",
        width: 0.55,
        icon: "radio",
        index: 27,
        intensity: 1,
        chain: [
            mod("radio", "vhf", "VHF Transceiver", [
                param("lowCut", "Low Cut", 200, 800, 10, 420, "Hz"),
                param("highCut", "High Cut", 1800, 4200, 10, 2900, "Hz"),
                param("drive", "Drive", 0, 1, 0.01, 0.5),
                param("static", "Static", 0, 1, 0.01, 0.06),
                param("squelch", "Squelch", 0, 1, 0.01, 0.55),
            ]),
            limiter(-1),
        ],
    },
];

/* ----------------------------------------------------- PROFESSIONAL PRESETS */

const professional: EffectDefinition[] = [
    {
        id: "pro-noise-suppression",
        name: "Noise Suppression",
        description: "Broadband noise removal chain.",
        blurb: "Voice-band hysteresis gate into AI noise filter, de-esser & clarity lift.",
        category: "professional",
        accent: "#5B7C99",
        width: 0.72,
        icon: "sliders",
        index: 28,
        intensity: 1,
        chain: [
            noiseGate(-50, 2, 200, 55),
            mod("denoise", "denoise", "Noise Filter", [
                param("amount", "Amount", 0, 1, 0.01, 0.78),
            ]),
            highpass(90),
            deEsser(6500, 0.4, -28),
            mod("peakingEq", "clarity", "Clarity", [
                param("frequency", "Frequency", 1800, 6500, 10, 3500, "Hz"),
                param("gain", "Gain", -6, 8, 0.1, 2.0, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 2.2, attack: 8, release: 120, makeup: 2 }),
            limiter(-1),
        ],
    },
    {
        id: "pro-parametric-eq",
        name: "Parametric EQ",
        description: "Multi-band sculpting EQ.",
        blurb: "A four-band parametric with low/high shelves and two peaking bands.",
        category: "professional",
        accent: "#3E7FA0",
        width: 0.79,
        icon: "sliders",
        index: 29,
        intensity: 1,
        chain: [
            mod("lowShelf", "low", "Low Shelf", [
                param("frequency", "Frequency", 40, 300, 1, 120, "Hz"),
                param("gain", "Gain", -12, 12, 0.1, 0, "dB"),
            ]),
            mod("peakingEq", "loMid", "Low-Mid", [
                param("frequency", "Frequency", 200, 1200, 10, 400, "Hz"),
                param("gain", "Gain", -12, 12, 0.1, 0, "dB"),
                param("q", "Q", 0.3, 6, 0.05, 1.0),
            ]),
            mod("peakingEq", "hiMid", "High-Mid", [
                param("frequency", "Frequency", 1200, 6000, 10, 2800, "Hz"),
                param("gain", "Gain", -12, 12, 0.1, 0, "dB"),
                param("q", "Q", 0.3, 6, 0.05, 1.0),
            ]),
            mod("highShelf", "high", "High Shelf", [
                param("frequency", "Frequency", 4000, 14000, 100, 8000, "Hz"),
                param("gain", "Gain", -12, 12, 0.1, 0, "dB"),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-compressor",
        name: "Compressor",
        description: "Dynamic-range control.",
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
        name: "De-esser",
        description: "Tame harsh sibilance.",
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
        name: "Reverb",
        description: "Commanding spokesman hall & broadcast reverb.",
        blurb: "Upfront broadcast compression, architectural chamber slap and speech-ducked hall reverb.",
        category: "professional",
        accent: "#6E7FBF",
        width: 0.74,
        icon: "cathedral",
        index: 32,
        intensity: 1,
        chain: [
            highpass(95),
            mod("peakingEq", "orator", "Orator Presence", [
                param("frequency", "Frequency", 1500, 6000, 10, 2900, "Hz"),
                param("gain", "Gain", -6, 10, 0.1, 3.0, "dB"),
                param("q", "Q", 0.3, 4, 0.05, 0.9),
            ]),
            compressor({ threshold: -20, ratio: 3.5, attack: 5, release: 95, makeup: 3.5 }),
            deEsser(6400, 0.45, -27),
            mod("delay", "slap", "Chamber Slap", [
                param("time", "Time", 30, 250, 1, 92, "ms"),
                param("feedback", "Feedback", 0, 0.75, 0.01, 0.22),
                param("tone", "Tone", 0, 1, 0.01, 0.42),
                param("mix", "Mix", 0, 1, 0.01, 0.24),
            ]),
            mod("reverb", "verb", "Spokesman Hall", [
                param("size", "Size", 0, 1, 0.01, 0.84),
                param("decay", "Decay", 0.1, 10, 0.05, 3.4, "s"),
                param("predelay", "Pre-delay", 0, 200, 1, 58, "ms"),
                param("damping", "Damping", 0, 1, 0.01, 0.58),
                param("er", "Reflections", 0, 1, 0.01, 0.65),
                param("duck", "Speech Duck", 0, 1, 0.01, 0.55),
                param("shimmer", "Shimmer", 0, 1, 0.01, 0.0),
                param("mix", "Mix", 0, 1, 0.01, 0.44),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-chorus-flanger",
        name: "Chorus / Flanger",
        description: "Modulated thickening.",
        blurb: "3-voice Dimension chorus paired with a soft-saturated feedback flanger.",
        category: "professional",
        accent: "#4F9EA8",
        width: 0.67,
        icon: "ripple",
        index: 33,
        intensity: 1,
        chain: [
            mod("chorus", "chorus", "Chorus", [
                param("rate", "Rate", 0.05, 6, 0.01, 0.7, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.4),
                param("mix", "Mix", 0, 1, 0.01, 0.4),
            ]),
            mod("flanger", "flanger", "Flanger", [
                param("rate", "Rate", 0.05, 4, 0.01, 0.3, "Hz"),
                param("depth", "Depth", 0, 1, 0.01, 0.5),
                param("feedback", "Feedback", 0, 0.9, 0.01, 0.5),
                param("mix", "Mix", 0, 1, 0.01, 0.25),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-saturation",
        name: "Saturation",
        description: "Harmonic colouration.",
        blurb: "ADAA soft-clip tube/tape waveshaper with tilt tone control and dry/wet blend.",
        category: "professional",
        accent: "#B07A45",
        width: 0.6,
        icon: "spark",
        index: 34,
        intensity: 1,
        chain: [
            mod("saturation", "sat", "Saturation", [
                param("drive", "Drive", 0, 1, 0.01, 0.4),
                param("tone", "Tone", 0, 1, 0.01, 0.5),
                param("mix", "Mix", 0, 1, 0.01, 0.8),
            ]),
            limiter(-1),
        ],
    },
    {
        id: "pro-agc",
        name: "AGC",
        description: "Automatic gain levelling.",
        blurb: "Slow automatic gain control that keeps loudness consistent without pumping.",
        category: "professional",
        accent: "#5E8A6B",
        width: 0.57,
        icon: "sliders",
        index: 35,
        intensity: 1,
        chain: [
            mod("agc", "agc", "Auto Gain", [
                param("target", "Target", -30, -6, 0.1, -16, "dB"),
                param("speed", "Speed", 0, 1, 0.01, 0.4),
                param("maxGain", "Max Gain", 0, 30, 0.5, 18, "dB"),
            ]),
            limiter(-1),
        ],
    },
];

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
        mod("delay", "echo", "Echo", [
            param("time", "Time", 40, 800, 1, 260, "ms"),
            param("feedback", "Feedback", 0, 0.85, 0.01, 0.4),
            param("mix", "Mix", 0, 1, 0.01, 0.45),
        ]),
    ],
};
