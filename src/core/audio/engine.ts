/**
 * Audio engine abstraction.
 *
 * Two concrete engines share one interface:
 *
 *  - `NativeAudioEngine` — forwards snapshots produced by the Rust DSP engine
 *    over `vomic://analysis` and drives commands through the bridge. This is
 *    what ships in the Tauri build.
 *  - `WebAudioEngine` — a REAL browser fallback using `getUserMedia` plus an
 *    `AnalyserNode`. It computes RMS, peak, clipping, log-spaced bands, a
 *    peak-hold envelope and a 64-sample waveform downsample itself, so the
 *    entire visual UI is live and testable under plain `vite dev` with no Rust.
 *
 * The heavy maths lives in small pure functions exported for unit tests so the
 * smoothing/aggregation behaviour is verifiable without a real audio device.
 */

import type { AudioAnalysisSnapshot, DeviceList } from "./types";
import { VOMIC_EVENTS, type RecordingEvent, type PerfStats, type ModelLoadProgress } from "./types";
import { bridge, isTauri, subscribe, type AudioStartConfig, type UnlistenFn } from "./tauri-bridge";

export interface AudioEngine {
    readonly kind: "native" | "webaudio";
    /** Begin capturing. Resolves once analyser data is flowing. */
    start(config?: Partial<AudioStartConfig>): Promise<void>;
    stop(): Promise<void>;
    /** Latest snapshot (may be null before the first frame). */
    getSnapshot(): AudioAnalysisSnapshot | null;
    /** Subscribe to per-frame snapshots. Returns an unsubscribe fn. */
    onFrame(cb: (snapshot: AudioAnalysisSnapshot) => void): UnlistenFn;
    /** Whether the engine is currently capturing. */
    isRunning(): boolean;
    /** Optional: enumerate devices (native defers to the bridge). */
    listDevices(): Promise<DeviceList | null>;
}

/* ============================================================ pure maths */

export const SMOOTHING = {
    /** Fast attack so transients are caught, slow release so bars fall gently. */
    attackMs: 28,
    releaseMs: 220,
    /** Peak-hold decay per second (fraction of full scale). */
    peakHoldDecayPerSec: 0.6,
    /** Number of log-spaced analysis bands. */
    bandCount: 16,
    /** Waveform downsample length. */
    waveformLength: 64,
} as const;

/** One-pole smoothing coefficient for a time constant at a given frame rate. */
export function smoothingCoeff(timeMs: number, dtMs: number): number {
    if (timeMs <= 0) return 1;
    return 1 - Math.exp(-dtMs / timeMs);
}

/**
 * Attack/release envelope follower. `attackMs`/`releaseMs` are time constants;
 * `dtMs` is the frame delta. Returns the new smoothed value.
 */
export function envelope(
    current: number,
    target: number,
    attackMs: number,
    releaseMs: number,
    dtMs: number,
): number {
    const coeff = target > current
        ? smoothingCoeff(attackMs, dtMs)
        : smoothingCoeff(releaseMs, dtMs);
    return current + (target - current) * coeff;
}

/** RMS of a time-domain buffer (samples in -1..1). */
export function computeRms(samples: Float32Array | number[]): number {
    if (samples.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) {
        const s = samples[i];
        sum += s * s;
    }
    return Math.sqrt(sum / samples.length);
}

/** Absolute peak of a time-domain buffer. */
export function computePeak(samples: Float32Array | number[]): number {
    let peak = 0;
    for (let i = 0; i < samples.length; i += 1) {
        const a = Math.abs(samples[i]);
        if (a > peak) peak = a;
    }
    return peak;
}

/**
 * Aggregate a linear FFT magnitude spectrum (0..1 per bin) into `bandCount`
 * logarithmically spaced bands. Log spacing matches how we hear, so the low
 * bands resolve detail and the high bands don't waste pixels.
 */
export function aggregateBands(
    spectrum: Float32Array | number[],
    bandCount: number = SMOOTHING.bandCount,
    minHz = 40,
    maxHz = 16000,
    sampleRate = 48000,
    fftSize = 2048,
): number[] {
    const binCount = spectrum.length;
    const hzPerBin = sampleRate / fftSize;
    const bands: number[] = new Array(bandCount).fill(0);
    const logMin = Math.log10(minHz);
    const logMax = Math.log10(maxHz);

    for (let b = 0; b < bandCount; b += 1) {
        const loHz = Math.pow(10, logMin + ((logMax - logMin) * b) / bandCount);
        const hiHz = Math.pow(10, logMin + ((logMax - logMin) * (b + 1)) / bandCount);
        const loBin = Math.max(0, Math.floor(loHz / hzPerBin));
        const hiBin = Math.min(binCount - 1, Math.max(loBin, Math.ceil(hiHz / hzPerBin) - 1));
        let sum = 0;
        let n = 0;
        for (let i = loBin; i <= hiBin && i < binCount; i += 1) {
            sum += spectrum[i];
            n += 1;
        }
        bands[b] = n > 0 ? Math.min(1, sum / n) : 0;
    }
    return bands;
}

