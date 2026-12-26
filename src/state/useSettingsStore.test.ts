import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ rvc: {} as Record<string, unknown> }));
vi.mock("@/core/audio/tauri-bridge", () => ({
    isTauri: () => true,
    bridge: {
        getSettings: vi.fn(async () => JSON.stringify({ ai: { rvc: saved.rvc } })),
        putSettings: vi.fn(async () => undefined),
    },
}));

import { useSettingsStore } from "./useSettingsStore";

const load = async (chunkMs: number, crossfadeMs: number) => {
    saved.rvc = { chunkMs, crossfadeMs };
    await useSettingsStore.getState().load();
    return useSettingsStore.getState().settings.ai.rvc.crossfadeMs;
};

describe("saved look-ahead", () => {
    beforeEach(() => localStorage.clear());

    it("gets shorter once, and may be made longer again", async () => {
        expect(await load(10, 18)).toBe(8);
        expect(await load(10, 18)).toBe(18);
    });

    it("gets shorter for 20 ms chunks too", async () => {
        expect(await load(20, 40)).toBe(18);
    });

    it("gets shorter for 40 and 80 ms chunks, also after the first change", async () => {
        expect(await load(10, 8)).toBe(8);
        localStorage.clear();
        expect(await load(80, 60)).toBe(18);
        expect(await load(80, 60)).toBe(60);
        localStorage.clear();
        expect(await load(40, 60)).toBe(18);
    });

    it("stays when it was chosen by hand", async () => {
        expect(await load(10, 30)).toBe(30);
    });
});

describe("saved choices that are locked now", () => {
    it("go back to what works", async () => {
        saved.rvc = { device: "directml" };
        await useSettingsStore.getState().load();
        expect(useSettingsStore.getState().settings.ai.rvc.device).toBe("auto");
        saved.rvc = { device: "cpu" };
        await useSettingsStore.getState().load();
        expect(useSettingsStore.getState().settings.ai.rvc.device).toBe("cpu");
    });
});
