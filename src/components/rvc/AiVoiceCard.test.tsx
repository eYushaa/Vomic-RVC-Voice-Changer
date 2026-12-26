import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RvcModel } from "@/core/effects/types";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";

const model = (id: string, loaded = false) => ({ id, name: id, loaded, format: "v2", sampleRate: 40000 }) as RvcModel;
const mocks = vi.hoisted(() => ({
    rvcSetEnabled: vi.fn(async () => undefined),
    rvcLoadModel: vi.fn(async (_id: string) => undefined),
    rvcUpdateSettings: vi.fn(async () => undefined),
    setNoiseFilter: vi.fn(async () => undefined),
    list: [] as unknown[],
    rvcSetupPlan: vi.fn(async (): Promise<unknown> => ({ ready: true })),
    rvcSetupStart: vi.fn(async () => undefined),
}));
vi.mock("@/core/audio/tauri-bridge", () => ({
    isTauri: () => true,
    subscribe: async () => () => undefined,
    bridge: {
        ...mocks,
        putSettings: async () => undefined,
        rvcListModels: async () => mocks.list,
        rvcSidecarStatus: async () => ({ ready: true, reason: null, capabilities: { f0Methods: ["rmvpe", "fcpe"] } }),
    },
}));

import { AiVoiceCard } from "./AiVoiceCard";

describe("AiVoiceCard", () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        mocks.list = [model("Astra2"), model("Nova")];
        useLibraryStore.setState({ models: mocks.list as RvcModel[] });
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        useAppStore.setState({ activeEffectId: "robot", aiVoiceOpen: false });
    });

    it("opens only when clicked; the switch loads the last voice and keeps the effect", async () => {
        useSettingsStore.getState().patch({ ai: { rvcModelId: "Nova" } });
        render(<AiVoiceCard />);
        expect(screen.queryByRole("radiogroup", { name: "Voice" })).toBeNull();

        fireEvent.click(screen.getByRole("switch", { name: "AI Voice" }));
        expect(screen.queryByRole("radiogroup", { name: "Voice" })).toBeNull();
        expect(mocks.rvcSetEnabled).toHaveBeenCalledWith(true);
        await waitFor(() => expect(mocks.rvcLoadModel).toHaveBeenCalledWith("Nova"));
        expect(useSettingsStore.getState().settings.ai.rvcEnabled).toBe(true);
        expect(useAppStore.getState().activeEffectId).toBe("robot");

        fireEvent.click(screen.getByRole("button", { name: /AI Voice/ }));
        expect(screen.getByRole("radiogroup", { name: "Voice" })).toBeTruthy();
    });

    it("shows how fast the voice is converted", async () => {
        mocks.list = [model("Nova", true)];
        useLibraryStore.setState({ models: mocks.list as RvcModel[] });
        useSettingsStore.getState().patch({ ai: { rvcEnabled: true, rvcModelId: "Nova" } });
        useAppStore.setState({ latencyMs: 40 });
        useAppStore.getState().setConvertMs(6.2);
        render(<AiVoiceCard />);
        expect(await screen.findByText("Nova · converted in 6 ms · 40 ms behind you")).toBeTruthy();
        act(() => useAppStore.getState().setConvertMs(null));
        expect(screen.getByText("Nova · 40 ms behind you")).toBeTruthy();
        useAppStore.setState({ latencyMs: 0 });
    });

    it("chooses the microphone's noise filter", () => {
        render(<AiVoiceCard />);
        fireEvent.click(screen.getByRole("button", { name: /AI Voice/ }));
        const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
        const audio = () => useSettingsStore.getState().settings.audio;

        choose("Full");
        expect(mocks.setNoiseFilter).toHaveBeenLastCalledWith(true, 1);
        expect(audio()).toMatchObject({ noiseFilter: true, noiseFilterAmount: 1 });
        choose("Light");
        expect(mocks.setNoiseFilter).toHaveBeenLastCalledWith(true, 0.3);
        choose("Off");
        expect(mocks.setNoiseFilter).toHaveBeenLastCalledWith(false, 0.3);
        expect(audio().noiseFilter).toBe(false);
    });

    it("offers the set-up instead of the settings while PyTorch is missing", async () => {
        const plan = { ready: false, graphics: "NVIDIA GeForce RTX 3060", note: null, downloadBytes: 3.3e9, diskBytes: 9e9, freeBytes: 50e9 };
        mocks.rvcSetupPlan.mockResolvedValueOnce(plan);
        render(<AiVoiceCard />);
        await screen.findByText("Needs a one-time set-up");
        // Switching it on leads to the set-up and not to a voice that cannot load.
        fireEvent.click(screen.getByRole("switch", { name: "AI Voice" }));
        expect(mocks.rvcSetEnabled).not.toHaveBeenCalled();
        expect(screen.queryByRole("radiogroup", { name: "Voice" })).toBeNull();
        expect(screen.getByText(/3\.3 GB download · RTX 3060/)).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Set up AI Voice" }));
        await waitFor(() => expect(mocks.rvcSetupStart).toHaveBeenCalled());
        expect(await screen.findByRole("radiogroup", { name: "Voice" })).toBeTruthy();
    });

    it("switches voices and offers 10 ms chunks", async () => {
        mocks.list = [model("Astra2"), model("Nova", true)];
        useLibraryStore.setState({ models: mocks.list as RvcModel[] });
        useSettingsStore.getState().patch({ ai: { rvc: { precision: "fp32", f0Method: "harvest" } } });
        render(<AiVoiceCard />);
        fireEvent.click(screen.getByRole("button", { name: /AI Voice/ }));
        fireEvent.click(screen.getByRole("radio", { name: "10" }));
        const fast = { chunkMs: 10, crossfadeMs: 8, precision: "fp16", f0Method: "rmvpe" };
        expect(useSettingsStore.getState().settings.ai.rvc).toMatchObject(fast);
        expect(mocks.rvcUpdateSettings).toHaveBeenCalledWith(expect.objectContaining(fast));
        // The new precision needs the voice loaded again.
        await waitFor(() => expect(mocks.rvcLoadModel).toHaveBeenCalledWith("Nova"));

        fireEvent.click(screen.getByRole("radio", { name: "20" }));
        expect(useSettingsStore.getState().settings.ai.rvc).toMatchObject({ chunkMs: 20, crossfadeMs: 18 });

        // FCPE is quick enough for short chunks and stays; what is not installed is not on offer.
        await waitFor(() => expect(screen.getByRole("radio", { name: "CREPE" })).toHaveProperty("disabled", true));
        fireEvent.click(screen.getByRole("radio", { name: "FCPE" }));
        fireEvent.click(screen.getByRole("radio", { name: "10" }));
        expect(useSettingsStore.getState().settings.ai.rvc).toMatchObject({ chunkMs: 10, f0Method: "fcpe" });

        fireEvent.click(screen.getByRole("radio", { name: "Astra2" }));
        await waitFor(() => expect(useSettingsStore.getState().settings.ai.rvcModelId).toBe("Astra2"));
        expect(mocks.rvcSetEnabled).toHaveBeenCalledWith(true);
    });
});
