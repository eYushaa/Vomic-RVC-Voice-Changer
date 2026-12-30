import { expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/state/useAppStore";

vi.mock("@/core/audio/useAudioController", () => ({
    useAudioController: () => ({ ensureStarted: async () => undefined }),
}));
vi.mock("@/components/microphone/Microphone", () => ({ Microphone: () => null }));
vi.mock("@/components/microphone/AmbientField", () => ({ AmbientField: () => null }));

import { useSettingsStore } from "@/state/useSettingsStore";
import { EffectsView } from "./EffectsView";

it("folds the AI Voice card when the effects are scrolled, not when the card is", () => {
    render(<EffectsView />);
    const list = screen.getByRole("list", { name: "Voice effects" });
    for (const scroll of [() => fireEvent.scroll(list), () => fireEvent.wheel(list, { deltaY: 40 })]) {
        fireEvent.click(screen.getByRole("button", { name: /AI Voice/ }));
        fireEvent.wheel(screen.getByRole("radiogroup", { name: "Chunk (ms)" }), { deltaY: 40 });
        expect(useAppStore.getState().aiVoiceOpen).toBe(true);
        scroll();
        expect(useAppStore.getState().aiVoiceOpen).toBe(false);
    }
});

it("opens one panel at a time in the sidebar layout, and closes it with its icon", () => {
    cleanup();
    useSettingsStore.getState().patch({ appearance: { layout: "side" }, ai: { rvcEnabled: false }, audio: { noiseFilter: true } });
    useAppStore.setState({ sidePanel: "voice", reducedMotion: true });
    render(<EffectsView />);
    const icon = (name: string) => screen.getByRole("button", { name });
    expect(screen.getByRole("radiogroup", { name: "Chunk (ms)" })).toBeTruthy();
    expect(screen.queryByTestId("voice-on")).toBeNull();
    expect(screen.getByTestId("noise-on")).toBeTruthy();

    fireEvent.click(icon("Effects"));
    expect(screen.getByRole("list", { name: "Voice effects" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Chunk (ms)" })).toBeNull();

    fireEvent.click(icon("Effects"));
    expect(icon("Effects").getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("side-panel")!.hasAttribute("inert")).toBe(true);
    useSettingsStore.getState().patch({ appearance: { layout: null }, audio: { noiseFilter: false } });
});
