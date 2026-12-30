import { useCallback, useEffect, useState } from "react";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS, type ModelLoadProgress, type RvcSidecarStatus } from "@/core/audio/types";
import type { PerfPreset, RvcModel, RvcSettings, VoiceLook } from "@/core/effects/types";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useSetupStore } from "@/state/useSetupStore";
import { fromEngine, t } from "@/i18n";
import { describeError } from "@/lib/errors";
import { latestOnly } from "@/lib/latest";

const applyRvcSettings = latestOnly((settings: RvcSettings) => bridge.rvcUpdateSettings(settings));

/**
 * Change AI voice settings: stored, and applied to the running voice. A new
 * precision, device or priority only takes effect in a freshly loaded model, so a loaded
 * one is loaded again.
 */
export function updateRvcSettings(change: Partial<RvcSettings>, perfPreset?: PerfPreset): void {
    const store = useSettingsStore.getState();
    const before = store.settings.ai.rvc;
    const next = { ...before, ...change };
    store.patch({ ai: { rvc: next, ...(perfPreset ? { perfPreset } : {}) } });
    if (!isTauri()) return;
    const loaded = useLibraryStore.getState().models.find((m) => m.loaded);
    const reload = next.precision !== before.precision || next.device !== before.device
        || next.gpuFirst !== before.gpuFirst;
    void (async () => {
        await applyRvcSettings(next);
        if (loaded && reload) await loadRvcModel(loaded.id);
    })().catch((err) =>
        useAppStore.getState().pushToast({ kind: "error", message: describeError(err) }),
    );
}

/**
 * Settings that go with a chunk length. The look-ahead (`crossfadeMs`) decides
 * how robotic the voice is, but every millisecond of it is delay. More than
 * 18 ms could not be heard with chunks of 40 and 80 ms. Chunks up to 20 ms only
 * keep up with FP16 and a pitch method that runs on the graphics card.
 */
export function chunkSettings(chunkMs: number): Partial<RvcSettings> {
    if (chunkMs > 20) return { chunkMs, crossfadeMs: chunkMs > 80 ? 60 : 18 };
    const fcpe = useSettingsStore.getState().settings.ai.rvc.f0Method === "fcpe";
    return { chunkMs, crossfadeMs: chunkMs < 20 ? 8 : 18, precision: "fp16", f0Method: fcpe ? "fcpe" : "rmvpe" };
}

/** Put the AI voice in front of the effects, or take it out. */
export function setRvcEnabled(enabled: boolean): void {
    useSettingsStore.getState().patch({ ai: { rvcEnabled: enabled } });
    if (isTauri()) void bridge.rvcSetEnabled(enabled).catch(() => undefined);
}

/** Load a model and remember it as the one to use next time. */
export async function loadRvcModel(id: string): Promise<void> {
    await bridge.rvcLoadModel(id);
    const library = useLibraryStore.getState();
    for (const m of library.models) library.updateModel(m.id, { loaded: m.id === id });
    useSettingsStore.getState().patch({ ai: { rvcModelId: id } });
}

/** The AI voice on or off, from outside its card: on brings the voice used last. */
export async function switchVoice(on: boolean): Promise<void> {
    setRvcEnabled(on);
    const { models } = useLibraryStore.getState();
    const model = preferredModel(models);
    if (on && model && !models.some((m) => m.loaded)) await loadRvcModel(model.id);
}

/** The model to load without being asked: the one used last. */
export function preferredModel(models: RvcModel[]): RvcModel | undefined {
    const last = useSettingsStore.getState().settings.ai.rvcModelId;
    return models.find((m) => m.id === last) ?? models[0];
}

