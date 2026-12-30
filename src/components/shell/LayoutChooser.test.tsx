import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/state/useAppStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { LayoutChooser } from "./LayoutChooser";

const later = () => act(() => void vi.advanceTimersByTime(2_000));
const layout = () => useSettingsStore.getState().settings.appearance.layout;

describe("LayoutChooser", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        useAppStore.setState({ view: "settings", reducedMotion: true });
        useSettingsStore.getState().replace(DEFAULT_SETTINGS);
        useSettingsStore.setState({ loaded: true });
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        useSettingsStore.setState({ loaded: false });
    });

    it.each([["Classic", "classic"], ["Sidebar", "side"]])("asks until “%s” is chosen", (name, value) => {
        render(<LayoutChooser />);
        expect(screen.queryByRole("dialog")).toBeNull();
        later();
        fireEvent.keyDown(window, { key: "Escape" });
        fireEvent.click(screen.getByRole("button", { name }));
        expect(layout()).toBe(value);
        expect(useAppStore.getState().view).toBe("effects");

        cleanup();
        render(<LayoutChooser />);
        later();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("waits for the saved settings, which may hold the answer", () => {
        useSettingsStore.setState({ loaded: false });
        render(<LayoutChooser />);
        later();
        expect(screen.queryByRole("dialog")).toBeNull();
        act(() => useSettingsStore.setState({ loaded: true }));
        expect(screen.getByRole("dialog", { name: "Choose your layout" })).toBeTruthy();
    });
});
