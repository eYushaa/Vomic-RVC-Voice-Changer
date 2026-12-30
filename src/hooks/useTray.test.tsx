import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RvcModel } from "@/core/effects/types";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";

const mocks = vi.hoisted(() => ({
    choose: (_item: string): void => undefined,
    setTray: vi.fn(async (_texts: object, _voice: boolean | null) => undefined),
    rvcSetEnabled: vi.fn(async (_on: boolean) => undefined),
    rvcLoadModel: vi.fn(async (_id: string): Promise<void> => undefined),
}));
vi.mock("@/core/audio/tauri-bridge", () => ({
    isTauri: () => true,
    subscribe: async (_name: string, on: (item: string) => void) => {
        mocks.choose = on;
        return () => undefined;
    },
    bridge: { ...mocks, putSettings: async () => undefined },
}));

import { setLanguage } from "@/i18n";
import { useTray } from "./useTray";

const Tray = () => {
    useTray();
    return null;
};
const voice = (id: string) => ({ id, name: id, loaded: false }) as RvcModel;

beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.getState().replace(DEFAULT_SETTINGS);
    useLibraryStore.setState({ models: [voice("a"), voice("b")] });
    useAppStore.setState({ view: "effects", toasts: [] });
});
afterEach(() => {
    cleanup();
    setLanguage("en");
});

it("switches the AI voice from the icon next to the clock, with the voice used last", async () => {
    useSettingsStore.getState().patch({ ai: { rvcModelId: "b" } });
    render(<Tray />);
    expect(mocks.setTray).toHaveBeenLastCalledWith({ open: "Open Vomic", voice: "AI Voice", settings: "Settings", quit: "Quit" }, false);

    await act(async () => mocks.choose("voice"));
    expect(mocks.rvcSetEnabled).toHaveBeenLastCalledWith(true);
    expect(mocks.rvcLoadModel).toHaveBeenCalledWith("b");
    expect(mocks.setTray.mock.lastCall?.[1]).toBe(true);

    await act(async () => mocks.choose("voice"));
    expect(mocks.rvcSetEnabled).toHaveBeenLastCalledWith(false);
    expect(mocks.rvcLoadModel).toHaveBeenCalledTimes(1);
    expect(mocks.setTray.mock.lastCall?.[1]).toBe(false);
});

it("says why when the voice cannot be loaded", async () => {
    mocks.rvcLoadModel.mockRejectedValueOnce({ message: "broken" });
    render(<Tray />);
    await act(async () => mocks.choose("voice"));
    expect(useAppStore.getState().toasts.map((toast) => toast.message)).toEqual(["broken"]);
});

it("opens the settings, speaks the language of the app, and has nothing to switch without a voice", async () => {
    useLibraryStore.setState({ models: [] });
    render(<Tray />);
    expect(mocks.setTray.mock.lastCall?.[1]).toBeNull();
    await act(async () => mocks.choose("settings"));
    expect(useAppStore.getState().view).toBe("settings");
    act(() => setLanguage("de"));
    expect(mocks.setTray.mock.lastCall?.[0]).toMatchObject({ settings: "Einstellungen" });
});
