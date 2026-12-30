/**
 * Application/UI store.
 *
 * Holds navigation, theme, the active effect selection, device selection and
 * transient UI state (toasts, recording status). Audio *sample data* never
 * lives here — that flows through the engine and is read via refs.
 */

import { create } from "zustand";
import type { EffectCategory } from "@/core/effects/types";

export type SidePanel = "voice" | "noise" | "effects" | "recordings";
export type ViewName = "effects" | "recordings" | "voicelab" | "discover" | "settings";
export type SettingsTab = "audio" | "appearance" | "ai" | "recording" | "shortcuts" | "server" | "privacy" | "extra";
export type ThemeMode = "light" | "dark" | "system";
export type CategoryFilter = EffectCategory | "all" | "favorites" | "downloaded";

export interface Toast {
    id: string;
    kind: "info" | "success" | "error";
    message: string;
    /** Auto-dismiss after this many ms; 0 keeps it until dismissed. */
    ttlMs: number;
}

export type VirtualMicStatus = "off" | "starting" | "live" | "error";

interface AppState {
    /* navigation */
    view: ViewName;
    setView: (view: ViewName) => void;

    /* theme + presentation */
    theme: ThemeMode;
    setTheme: (theme: ThemeMode) => void;
    reducedMotion: boolean;
    setReducedMotion: (value: boolean) => void;
    interfaceScale: number;
    setInterfaceScale: (value: number) => void;
    /** Global visualiser sensitivity multiplier. */
    visualizationSensitivity: number;
    setVisualizationSensitivity: (value: number) => void;

    /* effect selection */
    activeEffectId: string | null;
    setActiveEffect: (id: string | null) => void;
    effectIntensity: Record<string, number>;
    setEffectIntensity: (id: string, value: number) => void;
    effectParams: Record<string, Record<string, number>>;
    setEffectParam: (effectId: string, moduleId: string, paramId: string, value: number) => void;
    effectModules: Record<string, Record<string, boolean>>;
    setEffectModuleEnabled: (effectId: string, moduleId: string, enabled: boolean) => void;
    resetEffectOverrides: (effectId: string) => void;
    categoryFilter: CategoryFilter;
    setCategoryFilter: (filter: CategoryFilter) => void;
    searchQuery: string;
    setSearchQuery: (query: string) => void;

    /** Panel that is open in the "Sidebar" layout. */
    sidePanel: SidePanel | null;
    setSidePanel: (panel: SidePanel | null) => void;

    /** Whether the AI Voice card shows its voices and settings. */
    aiVoiceOpen: boolean;
    setAiVoiceOpen: (open: boolean) => void;

    /* devices */
    inputDeviceId: string | null;
    outputDeviceId: string | null;
    /** True while an endpoint switch is restarting capture (subtle feedback). */
    deviceSwitching: boolean;
    setInputDevice: (id: string | null) => void;
    setOutputDevice: (id: string | null) => void;
    setDeviceSwitching: (value: boolean) => void;

    /* levels */
    muted: boolean;
    toggleMute: () => void;
    monitoring: boolean;
    setMonitoring: (on: boolean) => void;
    monitoringVolume: number;
    setMonitoringVolume: (value: number) => void;
    inputGain: number;
    setInputGain: (value: number) => void;
    outputGain: number;
    setOutputGain: (value: number) => void;
    latencyMs: number;
    setLatencyMs: (value: number) => void;
    /** Time the AI voice needs to change one piece of sound, in whole ms. */
    convertMs: number | null;
    setConvertMs: (value: number | null) => void;

    /* recording */
    isRecording: boolean;
    isPaused: boolean;
    elapsedMs: number;
    setRecording: (recording: boolean) => void;
    setPaused: (paused: boolean) => void;
    setElapsedMs: (ms: number) => void;
    /** A finished take is being written in its format. */
    savingTake: boolean;
    setSavingTake: (saving: boolean) => void;
    /** The take that was just finished, on its way to the list or already there. */
    newTake: { id: string; landed: boolean } | null;
    setNewTake: (take: { id: string; landed: boolean } | null) => void;
    /** The take that stands behind the microphone to be listened to. */
    stageTake: string | null;
    settingsTab: SettingsTab;
    setSettingsTab: (tab: SettingsTab) => void;
    setStageTake: (id: string | null) => void;

    /* virtual mic */
    virtualMic: VirtualMicStatus;
    setVirtualMic: (status: VirtualMicStatus) => void;

    /* loading flags */
    loading: Record<string, boolean>;
    setLoading: (key: string, value: boolean) => void;

    /* notifications */
    toasts: Toast[];
    pushToast: (toast: Omit<Toast, "id" | "ttlMs"> & Partial<Pick<Toast, "ttlMs">>) => string;
    dismissToast: (id: string) => void;

    /* startup */
    startupComplete: boolean;
    setStartupComplete: (value: boolean) => void;
}

let toastSeq = 0;

