/**
 * React glue for the audio engine.
 *
 * The visualisers must not re-render React every frame, so this hook exposes
 * a MUTABLE REF holding the latest snapshot, updated at up to 60 fps. Consumers
 * read `ref.current` inside their own rAF loop and write straight to the DOM.
 *
 * For the handful of places that need a re-render (numeric read-outs), the
 * companion `useAnalysisValue()` samples the ref on a slow interval instead.
 */

import { useEffect, useRef, useState } from "react";
import type { AudioAnalysisSnapshot } from "./types";
import type { AudioEngine } from "./engine";
import { createAudioEngine } from "./engine";

/** Shared singleton so every component sees the same engine instance. */
let sharedEngine: AudioEngine | null = null;

export function getAudioEngine(): AudioEngine {
    if (!sharedEngine) sharedEngine = createAudioEngine();
    return sharedEngine;
}

/** Empty snapshot used before the engine produces real frames. */
export function emptySnapshot(): AudioAnalysisSnapshot {
    return {
        rms: 0,
        peak: 0,
        clipping: false,
        bands: new Array(16).fill(0),
        waveform: new Array(64).fill(0),
        peakHold: new Array(16).fill(0),
        timestampMs: 0,
    };
}

export interface AnalysisRef {
    current: AudioAnalysisSnapshot;
}

/**
 * Subscribe to the engine and mirror the newest snapshot into a ref, throttled
 * to ~60 fps. The returned ref is stable for the component's lifetime.
 */
export function useAnalysis(): AnalysisRef {
    const ref = useRef<AudioAnalysisSnapshot>(emptySnapshot());

    useEffect(() => {
        const engine = getAudioEngine();
        const unsub = engine.onFrame(() => {
            const snap = engine.getSnapshot();
            if (snap) ref.current = snap;
        });
        return unsub;
    }, []);

    return ref;
}

/**
 * Sample the live snapshot at a low rate (default 8 Hz) and re-render when it
 * changes materially. Use ONLY for numeric text read-outs — never for the
 * microphone or meters, which must stay ref-driven.
 */
export function useAnalysisValue(intervalMs = 125): AudioAnalysisSnapshot {
    const [value, setValue] = useState<AudioAnalysisSnapshot>(() => emptySnapshot());

    useEffect(() => {
        const engine = getAudioEngine();
        const id = window.setInterval(() => {
            const snap = engine.getSnapshot();
            if (snap) setValue(snap);
        }, intervalMs);
        return () => window.clearInterval(id);
    }, [intervalMs]);

    return value;
}

/** Convenience for components that only need the current RMS as text. */
export function useRms(intervalMs = 125): number {
    return useAnalysisValue(intervalMs).rms;
}