/** Decay the peak-hold envelope and raise it to meet new band values. */
export function updatePeakHold(
    hold: number[],
    bands: number[],
    dtMs: number,
    decayPerSec: number = SMOOTHING.peakHoldDecayPerSec,
): number[] {
    const decay = decayPerSec * (dtMs / 1000);
    const next = hold.slice();
    for (let i = 0; i < bands.length; i += 1) {
        const current = (next[i] ?? 0) - decay;
        next[i] = Math.max(0, Math.max(bands[i], current));
    }
    return next;
}

/**
 * Downsample the newest frame of a time-domain buffer to `outLen` points by
 * averaging contiguous buckets — cheaper and smoother than naive decimation.
 */
export function downsampleWaveform(
    samples: Float32Array | number[],
    outLen: number = SMOOTHING.waveformLength,
): number[] {
    const out: number[] = new Array(outLen).fill(0);
    if (samples.length === 0) return out;
    const bucket = samples.length / outLen;
    for (let i = 0; i < outLen; i += 1) {
        const start = Math.floor(i * bucket);
        const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * bucket)));
        let sum = 0;
        for (let j = start; j < end; j += 1) sum += samples[j];
        out[i] = sum / (end - start);
    }
    return out;
}

/* ====================================================== native engine */

export class NativeAudioEngine implements AudioEngine {
    readonly kind = "native" as const;
    private snapshot: AudioAnalysisSnapshot | null = null;
    private listeners = new Set<(s: AudioAnalysisSnapshot) => void>();
    private running = false;
    private unlisten: UnlistenFn | null = null;

    private starting: Promise<void> | null = null;

    async start(config?: Partial<AudioStartConfig>): Promise<void> {
        // Idempotent + serialised: concurrent/duplicate starts must not stack a
        // second `vomic://analysis` listener (which would double every frame)
        // or restart the streams underneath an active take.
        if (this.running) return;
        if (this.starting) return this.starting;

        this.starting = (async () => {
            this.unlisten?.();
            this.unlisten = await subscribe(VOMIC_EVENTS.analysis, (payload) => {
                this.snapshot = payload;
                for (const cb of this.listeners) cb(payload);
            });
            await bridge.startAudio({
                inputId: config?.inputId ?? null,
                outputId: config?.outputId ?? null,
                sampleRate: config?.sampleRate ?? 48000,
                bufferFrames: config?.bufferFrames ?? 128,
                gain: config?.gain ?? { input: 1, output: 1 },
            });
            this.running = true;
        })();

        try {
            await this.starting;
        } finally {
            this.starting = null;
        }
    }

    async stop(): Promise<void> {
        this.starting = null;
        this.unlisten?.();
        this.unlisten = null;
        await bridge.stopAudio();
        this.running = false;
    }

    getSnapshot(): AudioAnalysisSnapshot | null {
        return this.snapshot;
    }

    onFrame(cb: (s: AudioAnalysisSnapshot) => void): UnlistenFn {
        this.listeners.add(cb);
        return () => this.listeners.delete(cb);
    }

    isRunning(): boolean {
        return this.running;
    }

    listDevices(): Promise<DeviceList | null> {
        return bridge.listDevices();
    }
}

/* ===================================================== WebAudio engine */

export class WebAudioEngine implements AudioEngine {
    readonly kind = "webaudio" as const;
    private snapshot: AudioAnalysisSnapshot | null = null;
    private listeners = new Set<(s: AudioAnalysisSnapshot) => void>();
    private raf = 0;
    private lastFrameMs = 0;
    private smoothedRms = 0;
    private smoothedPeak = 0;
    private peakHold: number[] = new Array(SMOOTHING.bandCount).fill(0);
    private clipUntil = 0;
    private ctx: AudioContext | null = null;
    private stream: MediaStream | null = null;
    private analyser: AnalyserNode | null = null;
    // Typed as Float32Array<ArrayBuffer> so the AnalyserNode getters accept
    // them under TS 5.7's stricter typed-array lib overrides.
    private timeBuf: Float32Array<ArrayBuffer> = new Float32Array(0);
    private freqBuf: Float32Array<ArrayBuffer> = new Float32Array(0);
    private muted = false;