/** Models, sidecar state and the actions on them, for the AI voice controls. */
export function useRvc() {
    const models = useLibraryStore((s) => s.models);
    const pushToast = useAppStore((s) => s.pushToast);
    const [status, setStatus] = useState<RvcSidecarStatus | null>(null);
    const [statusFailed, setStatusFailed] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [progress, setProgress] = useState<ModelLoadProgress | null>(null);
    const [inferenceMs, setInferenceMs] = useState<number | null>(null);

    const fail = useCallback(
        (err: unknown) => pushToast({ kind: "error", message: describeError(err) }),
        [pushToast],
    );

    const refresh = useCallback(async () => {
        if (!isTauri()) return;
        const [next, list] = await Promise.all([
            bridge.rvcSidecarStatus().catch(() => null),
            bridge.rvcListModels().catch(() => null),
        ]);
        if (next) setStatus(next);
        setStatusFailed(!next);
        if (list) useLibraryStore.getState().setModels(list);
    }, []);

    // Again after a set-up, which brings the interpreter.
    const settingUp = useSetupStore((s) => s.running);
    useEffect(() => {
        if (settingUp) return;
        void refresh();
        void useSetupStore.getState().check();
        if (!isTauri()) return;
        const subscriptions = [
            subscribe(VOMIC_EVENTS.model, (p) => {
                // The voice still loads without it, so this would go by unseen.
                if (p.message?.startsWith("index ignored")) fail(t("ai.index.unused", { detail: fromEngine(p.message.replace("index ignored: ", "")) }));
                // The backend's last word may be "warming 100 %".
                const done = p.phase === "ready" || (p.phase === "warming" && p.progress >= 1);
                setProgress(done ? null : p);
                if (done) void refresh();
            }),
            subscribe(VOMIC_EVENTS.perf, (p) => setInferenceMs(p.inferenceMs ?? null)),
        ];
        return () => subscriptions.forEach((s) => void s.then((off) => off()));
    }, [fail, refresh, settingUp]);

    const load = useCallback(
        async (model: RvcModel) => {
            if (!isTauri()) return;
            setBusyId(model.id);
            setProgress({ modelId: model.id, progress: 0.02, phase: "loading", message: t("common.starting") });
            try {
                await useSettingsStore.getState().save();
                await loadRvcModel(model.id);
            } catch (err) {
                fail(err);
            } finally {
                setBusyId(null);
                setProgress(null);
                void refresh();
            }
        },
        [fail, refresh],
    );

    const unload = useCallback(
        async (model: RvcModel) => {
            setBusyId(model.id);
            await bridge.rvcUnloadModel(model.id).catch(fail);
            setBusyId(null);
            void refresh();
        },
        [fail, refresh],
    );

    /** Delete a voice for good. */
    const remove = useCallback(
        async (model: RvcModel): Promise<boolean> => {
            setBusyId(model.id);
            try {
                await bridge.rvcDeleteModel(model.id);
                useLibraryStore.getState().removeModel(model.id);
                // Without a voice the switch would say "on" while your own voice goes out.
                if (model.loaded) setRvcEnabled(false);
                return true;
            } catch (err) {
                fail(err);
                return false;
            } finally {
                setBusyId(null);
                void refresh();
            }
        },
        [fail, refresh],
    );

    /** Add a voice (`modelPath`) or change one that is there. */
    const saveVoice = useCallback(
        async (voice: RvcModel | null, look: VoiceLook, modelPath: string | null): Promise<boolean> => {
            try {
                if (voice) {
                    const saved = await bridge.rvcUpdateModel(voice.id, look);
                    useLibraryStore.getState().updateModel(voice.id, saved);
                    // A running voice reads its index only when it is loaded.
                    if (saved.loaded && saved.indexPath !== voice.indexPath) void load(saved);
                } else if (modelPath) {
                    const added = await bridge.rvcImportModel(modelPath, look);
                    pushToast({ kind: "success", message: t("ai.voice.added", { name: added.name }) });
                }
                await refresh();
                return true;
            } catch (err) {
                fail(err);
                return false;
            }
        },
        [fail, load, pushToast, refresh],
    );

    return {
        models,
        loaded: models.find((m) => m.loaded),
        status,
        setStatus,
        statusFailed,
        busyId,
        progress,
        inferenceMs,
        refresh,
        load,
        unload,
        remove,
        saveVoice,
    };
}
