/**
 * Settings store.
 *
 * Mirrors spec §17 in full. Persists to localStorage via a hand-rolled
 * `persist`-style subscription (we avoid pulling zustand/middleware's typing
 * churn) and also mirrors to the Tauri backend through the bridge's
 * `get_settings` / `put_settings` commands when running natively.
 */

import { latestOnly } from "@/lib/latest";
import { create } from "zustand";
import type { PerfPreset, RvcSettings } from "@/core/effects/types";
import { storage } from "./persist";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";

/**
 * The content encoder has learnt to do with less look-ahead: saved settings
 * that still have the former one for their chunk length get the new one. Only
 * once, so that a longer look-ahead can be chosen again.
 */
function shorterLookAhead({ chunkMs, crossfadeMs }: RvcSettings): Partial<RvcSettings> {
    if (!storage.get("shorterLookAhead80", false)) {
        storage.set("shorterLookAhead80", true);
        if ((chunkMs === 40 || chunkMs === 80) && crossfadeMs === 60) return { crossfadeMs: 18 };
    }
    if (storage.get("shorterLookAhead", false)) return {};
    storage.set("shorterLookAhead", true);
    if (chunkMs === 10 && crossfadeMs === 18) return { crossfadeMs: 8 };
    if (chunkMs === 20 && crossfadeMs === 40) return { crossfadeMs: 18 };
    return {};
}

/** Saved choices that are locked for now ("Coming soon") go back to what works. */
function unlocked(settings: AppSettings): AppSettings {
    return merge(settings, {
        ai: { rvc: settings.ai.rvc.device === "directml" ? { device: "auto" } : {} },
        recording: settings.recording.format === "ogg" ? { format: "wav" } : {},
    });
}

export interface ShortcutBinding {
    id: string;
    label: string;
    /** Electron/Tauri-style accelerator, e.g. "Ctrl+Shift+M". Empty = unset. */
    accelerator: string;
}

/** "classic": all on the left below each other. "side": icons that open a panel each. */
export type Layout = "classic" | "side";

/** What can be kept from moving, each by itself. */
export type MotionKind = "pages" | "lists" | "controls" | "recording";

/** Where a finished take goes: the list opens, it stays behind the microphone, or neither. */
export type AfterStop = "list" | "microphone" | "none";

export interface AppSettings {
    audio: {
        inputDeviceId: string | null;
        outputDeviceId: string | null;
        sampleRate: number;
        bufferFrames: number;
        inputGain: number;
        outputGain: number;
        monitoring: boolean;
        monitoringVolume: number;
        virtualMicEnabled: boolean;
        noiseFilter: boolean;
        noiseFilterAmount: number;
    };
    appearance: {
        theme: "light" | "dark" | "system";
        /** The code of a language in `src/i18n/languages`, or "system". */
        language: string;
        /** Nothing moves by itself. */
        reducedMotion: boolean;
        motion: Record<MotionKind, boolean>;
        interfaceScale: number;
        visualizationSensitivity: number;
        accentFollowsEffect: boolean;
        /** null until it has been chosen. */
        layout: Layout | null;
    };
    ai: {
        rvc: RvcSettings;
        perfPreset: PerfPreset;
        autoLoadModel: boolean;
        pythonPath: string | null;
        servicePath: string | null;
        /** AI voice in front of the effects. */
        rvcEnabled: boolean;
        /** Model used last. */
        rvcModelId: string | null;
    };
    recording: {
        format: "wav" | "flac" | "mp3" | "ogg";
        bitDepth: 16 | 24 | 32;
        sampleRate: number;
        /** 0-1 quality for lossy encoders. */
        quality: number;
        directory: string | null;
        filenameTemplate: string;
        keepOriginal: boolean;
        recordProcessed: boolean;
        afterStop: AfterStop;
    };
    shortcuts: ShortcutBinding[];
    /** Local server for other programs. */
    server: {
        enabled: boolean;
        port: number;
        /** Made when the server is first switched on. */
        key: string;
    };
}

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
    { id: "toggleMute", label: "Toggle mute", accelerator: "Ctrl+Shift+M" },
    { id: "toggleRecord", label: "Start / stop recording", accelerator: "Ctrl+R" },
    { id: "pauseRecord", label: "Pause / resume recording", accelerator: "Ctrl+Shift+R" },
    { id: "toggleMonitor", label: "Toggle monitoring", accelerator: "Ctrl+Shift+L" },
    { id: "cycleEffect", label: "Next effect", accelerator: "Ctrl+]" },
    { id: "pushToTalk", label: "Push to talk", accelerator: "Ctrl+Space" },
    { id: "openSettings", label: "Open settings", accelerator: "Ctrl+," },
];

