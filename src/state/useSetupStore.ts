/**
 * The one-time set-up of the AI voice engine (Python and PyTorch). It runs in
 * the backend for minutes, so its state lives here and not in a component:
 * the AI Voice card and the settings show the same set-up, open or closed.
 */

import { create } from "zustand";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS, type SetupPlan, type SetupProgress } from "@/core/audio/types";
import { useSettingsStore } from "./useSettingsStore";

interface SetupState {
    plan: SetupPlan | null;
    running: boolean;
    progress: SetupProgress | null;
    error: string | null;
    check: () => Promise<void>;
    start: () => Promise<void>;
    cancel: () => void;
}

const words = (err: unknown): string =>
    err && typeof err === "object" && "message" in err ? String(err.message) : String(err);

let cancelled = false;

export const useSetupStore = create<SetupState>((set, get) => ({
    plan: null,
    running: false,
    progress: null,
    error: null,

    check: async () => {
        if (!isTauri()) return;
        const plan = await bridge.rvcSetupPlan().catch(() => null);
        if (plan) set({ plan });
    },

    start: async () => {
        if (get().running) return;
        cancelled = false;
        set({ running: true, error: null, progress: null });
        const off = await subscribe(VOMIC_EVENTS.setup, (progress) => set({ progress }));
        try {
            await bridge.rvcSetupStart();
            // An interpreter chosen by hand would still win over the new one.
            const settings = useSettingsStore.getState();
            if (settings.settings.ai.pythonPath) {
                settings.patch({ ai: { pythonPath: null } });
                await settings.save();
            }
        } catch (err) {
            if (!cancelled) set({ error: words(err) });
        } finally {
            off();
            await get().check();
            set({ running: false, progress: null });
        }
    },

    cancel: () => {
        cancelled = true;
        void bridge.rvcSetupCancel().catch(() => undefined);
    },
}));

/** Whether AI voices cannot run before the set-up is done. */
export const needsSetup = (s: SetupState): boolean => s.running || (s.plan !== null && !s.plan.ready);
