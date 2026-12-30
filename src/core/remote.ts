/**
 * What other programs see and change through the local server
 * (`src-tauri/src/api.rs`, `docs/API.md`).
 *
 * The state of the app lives in the stores here, so the server only passes a
 * change on. It is made the same way a click makes it, and the window follows.
 */

import { useEffect } from "react";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS } from "@/core/audio/types";
import { getAudioEngine } from "@/core/audio/useAnalysis";
import type { AudioController } from "@/core/audio/useAudioController";
import { allEffects } from "@/core/effects/catalog";
import { resolveEffectDefinition } from "@/core/effects/resolve";
import { setNoiseFilter } from "@/components/effects/noiseFilter";
import { errorText } from "@/lib/errors";
import { loadRvcModel, preferredModel, setRvcEnabled, updateRvcSettings } from "@/components/rvc/useRvc";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";

export function remoteState() {
    const app = useAppStore.getState();
    const { audio, ai } = useSettingsStore.getState().settings;
    const effect = resolveEffectDefinition(app.activeEffectId);
    return {
        running: getAudioEngine().isRunning(),
        effect: app.activeEffectId,
        intensity: effect ? app.effectIntensity[effect.id] ?? effect.intensity : 0,
        muted: app.muted,
        monitoring: app.monitoring,
        monitoringVolume: app.monitoringVolume,
        noiseFilter: audio.noiseFilter,
        noiseFilterAmount: audio.noiseFilterAmount,
        aiVoice: ai.rvcEnabled,
        voice: useLibraryStore.getState().models.find((m) => m.loaded)?.id ?? null,
        pitch: ai.rvc.transpose,
        recording: app.isRecording,
        paused: app.isPaused,
        latencyMs: Math.round(app.latencyMs),
    };
}

const remoteEffects = () =>
    [
        ...allEffects.map(({ id, name, description, category }) => ({ id, name, description, category })),
        ...useLibraryStore.getState().presets.map(({ id, name, description }) => ({ id, name, description, category: "custom" })),
    ];

/** The allowed values of everything that can be changed. */
const FIELDS: Record<string, "yes/no" | "id" | [min: number, max: number]> = {
    effect: "id",
    intensity: [0, 1],
    muted: "yes/no",
    monitoring: "yes/no",
    monitoringVolume: [0, 1],
    noiseFilter: "yes/no",
    noiseFilterAmount: [0, 1],
    aiVoice: "yes/no",
    voice: "id",
    pitch: [-24, 24],
    recording: "yes/no",
    paused: "yes/no",
};

interface Change {
    effect?: string;
    intensity?: number;
    muted?: boolean;
    monitoring?: boolean;
    monitoringVolume?: number;
    noiseFilter?: boolean;
    noiseFilterAmount?: number;
    aiVoice?: boolean;
    voice?: string;
    pitch?: number;
    recording?: boolean;
    paused?: boolean;
}

/** Everything is checked first, so that a wrong change changes nothing. */
function check(change: unknown): Change {
    if (!change || typeof change !== "object" || Array.isArray(change)) throw new Error("a JSON object is needed");
    for (const [name, value] of Object.entries(change)) {
        const allowed = Object.hasOwn(FIELDS, name) ? FIELDS[name] : undefined;
        if (!allowed) throw new Error(`"${name}" cannot be changed`);
        if (allowed === "yes/no") {
            if (typeof value !== "boolean") throw new Error(`"${name}" must be true or false`);
        } else if (allowed === "id") {
            if (typeof value !== "string") throw new Error(`"${name}" must be an id`);
        } else if (typeof value !== "number" || !(value >= allowed[0] && value <= allowed[1])) {
            throw new Error(`"${name}" must be a number from ${allowed[0]} to ${allowed[1]}`);
        }
    }
    const known = change as Change;
    if (known.effect !== undefined && !remoteEffects().some((e) => e.id === known.effect)) {
        throw new Error(`there is no effect "${known.effect}"`);
    }
    return known;
}

/** Make a change; throws what is wrong with it. */
export async function applyRemote(
    raw: unknown,
    controller: Pick<AudioController, "toggleMonitoring" | "setMonitoringVolume" | "recordButton" | "pauseRecord">,
): Promise<void> {
    const change = check(raw);
    const app = useAppStore.getState();

    // The slow and doubtful part comes first.
    const library = useLibraryStore.getState();
    const loaded = library.models.find((m) => m.loaded);
    const wanted = change.voice ?? (change.aiVoice && !loaded ? preferredModel(library.models)?.id : undefined);
    if (change.voice !== undefined && !library.models.some((m) => m.id === change.voice)) {
        throw new Error(`there is no voice "${change.voice}"`);
    }
    if (change.aiVoice && !wanted && !loaded) throw new Error("no AI voice has been added yet");
    if (wanted !== undefined && wanted !== loaded?.id) await loadRvcModel(wanted);
    if (change.pitch !== undefined) updateRvcSettings({ transpose: change.pitch });
    if (change.aiVoice !== undefined) setRvcEnabled(change.aiVoice);

    const effect = change.effect ?? app.activeEffectId;
    if (change.intensity !== undefined && effect) {
        app.setEffectIntensity(effect, change.intensity);
        if (effect === app.activeEffectId) await bridge.setEffectIntensity(change.intensity);
    }
    if (change.effect !== undefined) app.setActiveEffect(change.effect);

    if (change.muted !== undefined && change.muted !== useAppStore.getState().muted) app.toggleMute();
    if (change.monitoringVolume !== undefined) controller.setMonitoringVolume(change.monitoringVolume);
    if (change.monitoring !== undefined && change.monitoring !== useAppStore.getState().monitoring) {
        controller.toggleMonitoring();
    }
    if (change.noiseFilter !== undefined || change.noiseFilterAmount !== undefined) {
        setNoiseFilter({ on: change.noiseFilter, amount: change.noiseFilterAmount });
    }

    if (change.recording !== undefined && change.recording !== useAppStore.getState().isRecording) {
        await controller.recordButton();
        if (useAppStore.getState().isRecording !== change.recording) {
            throw new Error(change.recording ? "the recording could not be started" : "the recording could not be ended");
        }
    }
    if (change.paused !== undefined && change.paused !== useAppStore.getState().isPaused) {
        if (!useAppStore.getState().isRecording) throw new Error("nothing is being recorded");
        controller.pauseRecord();
    }
}

/** Keeps the server informed and makes the changes it passes on. */
export function useRemote(controller: AudioController): void {
    const enabled = useSettingsStore((s) => s.settings.server.enabled);
    useEffect(() => {
        if (!enabled || !isTauri()) return;
        let last = "";
        let sent = Promise.resolve();
        const publish = () => {
            const now = remoteState();
            const effects = remoteEffects();
            const text = JSON.stringify([now, effects]);
            if (text !== last) {
                last = text;
                sent = bridge.apiPublish(now, effects).catch(() => {
                    last = "";
                });
            }
            return sent;
        };
        void publish();
        const stores = [useAppStore, useSettingsStore, useLibraryStore].map((s) => s.subscribe(() => void publish()));
        const events = subscribe(VOMIC_EVENTS.api, ({ id, change }) => {
            void applyRemote(change, controller)
                .then(() => null, errorText)
                // Whoever asked gets the new state with the answer.
                .then(async (error) => {
                    await publish();
                    await bridge.apiReply(id, error);
                })
                .catch(() => undefined);
        });
        return () => {
            stores.forEach((off) => off());
            void events.then((off) => off());
        };
    }, [enabled, controller]);
}
