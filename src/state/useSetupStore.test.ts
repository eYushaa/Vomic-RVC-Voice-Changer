import { beforeEach, expect, it, vi } from "vitest";
import type { SetupPlan } from "@/core/audio/types";

const mocks = vi.hoisted(() => ({
    rvcSetupPlan: vi.fn(),
    rvcSetupStart: vi.fn(),
    rvcSetupCancel: vi.fn(async () => undefined),
    putSettings: vi.fn(async () => undefined),
    emit: (_: unknown) => undefined as void,
}));
vi.mock("@/core/audio/tauri-bridge", () => ({
    isTauri: () => true,
    subscribe: async (_: string, handler: (p: unknown) => void) => {
        mocks.emit = handler;
        return () => undefined;
    },
    bridge: mocks,
}));

import { needsSetup, useSetupStore } from "./useSetupStore";
import { useSettingsStore } from "./useSettingsStore";

const store = () => useSetupStore.getState();

beforeEach(async () => {
    mocks.rvcSetupPlan.mockResolvedValue({ ready: false } as SetupPlan);
    useSetupStore.setState({ plan: null, error: null });
    await store().check();
});

it("shows progress, then uses the new interpreter instead of the chosen one", async () => {
    useSettingsStore.getState().patch({ ai: { pythonPath: "C:/old/python.exe" } });
    expect(needsSetup(store())).toBe(true);
    let finish = () => undefined as void;
    mocks.rvcSetupStart.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const running = store().start();
    await vi.waitFor(() => expect(mocks.rvcSetupStart).toHaveBeenCalled());
    mocks.emit({ progress: 0.4, message: "Downloading" });
    expect(store()).toMatchObject({ running: true, progress: { progress: 0.4 } });

    mocks.rvcSetupPlan.mockResolvedValue({ ready: true } as SetupPlan);
    finish();
    await running;
    expect(needsSetup(store())).toBe(false);
    expect(useSettingsStore.getState().settings.ai.pythonPath).toBeNull();
});

it("keeps the reason of a failure, but cancelling is not one", async () => {
    mocks.rvcSetupStart.mockRejectedValue({ kind: "Rvc", message: "no room" });
    await store().start();
    expect(store()).toMatchObject({ running: false, error: "no room" });

    mocks.rvcSetupStart.mockImplementation(async () => {
        store().cancel();
        throw { message: "set-up cancelled" };
    });
    await store().start();
    expect(store().error).toBeNull();
    expect(needsSetup(store())).toBe(true);
});
