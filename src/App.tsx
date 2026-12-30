import { Fragment, useEffect, useLayoutEffect, useMemo } from "react";
import { setLanguage, useLanguage } from "@/i18n";
import { Calm } from "@/design/Calm";
import { AppShell } from "@/components/shell";
import { EffectsView } from "@/components/effects/EffectsView";
import { RecordingsView } from "@/components/recordings/RecordingsView";
import { TakeFlight } from "@/components/recordings/TakeFlight";
import { VoiceLabView } from "@/components/voicelab/VoiceLabView";
import { DiscoverView } from "@/components/discover/DiscoverView";
import { SettingsView } from "@/components/settings/SettingsView";
import { Tour } from "@/components/tour/Tour";
import { LayoutChooser } from "@/components/shell/LayoutChooser";
import { StarNotice } from "@/components/shell/StarNotice";
import { StartupSplash } from "@/components/shell/StartupSplash";
import { Toaster } from "@/components/ui";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useHotkeys } from "@/hooks/useHotkeys";
import { useTray } from "@/hooks/useTray";
import { syncEngineStatus, useAudioController } from "@/core/audio/useAudioController";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS } from "@/core/audio/types";
import { loadRvcModel, preferredModel } from "@/components/rvc/useRvc";
import { useRemote } from "@/core/remote";
import { extras } from "@/core/extras";
import { allEffects, getEffect } from "@/core/effects/catalog";

export default function App() {
    const view = useAppStore((s) => s.view);
    const controller = useAudioController();
    const language = useLanguage((s) => s.language);
    const chosenLanguage = useSettingsStore((s) => (s.loaded ? s.settings.appearance.language : "system"));

    useLayoutEffect(() => setLanguage(chosenLanguage), [chosenLanguage]);
    useTray();
    useRemote(controller);

    // Hydrate persisted settings + RVC model library once on mount, then push to engine.
    useEffect(() => {
        let active = true;
        let offPerf: (() => void) | null = null;
        if (isTauri()) {
            void subscribe(VOMIC_EVENTS.perf, (perf) => {
                if (!active) return;
                const app = useAppStore.getState();
                if (Number.isFinite(perf.latencyMs)) app.setLatencyMs(perf.latencyMs);
                app.setConvertMs(perf.inferenceMs);
            }).then((u) => {
                if (active) offPerf = u;
                else u();
            });
        }
        void (async () => {
            await useSettingsStore.getState().load();
            if (!active) return;
            const s = useSettingsStore.getState().settings;
            const app = useAppStore.getState();
            app.setTheme(s.appearance.theme);
            app.setReducedMotion(s.appearance.reducedMotion);
            app.setInterfaceScale(s.appearance.interfaceScale);
            app.setVisualizationSensitivity(s.appearance.visualizationSensitivity);
            app.setInputDevice(s.audio.inputDeviceId);
            app.setOutputDevice(s.audio.outputDeviceId);
            app.setMonitoring(s.audio.monitoring);
            app.setMonitoringVolume(s.audio.monitoringVolume);
            app.setInputGain(s.audio.inputGain);
            app.setOutputGain(s.audio.outputGain);

            if (!isTauri()) return;
            void bridge.setGain(s.audio.inputGain, s.audio.outputGain).catch(() => undefined);
            void bridge.setMonitoring(s.audio.monitoring, s.audio.monitoringVolume).catch(() => undefined);
            void bridge.setOutputFormat(s.recording.format, s.recording.bitDepth, s.recording.sampleRate).catch(() => undefined);
            void bridge.rvcUpdateSettings(s.ai.rvc).catch(() => undefined);
            void syncEngineStatus();
            void bridge
                .listRecordings()
                .then((list) => active && useLibraryStore.getState().setRecordings(list))
                .catch(() => undefined);

            const models = await bridge.rvcListModels().catch(() => []);
            if (!active) return;
            useLibraryStore.getState().setModels(models);

            const target = preferredModel(models);
            if (target && (s.ai.rvcEnabled || s.ai.autoLoadModel)) {
                void loadRvcModel(target.id).catch(() => undefined);
            }
        })();
        return () => {
            active = false;
            offPerf?.();
        };
    }, []);

    // Seed one favourite so the Favorites filter has content on first run,
    // without inventing any processing behaviour.
    useMemo(() => {
        const lib = useLibraryStore.getState();
        if (lib.favorites.length === 0 && getEffect("natural")) {
            lib.toggleFavorite("natural");
        }
    }, []);

    const hotkeyActions = useMemo(
        () => ({
            toggleMute: controller.toggleMute,
            toggleRecord: () => void controller.recordButton(),
            pauseRecord: controller.pauseRecord,
            toggleMonitor: controller.toggleMonitoring,
            cycleEffect: (dir: 1 | -1) => {
                const app = useAppStore.getState();
                const idx = allEffects.findIndex((e) => e.id === app.activeEffectId);
                const next = allEffects[(((idx < 0 ? 0 : idx) + dir) % allEffects.length + allEffects.length) % allEffects.length];
                if (next) app.setActiveEffect(next.id);
            },
            pushToTalkStart: () => {
                const app = useAppStore.getState();
                if (app.muted) app.toggleMute();
            },
            pushToTalkEnd: () => {
                const app = useAppStore.getState();
                if (!app.muted) app.toggleMute();
            },
            openSettings: () => useAppStore.getState().setView("settings"),
        }),
        [controller],
    );

    useHotkeys(hotkeyActions);

    const content = useMemo(() => {
        switch (view) {
            case "recordings":
                return <RecordingsView />;
            case "voicelab":
                return <VoiceLabView />;
            case "discover":
                return <DiscoverView />;
            case "settings":
                return <SettingsView />;
            case "effects":
            default:
                return <EffectsView />;
        }
    }, [view]);

    return (
        <Calm kind="pages">
            {/* Another language draws all of it anew, so nothing keeps its old words. */}
            <Fragment key={language}>
                <AppShell view={content} viewKey={view} />
                <Tour />
                <LayoutChooser />
                <Toaster />
                <StarNotice />
                <TakeFlight />
                {extras.Overlay && <extras.Overlay />}
            </Fragment>
            <StartupSplash />
        </Calm>
    );
}
