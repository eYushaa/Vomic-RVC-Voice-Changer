import { describe, expect, it } from "vitest";
import { allEffects, getEffect } from "@/core/effects/catalog";
import { filterEffects, isWidest, SELECTED_FRACTION, stripWidthFraction } from "./logic";

describe("effect strip width logic", () => {
    it("expands the selected strip to the full track", () => {
        const effect = getEffect("whisper")!;
        expect(stripWidthFraction(effect, true)).toBe(SELECTED_FRACTION);
        expect(stripWidthFraction(effect, false)).toBe(effect.width);
    });

    it("makes the active strip the widest in the list", () => {
        // Pick the narrowest effect as active and verify it is now widest.
        const narrowest = [...allEffects].sort((a, b) => a.width - b.width)[0];
        expect(isWidest(narrowest, allEffects, narrowest.id)).toBe(true);

        const wrongActive = allEffects.find((e) => e.id !== narrowest.id)!;
        expect(isWidest(narrowest, allEffects, wrongActive.id)).toBe(false);
    });

    it("selected fraction always exceeds every resting width", () => {
        const maxResting = Math.max(...allEffects.map((e) => e.width));
        expect(SELECTED_FRACTION).toBeGreaterThan(maxResting);
    });

    it("filters by category", () => {
        const basic = filterEffects(allEffects, "basic", "");
        expect(basic.length).toBeGreaterThan(0);
        expect(basic.every((e) => e.category === "basic")).toBe(true);
    });

    it("filters by favourites and downloads", () => {
        const favs = filterEffects(allEffects, "favorites", "", ["natural", "echo"]);
        expect(favs.map((e) => e.id).sort()).toEqual(["echo", "natural"]);
        const downloaded = filterEffects(allEffects, "downloaded", "", [], ["robot"]);
        expect(downloaded).toHaveLength(1);
        expect(downloaded[0].id).toBe("robot");
    });

    it("filters by search query across name and description", () => {
        const found = filterEffects(allEffects, "all", "echo");
        expect(found.some((e) => e.id === "echo")).toBe(true);
        const none = filterEffects(allEffects, "all", "zzzzz-nope");
        expect(none).toHaveLength(0);
    });
});
