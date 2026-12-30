import { describe, expect, it } from "vitest";
import { allEffects, effectsByCategory, getEffect } from "./catalog";

const SPEC_WIDTHS: Record<string, number> = {
    natural: 0.76,
    deep: 0.64,
    helium: 0.81,
    robot: 0.7,
    radio: 0.58,
    echo: 0.74,
    monster: 0.67,
    whisper: 0.84,
    cinematic: 0.62,
};

describe("effect catalog", () => {
    it("has unique ids", () => {
        const ids = allEffects.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it("has unique indices", () => {
        const indices = allEffects.map((e) => e.index);
        expect(new Set(indices).size).toBe(indices.length);
        expect(Math.min(...indices)).toBeGreaterThanOrEqual(0);
    });

    it("keeps every width inside the 0.5-0.9 range", () => {
        for (const e of allEffects) {
            expect(e.width).toBeGreaterThanOrEqual(0.5);
            expect(e.width).toBeLessThanOrEqual(0.9);
        }
    });

    it("matches the spec widths for the named effects", () => {
        for (const [id, width] of Object.entries(SPEC_WIDTHS)) {
            const effect = getEffect(id);
            expect(effect, `missing effect ${id}`).toBeDefined();
            expect(effect!.width).toBeCloseTo(width, 5);
        }
    });

    it("leaves the AI voice out: it runs in front of the effects", () => {
        expect(allEffects.some((e) => e.category === "ai")).toBe(false);
    });

    it("has a chain with valid modules for every effect, and an empty one only without an effect", () => {
        for (const e of allEffects) {
            expect(e.chain.length > 0).toBe(e.id !== "none");
            for (const m of e.chain) {
                expect(m.id.length).toBeGreaterThan(0);
                expect(m.label.length).toBeGreaterThan(0);
                expect(typeof m.enabled).toBe("boolean");
                for (const p of m.params) {
                    expect(p.min).toBeLessThanOrEqual(p.max);
                    expect(p.value).toBeGreaterThanOrEqual(p.min);
                    expect(p.value).toBeLessThanOrEqual(p.max);
                }
            }
        }
    });

    it("groups effects by category without losing any", () => {
        const grouped = [
            ...effectsByCategory.basic,
            ...effectsByCategory.creative,
            ...effectsByCategory.professional,
            ...effectsByCategory.ai,
        ];
        expect(grouped.length).toBe(allEffects.length);
    });

    it("includes the required accent hexes from the spec", () => {
        const expectAccent = (id: string, hex: string) => {
            expect(getEffect(id)?.accent.toLowerCase()).toBe(hex.toLowerCase());
        };
        expectAccent("natural", "#343432");
        expectAccent("deep", "#5269E8");
        expectAccent("helium", "#F3BD45");
        expectAccent("whisper", "#A3A8C8");
        expectAccent("radio", "#ED784A");
        expectAccent("robot", "#8B70E8");
        expectAccent("monster", "#D84F52");
        expectAccent("echo", "#49A8A0");
        expectAccent("vintagetape", "#B78A5B");
        expectAccent("cinematic", "#355C79");
    });
});
