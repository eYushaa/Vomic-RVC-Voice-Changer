import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const native = vi.hoisted(() => ({ version: "2.0.2", openUrl: vi.fn(async (_url: string) => undefined) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => native.version }));
vi.mock("@/core/audio/tauri-bridge", () => ({ isTauri: () => true, bridge: { openUrl: native.openUrl } }));

import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { StarNotice } from "./StarNotice";

const choose = (layout: "side" | null) =>
    useSettingsStore.setState({ loaded: true, settings: { ...DEFAULT_SETTINGS, appearance: { ...DEFAULT_SETTINGS.appearance, layout } } });

const REPOSITORY = "https://github.com/eYushaa/Vomic-RVC-Voice-Changer";
/** Starts the app in this version and says whether the notice came. */
async function start(version: string): Promise<boolean> {
    cleanup();
    native.version = version;
    render(<StrictMode><StarNotice /></StrictMode>);
    localStorage.setItem("vomic:tourDone", "true"); // as the tour does once it opens
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    return screen.queryByRole("status") !== null;
}

describe("StarNotice", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        localStorage.clear();
        choose("side");
        native.openUrl.mockClear();
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it("comes once after each update, not after the first installation", async () => {
        expect(await start("2.0.2")).toBe(false);
        expect(await start("2.0.2")).toBe(false);
        expect(await start("2.0.3")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Later" }));
        expect(native.openUrl).not.toHaveBeenCalled();
        expect(await start("2.0.3")).toBe(false);
        expect(await start("2.0.4")).toBe(true);
    });

    it("comes after an update from a version that did not note itself", async () => {
        localStorage.setItem("vomic:tourDone", "true");
        expect(await start("2.0.2")).toBe(true);
    });

    it("waits until a layout has been chosen", async () => {
        localStorage.setItem("vomic:version", '"2.0.1"');
        choose(null);
        expect(await start("2.0.2")).toBe(false);
        act(() => choose("side"));
        await act(() => vi.advanceTimersByTimeAsync(3_000));
        expect(screen.queryByRole("status")).not.toBeNull();
    });

    it("opens the repository and does not ask again", async () => {
        localStorage.setItem("vomic:version", '"2.0.2"');
        expect(await start("2.0.3")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Star" }));
        expect(native.openUrl).toHaveBeenCalledWith(REPOSITORY);
        expect(await start("2.0.4")).toBe(false);
    });
});
