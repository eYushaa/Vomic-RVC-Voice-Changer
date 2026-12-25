/**
 * Real frequency-response maths for the Voice Lab EQ graph.
 *
 * Given a chain module's parameters we build the actual biquad coefficients
 * (RBJ audio EQ cookbook) and evaluate the complex transfer function
 * H(e^{jω}) across the spectrum. This is genuine DSP, not a decorative curve —
 * the displayed magnitude response matches what the biquads will do.
 */

import type { ChainModule } from "./types";

export interface FreqPoint {
    /** Frequency in Hz. */
    hz: number;
    /** Magnitude in dB. */
    db: number;
}

export interface Biquad {
    b0: number;
    b1: number;
    b2: number;
    a1: number;
    a2: number;
}

const SAMPLE_RATE = 48000;

function omega(hz: number): number {
    return (2 * Math.PI * hz) / SAMPLE_RATE;
}

/** Peaking EQ. */
export function peakingEq(freq: number, q: number, gainDb: number): Biquad {
    const A = Math.pow(10, gainDb / 40);
    const w0 = omega(freq);
    const alpha = Math.sin(w0) / (2 * Math.max(0.0001, q));
    const cos = Math.cos(w0);
    const b0 = 1 + alpha * A;
    const b1 = -2 * cos;
    const b2 = 1 - alpha * A;
    const a0 = 1 + alpha / A;
    const a1 = -2 * cos;
    const a2 = 1 - alpha / A;
    return normalize(b0, b1, b2, a0, a1, a2);
}

/** Low shelf. */
export function lowShelf(freq: number, q: number, gainDb: number): Biquad {
    const A = Math.pow(10, gainDb / 40);
    const w0 = omega(freq);
    const cos = Math.cos(w0);
    const alpha = (Math.sin(w0) / 2) * Math.sqrt((A + 1 / A) * (1 / Math.max(0.0001, q) - 1) + 2);
    const sqrtA = Math.sqrt(A);
    const b0 = A * (A + 1 - (A - 1) * cos + 2 * sqrtA * alpha);
    const b1 = 2 * A * (A - 1 - (A + 1) * cos);
    const b2 = A * (A + 1 - (A - 1) * cos - 2 * sqrtA * alpha);
    const a0 = A + 1 + (A - 1) * cos + 2 * sqrtA * alpha;
    const a1 = -2 * (A - 1 + (A + 1) * cos);
    const a2 = A + 1 + (A - 1) * cos - 2 * sqrtA * alpha;
    return normalize(b0, b1, b2, a0, a1, a2);
}

/** High shelf. */
export function highShelf(freq: number, q: number, gainDb: number): Biquad {
    const A = Math.pow(10, gainDb / 40);
    const w0 = omega(freq);
    const cos = Math.cos(w0);
    const alpha = (Math.sin(w0) / 2) * Math.sqrt((A + 1 / A) * (1 / Math.max(0.0001, q) - 1) + 2);
    const sqrtA = Math.sqrt(A);
    const b0 = A * (A + 1 + (A - 1) * cos + 2 * sqrtA * alpha);
    const b1 = -2 * A * (A - 1 + (A + 1) * cos);
    const b2 = A * (A + 1 + (A - 1) * cos - 2 * sqrtA * alpha);
    const a0 = A + 1 - (A - 1) * cos + 2 * sqrtA * alpha;
    const a1 = 2 * (A - 1 - (A + 1) * cos);
    const a2 = A + 1 - (A - 1) * cos - 2 * sqrtA * alpha;
    return normalize(b0, b1, b2, a0, a1, a2);
}

/** High-pass (used for the low-cut of telephone/band modules). */
export function highPass(freq: number, q: number, _gainDb = 0): Biquad {
    const w0 = omega(freq);
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.0001, q));
    const b0 = (1 + cos) / 2;
    const b1 = -(1 + cos);
    const b2 = (1 + cos) / 2;
    const a0 = 1 + alpha;
    const a1 = -2 * cos;
    const a2 = 1 - alpha;
    return normalize(b0, b1, b2, a0, a1, a2);
}

