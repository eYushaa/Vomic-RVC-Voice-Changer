/**
 * The single place that translates store intent into engine + bridge calls.
 *
 * Every control in the shell funnels through here so behaviour is consistent
 * and every capability that needs the Rust side degrades gracefully in the
 * browser build (a clear toast, no dead controls).
 *
 * ## Why the module-level singletons below exist
 *
 * `useAudioController()` is mounted by several components at once (`App`,
 * `EffectsView`, `BottomBar`). Registering a `vomic://recording` listener inside
 * each hook instance meant **three** listeners firing for one backend event —
 * the frontend half of the "saved 3 times" bug. The subscription is now a
 * ref-counted singleton: exactly one native listener exists no matter how many
 * components use the hook.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { getAudioEngine } from "./useAnalysis";
import { bridge, isTauri, subscribe } from "./tauri-bridge";
import { togglePlayback } from "./playback";
import {
    VOMIC_EVENTS,
    type BackendVirtualMicStatus,
    type DeviceList,
    type RecordingEvent,
} from "./types";
import type { VirtualMicStatus } from "@/state/useAppStore";
import type { WebAudioEngine } from "./engine";
import type { UnlistenFn } from "./tauri-bridge";
import { resolveEffectChain, resolveEffectDefinition } from "@/core/effects/resolve";

export interface AudioController {
    /** Start capture (idempotent). */
    ensureStarted: () => Promise<void>;
    /** Restart capture so new sample-rate / buffer / device settings apply live. */
    restart: () => Promise<void>;
    stop: () => Promise<void>;
    refreshDevices: () => Promise<DeviceList | null>;
    /** Switch the input device: updates the store + restarts capture. */
    selectInputDevice: (id: string | null) => Promise<void>;
    /** Switch the output device: updates the store + restarts capture. */
    selectOutputDevice: (id: string | null) => Promise<void>;
    toggleMute: () => void;
    toggleMonitoring: () => void;
    setMonitoringVolume: (volume: number) => void;
    toggleRecord: () => Promise<void>;
    pauseRecord: () => void;
    recordButton: () => Promise<void>;
    playLastRecording: () => void;
}

/* ------------------------------------------------------------------------ */
/* Shared recording-event subscription (ref-counted, one native listener).   */
/* ------------------------------------------------------------------------ */

let recordingSub: Promise<UnlistenFn> | null = null;
let recordingRefs = 0;

export function mapVirtualMicStatus(st: BackendVirtualMicStatus): VirtualMicStatus {
    if (st === "disabled") return "off";
    if (typeof st === "object" && st !== null && "active" in st) return "live";
    return "error";
}

export async function syncEngineStatus(): Promise<BackendVirtualMicStatus | null> {
    if (!isTauri()) return null;
    try {
        const st = await bridge.engineStatus();
        const app = useAppStore.getState();
        if (Number.isFinite(st.latencyMs)) {
            app.setLatencyMs(st.latencyMs);
        }
        app.setVirtualMic(mapVirtualMicStatus(st.virtualMic));
        return st.virtualMic;
    } catch {
        return null;
    }
}

function handleRecordingEvent(payload: RecordingEvent) {
    const app = useAppStore.getState();
    app.setElapsedMs(payload.durationMs);
    if (payload.state === "recording") app.setRecording(true);
    else if (payload.state === "paused") app.setPaused(true);
    else if (payload.state === "stopped") {
        app.setRecording(false);
        // The stop command's return value is the single source of truth for the
        // library; only adopt meta from the event if it is actually present.
        if (payload.meta) useLibraryStore.getState().addRecording(payload.meta);
    }
}

function acquireRecordingSubscription(): () => void {
    recordingRefs += 1;
    if (!recordingSub) {
        recordingSub = subscribe(VOMIC_EVENTS.recording, handleRecordingEvent).catch(
            () => (() => undefined) as UnlistenFn,
        );
    }
    let released = false;
    return () => {
        if (released) return;
        released = true;
        recordingRefs -= 1;
        if (recordingRefs <= 0) {
            recordingRefs = 0;
            const pendingRec = recordingSub;
            recordingSub = null;
            void pendingRec?.then((unsub) => unsub());
        }
    };
}

/** Test-only: drop the shared subscription so suites start clean. */
export function __resetRecordingSubscription(): void {
    const pendingRec = recordingSub;
    recordingSub = null;
    recordingRefs = 0;
    void pendingRec?.then((unsub) => unsub());
}

/* ------------------------------------------------------------------------ */
/* Start serialisation — a single in-flight start shared by all consumers.   */
/* ------------------------------------------------------------------------ */

let startInFlight: Promise<void> | null = null;
/** Guards against a double-click issuing two `start_recording` calls. */
let recordBusy = false;
/** Deduplicates effect-swap IPC calls across the multiple mounted hooks. */
let lastPushedEffectId: string | null = null;