export const useAppStore = create<AppState>((set, get) => ({
    view: "effects",
    setView: (view) => set({ view }),

    theme: "system",
    setTheme: (theme) => set({ theme }),
    reducedMotion: false,
    setReducedMotion: (value) => set({ reducedMotion: value }),
    interfaceScale: 1,
    setInterfaceScale: (value) => set({ interfaceScale: clamp(value, 0.8, 1.5) }),
    visualizationSensitivity: 1,
    setVisualizationSensitivity: (value) =>
        set({ visualizationSensitivity: clamp(value, 0.4, 2) }),

    activeEffectId: "natural",
    setActiveEffect: (id) => set({ activeEffectId: id }),
    effectIntensity: {},
    setEffectIntensity: (id, value) =>
        set((s) => ({ effectIntensity: { ...s.effectIntensity, [id]: clamp(value, 0, 1) } })),
    effectParams: {},
    setEffectParam: (effectId, moduleId, paramId, value) =>
        set((s) => ({
            effectParams: {
                ...s.effectParams,
                [effectId]: {
                    ...(s.effectParams[effectId] ?? {}),
                    [`${moduleId}.${paramId}`]: value,
                },
            },
        })),
    effectModules: {},
    setEffectModuleEnabled: (effectId, moduleId, enabled) =>
        set((s) => ({
            effectModules: {
                ...s.effectModules,
                [effectId]: {
                    ...(s.effectModules[effectId] ?? {}),
                    [moduleId]: enabled,
                },
            },
        })),
    resetEffectOverrides: (effectId) =>
        set((s) => {
            const nextIntensity = { ...s.effectIntensity };
            const nextParams = { ...s.effectParams };
            const nextModules = { ...s.effectModules };
            delete nextIntensity[effectId];
            delete nextParams[effectId];
            delete nextModules[effectId];
            return {
                effectIntensity: nextIntensity,
                effectParams: nextParams,
                effectModules: nextModules,
            };
        }),
    categoryFilter: "all",
    setCategoryFilter: (filter) => set({ categoryFilter: filter }),
    searchQuery: "",
    setSearchQuery: (query) => set({ searchQuery: query }),
    sidePanel: "voice",
    setSidePanel: (sidePanel) => set({ sidePanel, aiVoiceOpen: sidePanel === "voice" }),
    aiVoiceOpen: false,
    setAiVoiceOpen: (open) => set({ aiVoiceOpen: open }),

    inputDeviceId: null,
    outputDeviceId: null,
    deviceSwitching: false,
    setInputDevice: (id) => set({ inputDeviceId: id }),
    setOutputDevice: (id) => set({ outputDeviceId: id }),
    setDeviceSwitching: (value) => set({ deviceSwitching: value }),

    muted: false,
    toggleMute: () => set((s) => ({ muted: !s.muted })),
    monitoring: false,
    setMonitoring: (on) => set({ monitoring: on }),
    monitoringVolume: 0.8,
    setMonitoringVolume: (value) => set({ monitoringVolume: clamp(value, 0, 1) }),
    inputGain: 1,
    setInputGain: (value) => set({ inputGain: clamp(value, 0, 2) }),
    outputGain: 1,
    setOutputGain: (value) => set({ outputGain: clamp(value, 0, 2) }),
    latencyMs: 0,
    setLatencyMs: (value) => set({ latencyMs: Math.max(0, value) }),
    convertMs: null,
    setConvertMs: (value) => set({ convertMs: value !== null && value > 0 ? Math.max(1, Math.round(value)) : null }),

    isRecording: false,
    isPaused: false,
    elapsedMs: 0,
    setRecording: (recording) => set({ isRecording: recording, isPaused: false, elapsedMs: recording ? get().elapsedMs : 0 }),
    setPaused: (paused) => set({ isPaused: paused }),
    setElapsedMs: (ms) => set({ elapsedMs: Math.max(0, ms) }),
    savingTake: false,
    setSavingTake: (savingTake) => set({ savingTake }),
    newTake: null,
    setNewTake: (newTake) => set({ newTake }),
    stageTake: null,
    settingsTab: "audio",
    setSettingsTab: (settingsTab) => set({ settingsTab }),
    setStageTake: (stageTake) => set({ stageTake }),

    virtualMic: "off",
    setVirtualMic: (status) => set({ virtualMic: status }),

    loading: {},
    setLoading: (key, value) => set((s) => ({ loading: { ...s.loading, [key]: value } })),

    toasts: [],
    pushToast: (toast) => {
        const id = `toast-${(toastSeq += 1)}`;
        const entry: Toast = { id, ttlMs: toast.ttlMs ?? 3600, ...toast };
        set((s) => ({ toasts: [...s.toasts, entry] }));
        if (entry.ttlMs > 0) {
            window.setTimeout(() => get().dismissToast(id), entry.ttlMs);
        }
        return id;
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    startupComplete: false,
    setStartupComplete: (value) => set({ startupComplete: value }),
}));

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}
