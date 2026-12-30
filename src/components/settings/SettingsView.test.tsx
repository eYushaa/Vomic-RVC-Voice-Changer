import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsView } from "./SettingsView";
import { normalizeAccelerator } from "@/hooks/useHotkeys";
import { getAudioEngine } from "@/core/audio/useAnalysis";
import { useAppStore } from "@/state/useAppStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";

describe("SettingsView and Hotkeys", () => {
    beforeEach(() => {
        cleanup();
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        useAppStore.setState({ theme: "system", settingsTab: "audio" });
    });

    afterEach(cleanup);

    it("normalizes OS and DOM accelerator strings consistently", () => {
        expect(normalizeAccelerator("Control+Shift+KeyM")).toBe("Ctrl+Shift+M");
        expect(normalizeAccelerator("CommandOrControl+Space")).toBe("Ctrl+Space");
        expect(normalizeAccelerator("shift+alt+BracketRight")).toBe("Alt+Shift+]");
    });

    it("applies concrete RVC settings when switching AI performance presets", () => {
        render(<SettingsView />);
        fireEvent.click(screen.getByRole("button", { name: "AI & Performance" }));

        fireEvent.click(screen.getByRole("radio", { name: "Low latency" }));
        expect(useSettingsStore.getState().settings.ai.perfPreset).toBe("lowLatency");
        expect(useSettingsStore.getState().settings.ai.rvc.chunkMs).toBe(40);
        expect(useSettingsStore.getState().settings.ai.rvc.precision).toBe("fp16");

        fireEvent.click(screen.getByRole("radio", { name: "High quality" }));
        expect(useSettingsStore.getState().settings.ai.perfPreset).toBe("highQuality");
        expect(useSettingsStore.getState().settings.ai.rvc.chunkMs).toBe(160);
        expect(useSettingsStore.getState().settings.ai.rvc.precision).toBe("fp32");
    });

    it("locks what does nothing yet", () => {
        render(<SettingsView />);
        expect(screen.getByRole("radio", { name: "96k" }).hasAttribute("disabled")).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "AI & Performance" }));
        fireEvent.click(screen.getByRole("radio", { name: "DirectML" }));
        expect(useSettingsStore.getState().settings.ai.rvc.device).toBe("auto");
        fireEvent.click(screen.getByRole("radio", { name: "CPU" }));
        expect(useSettingsStore.getState().settings.ai.rvc.device).toBe("cpu");

        fireEvent.click(screen.getByRole("button", { name: "Recording" }));
        fireEvent.click(screen.getByRole("radio", { name: "OGG" }));
        expect(useSettingsStore.getState().settings.recording.format).toBe("wav");
        expect(screen.getAllByText("Coming soon").length).toBeGreaterThan(0);
    });

    it("records as FLAC and MP3, each with what it can hold", () => {
        useSettingsStore.getState().patch({ recording: { format: "wav", bitDepth: 32, sampleRate: 96000 } });
        render(<SettingsView />);
        fireEvent.click(screen.getByRole("button", { name: "Recording" }));
        const recording = () => useSettingsStore.getState().settings.recording;
        fireEvent.click(screen.getByRole("radio", { name: "FLAC" }));
        expect(recording()).toMatchObject({ format: "flac", bitDepth: 24, sampleRate: 96000 });
        expect(screen.queryByRole("slider", { name: "Quality" })).toBeNull();
        fireEvent.click(screen.getByRole("radio", { name: "MP3" }));
        expect(recording()).toMatchObject({ format: "mp3", sampleRate: 48000 });
        expect(screen.queryByRole("radiogroup", { name: "Bit depth" })).toBeNull();
        expect(screen.getByRole("slider", { name: "Quality" })).toBeTruthy();
        useSettingsStore.getState().patch({ recording: { format: "wav", bitDepth: 24, sampleRate: 48000 } });
    });

    // Listing devices is slow, and each answer draws the page again: that once
    // went round in circles for as long as the page was open.
    it("asks for the audio devices once, not again with every change", async () => {
        const list = vi.spyOn(getAudioEngine(), "listDevices").mockImplementation(async () => ({
            inputs: [], outputs: [], backend: "wasapi",
        }));
        render(<SettingsView />);
        for (let i = 0; i < 5; i += 1) {
            await act(async () => useAppStore.setState({ latencyMs: 40 + i }));
        }
        expect(list).toHaveBeenCalledTimes(1);
        list.mockRestore();
    });

    it("syncs appearance theme changes between useSettingsStore and useAppStore", () => {
        render(<SettingsView />);
        fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
        fireEvent.click(screen.getByRole("radio", { name: "Dark" }));

        expect(useSettingsStore.getState().settings.appearance.theme).toBe("dark");
        expect(useAppStore.getState().theme).toBe("dark");
    });
});