function pushActiveEffectToBridge(force = false): void {
    if (!isTauri()) return;
    const app = useAppStore.getState();
    const effect = resolveEffectDefinition(app.activeEffectId);
    if (!effect) return;
    if (!force && lastPushedEffectId === effect.id) return;
    lastPushedEffectId = effect.id;
    const chain = resolveEffectChain(
        effect,
        app.effectParams[effect.id],
        app.effectModules[effect.id],
    );
    const intensity = app.effectIntensity[effect.id] ?? effect.intensity;
    void bridge.setEffect(effect.id, chain, intensity).catch(() => undefined);
}

/** Tauri rejects with plain strings/objects, not Error — surface the real reason. */
function describeStartError(err: unknown): string {
    const detail =
        err instanceof Error
            ? err.message
            : typeof err === "string"
              ? err
              : err && typeof err === "object" && "message" in err
                ? String((err as { message: unknown }).message)
                : "";
    return detail ? `Could not start the microphone: ${detail}` : "Could not start the microphone.";
}

export function useAudioController(): AudioController {
    const pushToast = useAppStore((s) => s.pushToast);
    const mountId = useRef<number | null>(null);

    // Reflect mute into the engine so the visualisers go dark.
    const muted = useAppStore((s) => s.muted);
    useEffect(() => {
        const engine = getAudioEngine();
        if (engine.kind === "webaudio") (engine as WebAudioEngine).setMuted(muted);
        if (isTauri()) void bridge.setMute(muted).catch(() => undefined);
    }, [muted]);

    // One shared listener for recording state (see module header).
    useEffect(() => {
        if (mountId.current !== null) return;
        const release = acquireRecordingSubscription();
        mountId.current = 1;
        return () => {
            mountId.current = null;
            release();
        };
    }, []);

    // Live timer while recording (UI-side; backend also pushes).
    const isRecording = useAppStore((s) => s.isRecording);
    const isPaused = useAppStore((s) => s.isPaused);
    useEffect(() => {
        if (!isRecording || isPaused) return;
        const start = performance.now();
        const base = useAppStore.getState().elapsedMs;
        const id = window.setInterval(() => {
            useAppStore.getState().setElapsedMs(base + (performance.now() - start));
        }, 100);
        return () => window.clearInterval(id);
    }, [isRecording, isPaused]);

    const ensureStarted = useCallback(async () => {
        const engine = getAudioEngine();
        if (engine.isRunning()) return;
        if (startInFlight) return startInFlight;
        startInFlight = (async () => {
            try {
                const settings = useSettingsStore.getState().settings;
                await engine.start({
                    inputId: settings.audio.inputDeviceId,
                    outputId: settings.audio.outputDeviceId,
                    sampleRate: settings.audio.sampleRate,
                    bufferFrames: settings.audio.bufferFrames,
                    gain: { input: settings.audio.inputGain, output: settings.audio.outputGain },
                });
                pushActiveEffectToBridge(true);
                void syncEngineStatus();
            } catch (err) {
                pushToast({
                    kind: "error",
                    message: describeStartError(err),
                });
            } finally {
                startInFlight = null;
            }
        })();
        return startInFlight;
    }, [pushToast]);

    const stop = useCallback(async () => {
        await getAudioEngine().stop().catch(() => undefined);
    }, []);

    const restart = useCallback(async () => {
        if (startInFlight) {
            await startInFlight.catch(() => undefined);
        }
        await getAudioEngine().stop().catch(() => undefined);
        await ensureStarted();
    }, [ensureStarted]);

    const refreshDevices = useCallback(async () => {
        try {
            const list = await getAudioEngine().listDevices();
            if (list) {
                const app = useAppStore.getState();
                if (list.inputs[0] && !app.inputDeviceId) app.setInputDevice(list.inputs[0].id);
                if (list.outputs[0] && !app.outputDeviceId) app.setOutputDevice(list.outputs[0].id);
            }
            return list;
        } catch {
            return null;
        }
    }, []);

    /** Persist the choice, then restart the engine so it takes effect live. */
    const switchDevice = useCallback(
        async (kind: "input" | "output", id: string | null) => {
            const app = useAppStore.getState();
            if (kind === "input") app.setInputDevice(id);
            else app.setOutputDevice(id);

            const settings = useSettingsStore.getState();
            settings.patch(
                kind === "input"
                    ? { audio: { inputDeviceId: id } }
                    : { audio: { outputDeviceId: id } },
            );

            app.setDeviceSwitching(true);
            try {
                // Native: restart streams on the new endpoint. Browser: restart
                // getUserMedia so the analyser follows the selection.
                await getAudioEngine().stop().catch(() => undefined);
                await ensureStarted();
            } catch (err) {
                pushToast({
                    kind: "error",
                    message: err instanceof Error ? err.message : "Could not switch device.",
                });
            } finally {
                useAppStore.getState().setDeviceSwitching(false);
            }
        },
        [ensureStarted, pushToast],
    );

    const selectInputDevice = useCallback(
        (id: string | null) => switchDevice("input", id),
        [switchDevice],
    );
    const selectOutputDevice = useCallback(
        async (id: string | null) => {
            await switchDevice("output", id);
            // A virtual cable always gets the voice; speakers only on request.
            const vm = await syncEngineStatus();
            if (vm === "disabled" && !useAppStore.getState().monitoring) {
                pushToast({
                    kind: "info",
                    message: "Monitoring is off. Press the headphones button to hear your voice on this device.",
                });
            }
        },
        [switchDevice, pushToast],
    );

    const toggleMute = useCallback(() => {
        useAppStore.getState().toggleMute();
    }, []);

    const toggleMonitoring = useCallback(() => {
        const app = useAppStore.getState();
        const next = !app.monitoring;
        app.setMonitoring(next);
        useSettingsStore.getState().patch({ audio: { monitoring: next } });
        if (isTauri()) {
            void bridge
                .setMonitoring(next, app.monitoringVolume)
                .catch(() => pushToast({ kind: "error", message: "Monitoring is handled by the audio backend." }));
        } else {
            pushToast({ kind: "info", message: "Monitoring requires the native audio backend." });
        }
    }, [pushToast]);

    const setMonitoringVolume = useCallback((volume: number) => {
        const clamped = Math.max(0, Math.min(1, volume));
        const app = useAppStore.getState();
        app.setMonitoringVolume(clamped);
        useSettingsStore.getState().patch({ audio: { monitoringVolume: clamped } });
        if (isTauri()) {
            void bridge.setMonitoring(app.monitoring, clamped).catch(() => undefined);
        }
    }, []);

    const recordButton = useCallback(async () => {
        const app = useAppStore.getState();
        const settings = useSettingsStore.getState().settings;

        if (!isTauri()) {
            pushToast({ kind: "info", message: "Recording uses the native audio backend." });
            return;
        }
        // A rapid double-click must not spawn a second take.
        if (recordBusy) return;
        recordBusy = true;

        try {
            if (app.isRecording) {
                // Flip UI state optimistically so Stop responds in <5 ms while peaks finalize.
                app.setRecording(false);
                try {
                    const meta = await bridge.stopRecording();
                    if (meta) useLibraryStore.getState().addRecording(meta);
                    pushToast({ kind: "success", message: "Recording saved." });
                } catch (err) {
                    app.setRecording(true);
                    throw err;
                }
                return;
            }

            // Capture must be live before we ask the backend to record, otherwise
            // no frames ever reach the writer.
            await ensureStarted();

            await bridge.startRecording({
                source: settings.recording.keepOriginal
                    ? "both"
                    : settings.recording.recordProcessed
                        ? "processed"
                        : "original",
                format: settings.recording.format,
                bitDepth: settings.recording.bitDepth,
                sampleRate: settings.recording.sampleRate,
                filenameTemplate: settings.recording.filenameTemplate,
                directory: settings.recording.directory,
            });
            app.setRecording(true);
        } catch (err) {
            // Surface the real backend message instead of a generic failure.
            const message =
                err instanceof Error
                    ? err.message
                    : typeof err === "string"
                        ? err
                        : app.isRecording
                            ? "Could not stop recording."
                            : "Could not start recording.";
            pushToast({ kind: "error", message });
            // Keep UI state truthful if the native call failed outright.
            if (!app.isRecording) app.setRecording(false);
        } finally {
            recordBusy = false;
        }
    }, [ensureStarted, pushToast]);

    const toggleRecord = recordButton;

    const pauseRecord = useCallback(() => {
        const app = useAppStore.getState();
        if (!app.isRecording) return;
        if (!isTauri()) return;
        const next = !app.isPaused;
        app.setPaused(next);
        void (next ? bridge.pauseRecording() : bridge.resumeRecording()).catch((err) => {
            useAppStore.getState().pushToast({
                kind: "error",
                message: err instanceof Error ? err.message : "Could not change pause state.",
            });
        });
    }, []);

    const playLastRecording = useCallback(() => {
        const recordings = useLibraryStore.getState().recordings;
        const last = recordings[0];
        if (!last) {
            pushToast({ kind: "info", message: "No recordings yet." });
            return;
        }
        void togglePlayback(last);
    }, [pushToast]);

    // Push the active effect only when the selected effect id changes; live
    // intensity/param drags use dedicated lightweight bridge calls without
    // rebuilding or crossfading the chain.
    const activeEffectId = useAppStore((s) => s.activeEffectId);
    useEffect(() => {
        pushActiveEffectToBridge(false);
    }, [activeEffectId]);

    // The same object as long as nothing in it changes: components use it as an
    // effect dependency.
    return useMemo(
        () => ({
            ensureStarted,
            restart,
            stop,
            refreshDevices,
            selectInputDevice,
            selectOutputDevice,
            toggleMute,
            toggleMonitoring,
            setMonitoringVolume,
            toggleRecord,
            pauseRecord,
            recordButton,
            playLastRecording,
        }),
        [
            ensureStarted,
            restart,
            stop,
            refreshDevices,
            selectInputDevice,
            selectOutputDevice,
            toggleMute,
            toggleMonitoring,
            setMonitoringVolume,
            toggleRecord,
            pauseRecord,
            recordButton,
            playLastRecording,
        ],
    );
}
