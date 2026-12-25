import { beforeEach, describe, expect, it, vi } from "vitest";
import { bridge } from "@/core/audio/tauri-bridge";
import type { RvcModel } from "@/core/effects/types";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { applyRemote, remoteState } from "./remote";

const controller = {
    toggleMonitoring: vi.fn(() => useAppStore.setState((s) => ({ monitoring: !s.monitoring }))),
    setMonitoringVolume: vi.fn((v: number) => useAppStore.setState({ monitoringVolume: v })),
    recordButton: vi.fn(async () => useAppStore.setState((s) => ({ isRecording: !s.isRecording }))),
    pauseRecord: vi.fn(() => useAppStore.setState((s) => ({ isPaused: !s.isPaused }))),
};
const model = (id: string, loaded = false) => ({ id, name: id, loaded }) as RvcModel;

describe("changes by other programs", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.spyOn(bridge, "setEffectIntensity").mockResolvedValue();
        vi.spyOn(bridge, "rvcLoadModel").mockResolvedValue();
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        useLibraryStore.setState({ models: [], presets: [] });
        useAppStore.setState({
            activeEffectId: "natural", effectIntensity: {}, muted: false, monitoring: false, isRecording: false, isPaused: false,
        });
    });

    it("makes every kind of change", async () => {
        useLibraryStore.setState({ models: [model("a", true), model("b")] });
        const change = {
            effect: "robot", intensity: 0.4, muted: true, monitoring: true, monitoringVolume: 0.3, noiseFilter: true,
            noiseFilterAmount: 0.6, aiVoice: true, voice: "b", pitch: 7, recording: true, paused: true,
        };
        await applyRemote(change, controller);
        expect(remoteState()).toMatchObject(change);
        expect(bridge.rvcLoadModel).toHaveBeenCalledWith("b");
    });

    it("does nothing again that is already so", async () => {
        await applyRemote({ muted: false, monitoring: false, recording: false, paused: false }, controller);
        expect(remoteState()).toMatchObject({ muted: false, monitoring: false, recording: false, paused: false });
    });

    it.each([
        [{ volume: 1 }, '"volume" cannot be changed'],
        [{ latencyMs: 1 }, '"latencyMs" cannot be changed'],
        [{ toString: 1 }, '"toString" cannot be changed'],
        [{ muted: "yes" }, '"muted" must be true or false'],
        [{ intensity: 2 }, '"intensity" must be a number from 0 to 1'],
        [{ pitch: null }, '"pitch" must be a number from -24 to 24'],
        [{ effect: "nope" }, 'there is no effect "nope"'],
        [{ voice: "nope" }, 'there is no voice "nope"'],
        [{ aiVoice: true }, "no AI voice has been added yet"],
        [{ paused: true }, "nothing is being recorded"],
        [[], "a JSON object is needed"],
    ])("refuses %j", async (change, message) => {
        await expect(applyRemote(change, controller)).rejects.toThrow(message);
    });

    it("changes nothing when one part is wrong", async () => {
        await expect(applyRemote({ muted: true, effect: "nope" }, controller)).rejects.toThrow();
        expect(useAppStore.getState().muted).toBe(false);
    });

    it("leaves the AI voice off when its voice does not load", async () => {
        useLibraryStore.setState({ models: [model("a")] });
        vi.mocked(bridge.rvcLoadModel).mockRejectedValue("set-up needed");
        await expect(applyRemote({ aiVoice: true }, controller)).rejects.toBe("set-up needed");
        expect(remoteState().aiVoice).toBe(false);
    });
});
