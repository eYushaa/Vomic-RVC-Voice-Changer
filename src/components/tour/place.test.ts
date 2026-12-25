import { describe, expect, it } from "vitest";
import { place, type Box } from "./place";

const card = { width: 330, height: 280 };
const view = { width: 1280, height: 800 };
const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("place", () => {
    it.each<[string, Box, { width: number; height: number }]>([
        ["a card on the left", { x: 30, y: 60, width: 545, height: 60 }, view],
        ["the whole list", { x: 30, y: 160, width: 545, height: 540 }, view],
        ["the microphone at the bottom left", { x: 30, y: 730, width: 230, height: 50 }, view],
        ["the output at the bottom right", { x: 1120, y: 730, width: 140, height: 40 }, view],
        ["its open menu", { x: 980, y: 400, width: 280, height: 370 }, view],
        ["the smallest window", { x: 30, y: 60, width: 400, height: 480 }, { width: 960, height: 640 }],
    ])("keeps clear of %s", (_, hole, size) => {
        const at = { ...place(hole, card, size), ...card };
        expect(overlaps(at, hole)).toBe(false);
        expect(at.x >= 0 && at.y >= 0 && at.x + at.width <= size.width && at.y + at.height <= size.height).toBe(true);
    });

    it("is in the middle without anything to point at", () => {
        expect(place(null, card, view)).toEqual({ x: 475, y: 260 });
    });
});
