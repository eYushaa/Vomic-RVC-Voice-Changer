import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioAnalysisSnapshot } from "./types";

let emit: (s: AudioAnalysisSnapshot) => void = () => undefined;
const off = vi.fn();
vi.mock("./useAnalysis", () => ({
    emptySnapshot: () => ({ rms: 0, peak: 0 }),
    getAudioEngine: () => ({
        onFrame: (cb: typeof emit) => {
            emit = cb;
            return off;
        },
    }),
}));

import { addPainter, loudness } from "./frames";

describe("shared animation loop", () => {
    let queue: FrameRequestCallback[] = [];
    let now = 1000;
    const frame = (ms = 17) => {
        now += ms;
        const run = queue;
        queue = [];
        run.forEach((f) => f(now));
    };

    beforeEach(() => {
        queue = [];
        vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => queue.push(f));
        vi.stubGlobal("cancelAnimationFrame", () => (queue = []));
    });
    afterEach(() => vi.unstubAllGlobals());

    it("sleeps once every painter rests and wakes with new audio", () => {
        let moving = true;
        const paint = vi.fn(() => moving);
        const remove = addPainter(paint);
        frame();
        frame();
        expect(paint).toHaveBeenCalledTimes(2);
        moving = false;
        frame();
        expect(queue).toHaveLength(0);
        emit({ rms: 0.2 } as AudioAnalysisSnapshot);
        expect(queue).toHaveLength(1);
        frame();
        expect(paint).toHaveBeenCalledTimes(4);
        remove();
        expect(off).toHaveBeenCalled();
    });

    it("skips frames on fast displays", () => {
        const paint = vi.fn(() => true);
        const remove = addPainter(paint);
        frame();
        paint.mockClear();
        for (let i = 0; i < 18; i += 1) frame(1000 / 180);
        expect(paint).toHaveBeenCalledTimes(6);
        remove();
    });
});

describe("loudness", () => {
    it("rises with the level and ignores room noise", () => {
        expect(loudness(0)).toBe(0);
        expect(loudness(0.002)).toBe(0);
        expect(loudness(0.05)).toBeGreaterThan(0.4);
        expect(loudness(0.2)).toBeGreaterThan(loudness(0.05));
        expect(loudness(1)).toBe(1);
    });
});
