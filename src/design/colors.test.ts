import { describe, expect, it } from "vitest";
import {
    hslToRgb,
    mixHex,
    normalizeHex,
    parseHex,
    readableInk,
    relativeLuminance,
    rgbToHsl,
    shade,
    themeAccent,
    toHex,
    toRgbTriplet,
} from "./colors";

describe("colors", () => {
    it("round-trips hex through parse/toHex", () => {
        expect(toHex(parseHex("#5269e8"))).toBe("#5269e8");
        expect(toHex(parseHex("#fff"))).toBe("#ffffff");
        expect(normalizeHex("5269E8")).toBe("#5269e8");
    });

    it("produces an r g b triplet", () => {
        expect(toRgbTriplet("#5269e8")).toBe("82 105 232");
        expect(toRgbTriplet("#000000")).toBe("0 0 0");
    });

    it("throws on invalid hex", () => {
        expect(() => parseHex("not-a-colour")).toThrow();
        expect(() => parseHex("#12345")).toThrow();
    });

    it("computes relative luminance and picks readable ink", () => {
        const white = relativeLuminance("#ffffff");
        const black = relativeLuminance("#000000");
        expect(white).toBeGreaterThan(black);
        expect(readableInk("#ffffff")).toBe("#191917");
        expect(readableInk("#000000")).toBe("#F7F6F2");
    });

    it("mixes two hex colours linearly", () => {
        expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
        expect(mixHex("#000000", "#ffffff", 0)).toBe("#000000");
        expect(mixHex("#000000", "#ffffff", 1)).toBe("#ffffff");
    });

    it("shades lighter and darker", () => {
        const lighter = relativeLuminance(shade("#808080", 0.3));
        const darker = relativeLuminance(shade("#808080", -0.3));
        expect(lighter).toBeGreaterThan(relativeLuminance("#808080"));
        expect(darker).toBeLessThan(relativeLuminance("#808080"));
    });

    it("keeps light theme accents normalised and lifts dark accents", () => {
        expect(themeAccent("#5269e8", "light")).toBe("#5269e8");
        const dark = themeAccent("#5269e8", "dark");
        expect(dark).toMatch(/^#[0-9a-f]{6}$/);
        expect(relativeLuminance(dark)).toBeGreaterThan(relativeLuminance("#5269e8"));
    });

    it("round-trips RGB through HSL", () => {
        const rgb = parseHex("#49a8a0");
        const back = hslToRgb(rgbToHsl(rgb));
        expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(2);
        expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(2);
        expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(2);
    });
});
