import { create } from "zustand";
import { storage } from "@/state/persist";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { STEPS } from "./steps";

const DONE = "tourDone";

interface TourState {
    /** Index of the step on screen; null while the tour is closed. */
    step: number | null;
    start: () => void;
    go: (step: number) => void;
    close: () => void;
}

export const useTour = create<TourState>((set) => ({
    step: null,
    start: () => {
        // Seen once is enough: it does not open by itself again, finished or not.
        storage.set(DONE, true);
        useAppStore.getState().setView("effects");
        useTour.getState().go(0);
    },
    go: (step) => {
        const { panel } = STEPS[step] ?? {};
        if (useSettingsStore.getState().settings.appearance.layout === "side") {
            if (panel !== undefined) useAppStore.getState().setSidePanel(panel);
        } else {
            // Opened for its own step only: it would hide the rest.
            useAppStore.getState().setAiVoiceOpen(false);
        }
        set({ step });
    },
    close: () => set({ step: null }),
}));

export const isFirstStart = (): boolean => !storage.get(DONE, false);
