import { describe, expect, it } from "vitest";
import {
    aggregateBands,
    computePeak,
    computeRms,
    downsampleWaveform,
    envelope,
    smoothingCoeff,
    updatePeakHold,
    SMOOTHING,
} from "./engine";

/** Build a sine buffer at a given frequency for spectral tests. */
function sine(freq: number, sampleRate = 48000, length = 2048): Float32Array {
    const buf = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
        buf[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }
    return buf;
}

describe("audio engine maths", () => {
    it("computes RMS and peak for a sine", () => {
        const buf = sine(440);
        const rms = computeRms(buf);
        const peak = computePeak(buf);
        // A full-scale sine has RMS ≈ 0.707.
        expect(rms).toBeGreaterThan(0.68);
        expect(rms).toBeLessThan(0.72);
        expect(peak).toBeLessThanOrEqual(1);
        expect(peak).toBeGreaterThan(0.95);
    });

    it("computes RMS and peak of silence as zero", () => {
        const buf = new Float32Array(512);
        expect(computeRms(buf)).toBe(0);
        expect(computePeak(buf)).toBe(0);
    });

    it("has attack faster than release in the envelope follower", () => {
        const attackMs = SMOOTHING.attackMs;
        const releaseMs = SMOOTHING.releaseMs;
        // Rising toward 1 from 0: attack coefficient is larger than release.
        const up = envelope(0, 1, attackMs, releaseMs, 16);
        const down = envelope(1, 0, attackMs, releaseMs, 16);
        expect(up).toBeGreaterThan(1 - down);
    });

    it("approaches the target with the correct time constant", () => {
        // After one time constant, we should have covered ~63%.
        const coeff = smoothingCoeff(100, 100);
        expect(coeff).toBeCloseTo(1 - Math.exp(-1), 5);
    });

    it("holds peaks and decays them over time", () => {
        const bands = new Array(16).fill(0);
        bands[3] = 1;
        let hold = updatePeakHold(new Array(16).fill(0), bands, 16);
        expect(hold[3]).toBeCloseTo(1, 5);
        // With the band now silent, the hold decays but never goes negative.
        for (let i = 0; i < 200; i += 1) {
            hold = updatePeakHold(hold, new Array(16).fill(0), 16);
        }
        expect(hold[3]).toBeGreaterThanOrEqual(0);
        expect(hold[3]).toBeLessThan(1);
    });

    it("aggregates linear bins into log-spaced bands", () => {
        // A flat spectrum should yield roughly uniform bands.
        const spectrum = new Array(1024).fill(0.5);
        const bands = aggregateBands(spectrum, 16, 40, 16000, 48000, 2048);
        expect(bands).toHaveLength(16);
        for (const b of bands) {
            expect(b).toBeGreaterThan(0.4);
            expect(b).toBeLessThan(0.6);
        }
    });

    it("concentrates energy in the correct log band for a low tone", () => {
        // Synthetic spectrum with energy only in the first bins → low bands.
        const spectrum = new Array(1024).fill(0);
        for (let i = 2; i < 8; i += 1) spectrum[i] = 1;
        const bands = aggregateBands(spectrum, 16, 40, 16000, 48000, 2048);
        const lowIdx = 0;
        const highIdx = 15;
        expect(bands[lowIdx]).toBeGreaterThan(bands[highIdx]);
    });

    it("downsamples a waveform to the requested length", () => {
        const buf = sine(220, 48000, 2048);
        const out = downsampleWaveform(buf, SMOOTHING.waveformLength);
        expect(out).toHaveLength(SMOOTHING.waveformLength);
        for (const s of out) {
            expect(s).toBeGreaterThanOrEqual(-1);
            expect(s).toBeLessThanOrEqual(1);
        }
    });

    it("returns zeros when downsampling an empty buffer", () => {
        const out = downsampleWaveform([], 64);
        expect(out).toHaveLength(64);
        expect(out.every((v) => v === 0)).toBe(true);
    });
});
