import type { ComponentType } from "react";
import { t } from "@/i18n";
import { addPainter, loudness } from "@/core/audio/frames";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { useAppStore, type SidePanel } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import {
    AiScene, EffectScene, FinishScene, MicScene, MonitorScene, NoiseScene, OutputScene, RecordScene, WelcomeScene,
} from "./scenes";

export interface TourStep {
    title: string;
    text: string;
    Scene: ComponentType;
    /** `data-tour` of the control the step is about. */
    target?: string;
    /** What the "Sidebar" layout has open for this step; null for nothing. */
    panel?: SidePanel | null;
    /** What to do, and what it says once that is done. */
    task?: [todo: string, done: string];
    /** Calls `done` as soon as the task is done. Returns how to stop watching. */
    watch?: (done: () => void) => () => void;
}

/** Done as soon as `test` holds, now or later. */
function when<S>(store: { getState: () => S; subscribe: (l: (s: S) => void) => () => void }, test: (s: S) => boolean) {
    return (done: () => void) => {
        if (test(store.getState())) done();
        return store.subscribe((s) => test(s) && done());
    };
}

/** The virtual cable that carries the voice into other programs. */
export const isCable = (name: string) => /cable.*input/i.test(name);

export const STEPS: TourStep[] = [
    {
        get title() { return t("tour.welcome"); },
        get text() { return t("tour.welcome.text"); },
        Scene: WelcomeScene,
    },
    {
        get title() { return t("tour.microphone"); },
        get text() { return t("tour.microphone.text"); },
        Scene: MicScene,
        target: "microphone",
        get task(): [string, string] { return [t("tour.microphone.task"), t("tour.microphone.done")]; },
        watch: (done) => {
            let spoken = 0;
            return addPainter((snap, dt) => {
                if (loudness(snap.rms) > 0.3) spoken += dt;
                if (spoken > 350) done();
                return false;
            });
        },
    },
    {
        get title() { return t("tour.effects"); },
        get text() { return t("tour.effects.text"); },
        Scene: EffectScene,
        target: "effects",
        panel: "effects",
        get task(): [string, string] { return [t("tour.effects.task"), t("tour.effects.done")]; },
        watch: (done) => {
            const before = useAppStore.getState().activeEffectId;
            return when(useAppStore, (s) => s.activeEffectId !== before)(done);
        },
    },
    {
        get title() { return t("tour.monitoring"); },
        get text() { return t("tour.monitoring.text"); },
        Scene: MonitorScene,
        target: "monitoring",
        get task(): [string, string] { return [t("tour.monitoring.task"), t("tour.monitoring.done")]; },
        watch: when(useAppStore, (s) => s.monitoring),
    },
    {
        get title() { return t("tour.noise"); },
        get text() { return t("tour.noise.text"); },
        Scene: NoiseScene,
        target: "noise",
        panel: "noise",
        get task(): [string, string] { return [t("tour.noise.task"), t("tour.noise.done")]; },
        watch: when(useSettingsStore, (s) => s.settings.audio.noiseFilter),
    },
    {
        get title() { return t("tour.ai"); },
        get text() { return t("tour.ai.text"); },
        Scene: AiScene,
        target: "ai-voice",
        panel: null, // opening it is the task
        get task(): [string, string] { return [t("tour.ai.task"), t("tour.ai.done")]; },
        watch: when(useAppStore, (s) => s.aiVoiceOpen),
    },
    {
        get title() { return t("tour.output"); },
        get text() { return t("tour.output.text"); },
        Scene: OutputScene,
        target: "output",
        get task(): [string, string] { return [t("tour.output.task"), t("tour.output.done")]; },
        watch: (done) => {
            let stop: (() => void) | null = () => undefined;
            const devices = isTauri() ? bridge.listDevices() : Promise.resolve({ outputs: [] });
            void devices
                .then(({ outputs }) => {
                    const cables = outputs.filter((d) => isCable(d.name)).map((d) => d.id);
                    if (stop) stop = when(useAppStore, (s) => cables.includes(s.outputDeviceId ?? ""))(done);
                })
                .catch(() => undefined);
            return () => {
                stop?.();
                stop = null;
            };
        },
    },
    {
        get title() { return t("tour.record"); },
        get text() { return t("tour.record.text"); },
        Scene: RecordScene,
        target: "record",
        get task(): [string, string] { return [t("tour.record.task"), t("tour.record.done")]; },
        watch: (done) => {
            let recording = useAppStore.getState().isRecording;
            return useAppStore.subscribe((s) => {
                if (recording && !s.isRecording) done();
                recording = s.isRecording;
            });
        },
    },
    {
        get title() { return t("tour.finish"); },
        get text() { return t("tour.finish.text"); },
        Scene: FinishScene,
    },
];