    setMuted(muted: boolean): void {
        this.muted = muted;
    }

    async start(): Promise<void> {
        if (this.running()) return;
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            throw new Error("Microphone capture is not available in this environment.");
        }
        this.stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctx();
        const source = this.ctx.createMediaStreamSource(this.stream);
        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);
        this.analyser = analyser;
        this.timeBuf = new Float32Array(analyser.fftSize);
        this.freqBuf = new Float32Array(analyser.frequencyBinCount);
        this.lastFrameMs = performance.now();
        this.loop();
    }

    async stop(): Promise<void> {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        if (this.ctx) {
            await this.ctx.close().catch(() => undefined);
            this.ctx = null;
        }
        this.analyser = null;
    }

    getSnapshot(): AudioAnalysisSnapshot | null {
        return this.snapshot;
    }

    onFrame(cb: (s: AudioAnalysisSnapshot) => void): UnlistenFn {
        this.listeners.add(cb);
        return () => this.listeners.delete(cb);
    }

    isRunning(): boolean {
        return this.running();
    }

    async listDevices(): Promise<DeviceList | null> {
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
            return null;
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        const map = (kind: "audioinput" | "audiooutput") =>
            devices
                .filter((d) => d.kind === kind)
                .map((d, i) => ({
                    id: d.deviceId || `${kind}-${i}`,
                    name: d.label || (kind === "audioinput" ? "Default Microphone" : "Default Output"),
                    nativeId: d.deviceId,
                    kind: kind === "audioinput" ? ("input" as const) : ("output" as const),
                    isDefault: d.deviceId === "default",
                    sampleRate: null,
                    channels: null,
                }));
        return { inputs: map("audioinput"), outputs: map("audiooutput"), backend: "webaudio" };
    }

    private running(): boolean {
        return this.analyser !== null;
    }

    private loop = (): void => {
        const analyser = this.analyser;
        if (!analyser) return;
        const now = performance.now();
        const dtMs = Math.max(1, now - this.lastFrameMs);
        this.lastFrameMs = now;

        analyser.getFloatTimeDomainData(this.timeBuf);
        analyser.getFloatFrequencyData(this.freqBuf);

        const rmsRaw = this.muted ? 0 : computeRms(this.timeBuf);
        const peakRaw = this.muted ? 0 : computePeak(this.timeBuf);

        // Normalise dB spectrum (-100..0 dB) into 0..1 magnitudes.
        const normalized: number[] = new Array(this.freqBuf.length);
        for (let i = 0; i < this.freqBuf.length; i += 1) {
            const db = this.freqBuf[i];
            normalized[i] = Math.max(0, Math.min(1, (db + 100) / 100));
        }

        const bands = aggregateBands(normalized, SMOOTHING.bandCount, 40, 16000, this.ctx?.sampleRate ?? 48000, 2048);

        // Smooth each band with the shared attack/release envelope.
        const smoothedBands = bands.map((b, i) =>
            envelope(this.peakHold[i] ?? 0, b, SMOOTHING.attackMs, SMOOTHING.releaseMs, dtMs),
        );

        this.smoothedRms = envelope(this.smoothedRms, rmsRaw, SMOOTHING.attackMs, SMOOTHING.releaseMs, dtMs);
        this.smoothedPeak = envelope(this.smoothedPeak, peakRaw, SMOOTHING.attackMs, SMOOTHING.releaseMs, dtMs);
        this.peakHold = updatePeakHold(this.peakHold, bands, dtMs);

        if (peakRaw >= 0.99) this.clipUntil = now + 900;
        const clipping = now < this.clipUntil;

        const waveform = this.muted
            ? new Array(SMOOTHING.waveformLength).fill(0)
            : downsampleWaveform(this.timeBuf, SMOOTHING.waveformLength);

        const snap: AudioAnalysisSnapshot = {
            rms: this.smoothedRms,
            peak: this.smoothedPeak,
            clipping,
            bands: smoothedBands,
            waveform,
            peakHold: this.peakHold,
            timestampMs: now,
        };
        this.snapshot = snap;
        for (const cb of this.listeners) cb(snap);

        this.raf = requestAnimationFrame(this.loop);
    };
}

/* ========================================================= factory */

/** Auto-select the native engine under Tauri, the WebAudio engine otherwise. */
export function createAudioEngine(): AudioEngine {
    return isTauri() ? new NativeAudioEngine() : new WebAudioEngine();
}

/** Re-export event payload types for consumers of the engine module. */
export type { RecordingEvent, PerfStats, ModelLoadProgress };
