import { describe, expect, it } from "vitest";
import { BAR_STEP, BarTrack } from "./barTrack";

describe("BarTrack", () => {
    it("adds ten bars a second and keeps the loudest moment of each", () => {
        const track = new BarTrack(100);
        for (let t = 0; t < 1000; t += 20) track.advance(20, t === 40 ? 0.9 : 0.1);
        expect(track.levels).toHaveLength(11);
        expect(track.levels.at(-1)).toBe(0.9);
        expect(track.levels[1]).toBe(0.1);
        expect(track.offset).toBeLessThan(BAR_STEP);
    });

    it("drops the bars that have left the picture", () => {
        const track = new BarTrack(5);
        for (let i = 0; i < 100; i += 1) track.advance(60, 0.5);
        expect(track.levels).toHaveLength(5);
    });
});
