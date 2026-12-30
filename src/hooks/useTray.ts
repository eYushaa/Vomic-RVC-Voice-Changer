import { useEffect } from "react";
import { switchVoice } from "@/components/rvc/useRvc";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS } from "@/core/audio/types";
import { t, useLanguage } from "@/i18n";
import { describeError } from "@/lib/errors";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { needsSetup, useSetupStore } from "@/state/useSetupStore";

/** The menu of the icon next to the clock: its words, its tick, and what is chosen there. */
export function useTray(): void {
    const language = useLanguage((s) => s.language);
    const on = useSettingsStore((s) => s.settings.ai.rvcEnabled);
    const setup = useSetupStore(needsSetup);
    const voices = useLibraryStore((s) => s.models.length > 0);
    const usable = voices && !setup;

    useEffect(() => {
        if (!isTauri()) return;
        const texts = { open: t("tray.open"), voice: t("ai.title"), settings: t("nav.settings"), quit: t("tray.quit") };
        void bridge.setTray(texts, usable ? on : null).catch(() => undefined);
    }, [language, on, usable]);

    useEffect(() => {
        const events = subscribe(VOMIC_EVENTS.tray, (chosen) => {
            if (chosen === "settings") useAppStore.getState().setView("settings");
            else {
                void switchVoice(!useSettingsStore.getState().settings.ai.rvcEnabled).catch((err) =>
                    useAppStore.getState().pushToast({ kind: "error", message: describeError(err) }),
                );
            }
        });
        return () => void events.then((off) => off());
    }, []);
}