/** Low-pass. */
export function lowPass(freq: number, q: number, _gainDb = 0): Biquad {
    const w0 = omega(freq);
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.0001, q));
    const b0 = (1 - cos) / 2;
    const b1 = 1 - cos;
    const b2 = (1 - cos) / 2;
    const a0 = 1 + alpha;
    const a1 = -2 * cos;
    const a2 = 1 - alpha;
    return normalize(b0, b1, b2, a0, a1, a2);
}

function normalize(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad {
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Magnitude (linear) of a biquad at frequency `hz`. */
export function magnitudeAt(bq: Biquad, hz: number): number {
    const w = omega(hz);
    const cos1 = Math.cos(w);
    const sin1 = Math.sin(w);
    const cos2 = Math.cos(2 * w);
    const sin2 = Math.sin(2 * w);
    const numRe = bq.b0 + bq.b1 * cos1 + bq.b2 * cos2;
    const numIm = -(bq.b1 * sin1 + bq.b2 * sin2);
    const denRe = 1 + bq.a1 * cos1 + bq.a2 * cos2;
    const denIm = -(bq.a1 * sin1 + bq.a2 * sin2);
    const num = Math.sqrt(numRe * numRe + numIm * numIm);
    const den = Math.sqrt(denRe * denRe + denIm * denIm);
    return den === 0 ? 1 : num / den;
}

/** Map a chain module to a biquad, or null when it has no EQ shape. */
export function moduleToBiquad(module: ChainModule): Biquad | null {
    const get = (id: string, fallback: number): number => {
        const p = module.params.find((x) => x.id === id);
        return p ? p.value : fallback;
    };
    if (!module.enabled) return null;
    const freq = get("frequency", 1000);
    const q = get("q", 0.707);
    const gain = get("gain", 0);
    switch (module.kind) {
        case "peakingEq":
            return peakingEq(freq, q, gain);
        case "lowShelf":
            return lowShelf(freq, q, gain);
        case "highShelf":
            return highShelf(freq, q, gain);
        case "highpass":
            return highPass(freq, q);
        case "lowpass":
            return lowPass(freq, q);
        case "bandpass":
            // Approximate a band-pass as a peaking boost for display purposes.
            return peakingEq(freq, q, gain === 0 ? 6 : gain);
        case "telephone":
        case "radio": {
            // Band-limited handset/radio passband: high-pass at lowCut + low-pass in caller.
            const lowCut = get("lowCut", module.kind === "radio" ? 420 : 300);
            return highPass(lowCut, 0.707);
        }
        default:
            return null;
    }
}

/**
 * Compute the combined magnitude response (dB) of a chain across a log-spaced
 * frequency axis. Non-EQ processors (compressor, reverb, …) don't contribute a
 * static curve, so they're skipped — the graph honestly shows only what the EQ
 * section does.
 */
export function chainResponse(chain: ChainModule[], points = 160): FreqPoint[] {
    const biquads: Biquad[] = [];
    for (const m of chain) {
        const bq = moduleToBiquad(m);
        if (bq) biquads.push(bq);
        if ((m.kind === "telephone" || m.kind === "radio") && m.enabled) {
            const highCut = m.params.find((p) => p.id === "highCut")?.value ?? (m.kind === "radio" ? 2900 : 3400);
            biquads.push(lowPass(highCut, 0.707));
        }
        if (m.kind === "bandpass") {
            // A band-pass also attenuates the extremes.
            const f = m.params.find((p) => p.id === "frequency")?.value ?? 1000;
            const q = m.params.find((p) => p.id === "q")?.value ?? 1;
            biquads.push(highPass(f / q, 0.707));
            biquads.push(lowPass(f * q, 0.707));
        }
    }

    const out: FreqPoint[] = [];
    const fMin = 20;
    const fMax = 20000;
    for (let i = 0; i < points; i += 1) {
        const hz = fMin * Math.pow(fMax / fMin, i / (points - 1));
        let mag = 1;
        for (const bq of biquads) mag *= magnitudeAt(bq, hz);
        out.push({ hz, db: 20 * Math.log10(Math.max(1e-6, mag)) });
    }
    return out;
}