export const DEFAULT_SETTINGS: AppSettings = {
    audio: {
        inputDeviceId: null,
        outputDeviceId: null,
        sampleRate: 48000,
        bufferFrames: 128,
        inputGain: 1,
        outputGain: 1,
        monitoring: false,
        monitoringVolume: 0.8,
        virtualMicEnabled: false,
        noiseFilter: false,
        noiseFilterAmount: 1,
    },
    appearance: {
        theme: "system",
        language: "system",
        reducedMotion: false,
        motion: { pages: true, lists: true, controls: true, recording: true },
        interfaceScale: 1,
        visualizationSensitivity: 1,
        accentFollowsEffect: true,
        layout: null,
    },
    ai: {
        rvc: {
            transpose: 0,
            indexRate: 0.5,
            f0Method: "rmvpe",
            filterRadius: 3,
            rmsMixRate: 0.25,
            protect: 0.33,
            chunkMs: 80,
            crossfadeMs: 18,
            bufferMs: 160,
            device: "auto",
            precision: "fp32",
            gpuFirst: false,
        },
        perfPreset: "balanced",
        autoLoadModel: false,
        pythonPath: null,
        servicePath: null,
        rvcEnabled: false,
        rvcModelId: null,
    },
    recording: {
        format: "wav",
        bitDepth: 24,
        sampleRate: 48000,
        quality: 0.8,
        directory: null,
        filenameTemplate: "vomic-{date}-{time}",
        keepOriginal: false,
        recordProcessed: true,
        afterStop: "list",
    },
    shortcuts: DEFAULT_SHORTCUTS,
    server: { enabled: false, port: 7755, key: "" },
};

const STORAGE_KEY = "settings";

interface SettingsState {
    settings: AppSettings;
    /** The saved settings have been read. */
    loaded: boolean;
    /** Deep-merge a partial patch into the settings tree. */
    patch: (patch: DeepPartial<AppSettings>) => void;
    /** Replace the whole tree (used after loading from the backend). */
    replace: (settings: AppSettings) => void;
    reset: () => void;
    /** Read persisted settings (localStorage, then backend when available). */
    load: () => Promise<void>;
    /** Persist current settings (localStorage + backend). */
    save: () => Promise<void>;
    setShortcut: (id: string, accelerator: string) => void;
}

/** Recursive partial so `patch({ audio: { sampleRate: 44100 } })` type-checks. */
export type DeepPartial<T> = {
    [K in keyof T]?: T[K] extends (infer U)[]
    ? U[]
    : T[K] extends object
    ? DeepPartial<T[K]>
    : T[K];
};

function merge<T>(base: T, patch: DeepPartial<T>): T {
    if (Array.isArray(base) || Array.isArray(patch)) {
        return (patch as unknown as T) ?? base;
    }
    if (
        typeof base !== "object" ||
        base === null ||
        typeof patch !== "object" ||
        patch === null
    ) {
        return (patch as unknown as T) ?? base;
    }
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const key of Object.keys(patch as Record<string, unknown>)) {
        const pv = (patch as Record<string, unknown>)[key];
        const bv = (base as Record<string, unknown>)[key];
        out[key] = pv && typeof pv === "object" && !Array.isArray(pv)
            ? merge(bv, pv as DeepPartial<typeof bv>)
            : pv;
    }
    return out as T;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
    const initial = storage.get<AppSettings>(STORAGE_KEY, DEFAULT_SETTINGS);

    const store = latestOnly(async (settings: AppSettings) => {
        storage.set(STORAGE_KEY, settings);
        if (isTauri()) {
            await bridge.putSettings(JSON.stringify(settings)).catch(() => undefined);
        }
    });

    const commit = (settings: AppSettings) => {
        set({ settings });
        void store(settings);
    };

    return {
        settings: unlocked(merge(DEFAULT_SETTINGS, initial)),
        loaded: false,

        patch: (patch) => commit(merge(get().settings, patch)),
        replace: (settings) => commit(settings),
        reset: () => commit(DEFAULT_SETTINGS),

        load: async () => {
            // localStorage already seeded the initial state; if native, the
            // backend copy is authoritative and overrides it.
            if (!isTauri()) {
                set({ loaded: true });
                return;
            }
            try {
                const raw = await bridge.getSettings();
                if (raw) {
                    const settings = unlocked(merge(DEFAULT_SETTINGS, JSON.parse(raw) as AppSettings));
                    commit(merge(settings, { ai: { rvc: shorterLookAhead(settings.ai.rvc) } }));
                }
            } catch {
                /* backend not ready yet — keep local copy */
            }
            set({ loaded: true });
        },

        save: () => store(get().settings),

        setShortcut: (id, accelerator) =>
            commit({
                ...get().settings,
                shortcuts: get().settings.shortcuts.map((s) =>
                    s.id === id ? { ...s, accelerator } : s,
                ),
            }),
    };
});

/** The layout has still to be chosen; the tour and the notices wait for it. */
export const layoutPending = (s: SettingsState): boolean => s.loaded && s.settings.appearance.layout === null;
/** It has been chosen, now or at an earlier start. */
export const layoutChosen = (s: SettingsState): boolean => s.loaded && s.settings.appearance.layout !== null;
