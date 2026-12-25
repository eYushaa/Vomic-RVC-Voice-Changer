/**
 * The one animation loop behind everything that moves with the sound.
 *
 * Each visual used to run its own endless `requestAnimationFrame` loop. On a
 * 180 Hz display that repainted the window 180 times a second even in silence.
 * Here the loop sleeps until new audio data arrives, runs at up to ~60 fps, and
 * sleeps again as soon as every painter reports that it has come to rest.
 */

import type { AudioAnalysisSnapshot } from "./types";
import { emptySnapshot, getAudioEngine } from "./useAnalysis";

/**
 * Paints one frame, `dt` ms after the previous one. Returns whether it is
 * still moving. Painters must not touch the DOM when nothing visible changed.
 */
export type Painter = (snapshot: AudioAnalysisSnapshot, dt: number) => boolean;

/** 60 fps with some slack, so a 60 Hz display never skips every other frame. */
const MIN_FRAME_MS = 14;

const painters = new Set<Painter>();
let raf = 0;
let last = 0;
let snapshot: AudioAnalysisSnapshot = emptySnapshot();
let unsubscribe: (() => void) | null = null;

function tick(now: number): void {
    raf = 0;
    if (now - last < MIN_FRAME_MS) {
        raf = requestAnimationFrame(tick);
        return;
    }
    const dt = Math.min(64, now - last);
    last = now;
    let moving = false;
    for (const paint of painters) moving = paint(snapshot, dt) || moving;
    if (moving) raf = requestAnimationFrame(tick);
}

/** Ask for a frame, e.g. because the theme or the mute state changed. */
export function requestPaint(): void {
    // A hidden window gets no frames; the next snapshot asks again.
    if (raf === 0 && painters.size > 0 && !document.hidden) raf = requestAnimationFrame(tick);
}

/** Add a painter to the loop. Returns the function that removes it. */
export function addPainter(paint: Painter): () => void {
    painters.add(paint);
    unsubscribe ??= getAudioEngine().onFrame((next) => {
        snapshot = next;
        requestPaint();
    });
    requestPaint();
    return () => {
        painters.delete(paint);
        if (painters.size === 0) {
            unsubscribe?.();
            unsubscribe = null;
            cancelAnimationFrame(raf);
            raf = 0;
        }
    };
}

/** Quietest and loudest level the visuals distinguish, in dBFS. */
const FLOOR_DB = -50;
const CEILING_DB = -10;

/**
 * Loudness 0..1 of an RMS value. Decibels match hearing: ordinary speech lands
 * around the middle and room noise stays at zero.
 */
export function loudness(rms: number, sensitivity = 1): number {
    const db = 20 * Math.log10(Math.max(1e-6, rms * sensitivity));
    return Math.max(0, Math.min(1, (db - FLOOR_DB) / (CEILING_DB - FLOOR_DB)));
}
