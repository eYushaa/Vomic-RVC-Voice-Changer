import type { ComponentType } from "react";
import { addPainter, loudness } from "@/core/audio/frames";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { useAppStore } from "@/state/useAppStore";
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
        title: "Welcome to Vomic",
        text: "Your voice in, any voice out. Try it yourself, it takes a minute.",
        Scene: WelcomeScene,
    },
    {
        title: "Your microphone",
        text: "Choose the one you speak into.",
        Scene: MicScene,
        target: "microphone",
        task: ["Say something", "Heard you"],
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
        title: "Effects",
        text: "Scroll through and click one. It works right away.",
        Scene: EffectScene,
        target: "effects",
        task: ["Choose an effect", "Your voice has changed"],
        watch: (done) => {
            const before = useAppStore.getState().activeEffectId;
            return when(useAppStore, (s) => s.activeEffectId !== before)(done);
        },
    },
    {
        title: "Hear yourself",
        text: "Put headphones on, then switch on monitoring.",
        Scene: MonitorScene,
        target: "monitoring",
        task: ["Click the headphones", "This is how you sound"],
        watch: when(useAppStore, (s) => s.monitoring),
    },
    {
        title: "Noise filter",
        text: "Removes fans, keys and room noise.",
        Scene: NoiseScene,
        target: "noise",
        task: ["Switch it on", "Only your voice is left"],
        watch: when(useSettingsStore, (s) => s.settings.audio.noiseFilter),
    },
    {
        title: "AI Voice",
        text: "Speak as someone else, live. Works with any RVC voice (.pth).",
        Scene: AiScene,
        target: "ai-voice",
        task: ["Open the card", "Add a voice here"],
        watch: when(useAppStore, (s) => s.aiVoiceOpen),
    },
    {
        title: "Discord and games",
        text: "Send your voice to CABLE Input. In the other app, choose CABLE Output as microphone.",
        Scene: OutputScene,
        target: "output",
        task: ["Choose CABLE Input", "Others hear your new voice"],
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
        title: "Record",
        text: "Click to start, click again to stop.",
        Scene: RecordScene,
        target: "record",
        task: ["Record a short take", "Saved under Recordings"],
        watch: (done) => {
            let recording = useAppStore.getState().isRecording;
            return useAppStore.subscribe((s) => {
                if (recording && !s.isRecording) done();
                recording = s.isRecording;
            });
        },
    },
    {
        title: "You're all set",
        text: "You can take this tour again from Settings, under Appearance.",
        Scene: FinishScene,
    },
];
