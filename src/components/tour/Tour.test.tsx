import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/state/useAppStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { Tour } from "./Tour";
import { STEPS } from "./steps";
import { isFirstStart, useTour } from "./useTour";

const at = (title: string) => STEPS.findIndex((s) => s.title === title);
const open = (title: string) => act(() => useTour.setState({ step: at(title) }));

describe("Tour", () => {
    beforeEach(() => {
        localStorage.clear();
        useTour.setState({ step: null });
        useAppStore.setState({ view: "effects", activeEffectId: "natural", monitoring: false, aiVoiceOpen: false, isRecording: false, reducedMotion: true });
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        useSettingsStore.getState().patch({ appearance: { layout: "classic" } });
        useSettingsStore.setState({ loaded: true });
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it("opens by itself on the first start only", () => {
        vi.useFakeTimers();
        const first = render(<Tour />);
        act(() => void vi.advanceTimersByTime(2000));
        expect(screen.getByRole("dialog", { name: "Welcome to Vomic" })).toBeTruthy();
        expect(isFirstStart()).toBe(false);
        // Vomic is closed in the middle of the tour.
        first.unmount();
        useTour.setState({ step: null });

        render(<Tour />);
        act(() => void vi.advanceTimersByTime(5000));
        expect(useTour.getState().step).toBeNull();
    });

    it("does not open before a layout has been chosen", () => {
        vi.useFakeTimers();
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        render(<Tour />);
        act(() => void vi.advanceTimersByTime(5000));
        expect(useTour.getState().step).toBeNull();
        act(() => useSettingsStore.getState().patch({ appearance: { layout: "side" } }));
        act(() => void vi.advanceTimersByTime(2000));
        expect(useTour.getState().step).toBe(0);
    });

    it("opens the panel a step is about in the sidebar layout", () => {
        useSettingsStore.getState().patch({ appearance: { layout: "side" } });
        const panel = () => useAppStore.getState().sidePanel;
        useTour.getState().go(at("Effects"));
        expect(panel()).toBe("effects");
        useTour.getState().go(at("Noise filter"));
        expect(panel()).toBe("noise");
        useTour.getState().go(at("AI Voice"));
        render(<Tour />);
        expect(panel()).toBeNull();
        const [todo, done] = STEPS[at("AI Voice")]!.task!;
        expect(screen.getByText(todo)).toBeTruthy();
        act(() => useAppStore.getState().setSidePanel("voice"));
        expect(screen.getByText(done)).toBeTruthy();
    });

    it("closes with Skip", () => {
        render(<Tour />);
        act(() => useTour.getState().start());
        fireEvent.click(screen.getByRole("button", { name: "Skip" }));
        expect(useTour.getState().step).toBeNull();
    });

    it("walks from the first step to the last", async () => {
        render(<Tour />);
        act(() => useTour.getState().start());
        for (const [i, step] of STEPS.entries()) {
            expect(await screen.findByRole("heading", { name: step.title })).toBeTruthy();
            expect(screen.getByRole("img", { name: `Step ${i + 1} of ${STEPS.length}` })).toBeTruthy();
            fireEvent.click(screen.getByRole("button", { name: /^(Start|Next|Done)$/ }));
        }
        expect(useTour.getState().step).toBeNull();
        expect(isFirstStart()).toBe(false);
    });

    it.each<[string, () => void]>([
        ["Effects", () => useAppStore.getState().setActiveEffect("robot")],
        ["Hear yourself", () => useAppStore.getState().setMonitoring(true)],
        ["Noise filter", () => useSettingsStore.getState().patch({ audio: { noiseFilter: true } })],
        ["AI Voice", () => useAppStore.getState().setAiVoiceOpen(true)],
        ["Record", () => {
            useAppStore.getState().setRecording(true);
            useAppStore.getState().setRecording(false);
        }],
    ])("notices when the task of “%s” is done", async (title, act_) => {
        render(<Tour />);
        open(title);
        const [todo, done] = STEPS[at(title)]!.task!;
        expect(await screen.findByText(todo)).toBeTruthy();
        act(act_);
        expect(screen.getByText(done)).toBeTruthy();
    });

    it("waits while another page is open and closes with Escape", () => {
        render(<Tour />);
        open("AI Voice");
        act(() => useAppStore.getState().setView("settings"));
        fireEvent.click(screen.getByRole("button", { name: "Back to the tour" }));
        expect(useAppStore.getState().view).toBe("effects");
        fireEvent.keyDown(window, { key: "Escape" });
        expect(useTour.getState().step).toBeNull();
    });
});
