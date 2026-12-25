/**
 * Library store — everything the user owns or has downloaded: RVC models,
 * custom presets, recordings, favourites, the Discover catalog and installed
 * pack ids. Mutations are synchronous and optimistic. Models and the audio of
 * recordings are kept by the Rust side; presets, favourites and what the user
 * changed about a recording (name, star) are kept here.
 */

import { create } from "zustand";
import type { CustomPreset, DiscoverItem, EffectIconName, RvcModel } from "@/core/effects/types";
import type { RecordingMeta } from "@/core/audio/types";
import { storage } from "./persist";

type RecordingMarks = Record<string, Partial<Pick<RecordingMeta, "name" | "favorite">>>;

const KEPT = "library";
const kept = storage.get<Partial<Pick<LibraryState, "presets" | "favorites" | "recordingMarks">>>(KEPT, {});

interface LibraryState {
    models: RvcModel[];
    presets: CustomPreset[];
    recordings: RecordingMeta[];
    /** Name and star the user gave a recording, by id. */
    recordingMarks: RecordingMarks;
    favorites: string[];
    discover: DiscoverItem[];
    installedPacks: string[];
    /** Id of the recording currently playing back, if any. */
    playingId: string | null;

    /* models */
    setModels: (models: RvcModel[]) => void;
    addModel: (model: RvcModel) => void;
    renameModel: (id: string, name: string) => void;
    removeModel: (id: string) => void;
    updateModel: (id: string, patch: Partial<RvcModel>) => void;

    /* presets */
    addPreset: (preset: CustomPreset) => void;
    updatePreset: (id: string, patch: Partial<CustomPreset>) => void;
    removePreset: (id: string) => void;

    /* recordings */
    setRecordings: (recordings: RecordingMeta[]) => void;
    addRecording: (recording: RecordingMeta) => void;
    renameRecording: (id: string, name: string) => void;
    removeRecording: (id: string) => void;
    updateRecording: (id: string, patch: Partial<RecordingMeta>) => void;

    /* favourites & styling */
    toggleFavorite: (id: string) => void;
    setAccent: (id: string, accent: string) => void;
    setWidth: (id: string, width: number) => void;
    setIcon: (id: string, icon: EffectIconName) => void;

    /* discover */
    setDiscover: (items: DiscoverItem[]) => void;
    setInstalledPacks: (ids: string[]) => void;
    markInstalled: (id: string, version: string) => void;
    markUninstalled: (id: string) => void;

    /* playback */
    setPlaying: (id: string | null) => void;
}

/** A recording's new name or star, in the list and among what is kept. */
function marked(s: LibraryState, id: string, mark: RecordingMarks[string]): Partial<LibraryState> {
    return {
        recordings: s.recordings.map((r) => (r.id === id ? { ...r, ...mark } : r)),
        recordingMarks: { ...s.recordingMarks, [id]: { ...s.recordingMarks[id], ...mark } },
    };
}

export const useLibraryStore = create<LibraryState>((set) => ({
    models: [],
    presets: kept.presets ?? [],
    recordings: [],
    recordingMarks: kept.recordingMarks ?? {},
    favorites: kept.favorites ?? [],
    discover: [],
    installedPacks: [],
    playingId: null,

    setModels: (models) => set({ models }),
    addModel: (model) => set((s) => ({ models: [model, ...s.models] })),
    renameModel: (id, name) =>
        set((s) => ({ models: s.models.map((m) => (m.id === id ? { ...m, name } : m)) })),
    removeModel: (id) => set((s) => ({ models: s.models.filter((m) => m.id !== id) })),
    updateModel: (id, patch) =>
        set((s) => ({ models: s.models.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),

    addPreset: (preset) => set((s) => ({ presets: [preset, ...s.presets] })),
    updatePreset: (id, patch) =>
        set((s) => ({ presets: s.presets.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
    removePreset: (id) => set((s) => ({ presets: s.presets.filter((p) => p.id !== id) })),

    setRecordings: (recordings) =>
        set((s) => ({ recordings: recordings.map((r) => ({ ...r, ...s.recordingMarks[r.id] })) })),
    addRecording: (recording) =>
        set((s) => ({ recordings: [recording, ...s.recordings.filter((r) => r.id !== recording.id)] })),
    renameRecording: (id, name) => set((s) => marked(s, id, { name })),
    removeRecording: (id) =>
        set((s) => {
            const { [id]: _gone, ...recordingMarks } = s.recordingMarks;
            return { recordings: s.recordings.filter((r) => r.id !== id), recordingMarks };
        }),
    updateRecording: (id, patch) =>
        set((s) => {
            const recordings = s.recordings.map((r) => (r.id === id ? { ...r, ...patch } : r));
            return patch.favorite === undefined ? { recordings } : marked({ ...s, recordings }, id, { favorite: patch.favorite });
        }),

    toggleFavorite: (id) =>
        set((s) => ({
            favorites: s.favorites.includes(id)
                ? s.favorites.filter((f) => f !== id)
                : [...s.favorites, id],
        })),
    setAccent: (id, accent) =>
        set((s) => ({
            presets: s.presets.map((p) => (p.id === id ? { ...p, accent } : p)),
            models: s.models.map((m) => (m.id === id ? { ...m, accent } : m)),
        })),
    setWidth: (id, width) =>
        set((s) => ({
            presets: s.presets.map((p) => (p.id === id ? { ...p, width } : p)),
            models: s.models.map((m) => (m.id === id ? { ...m, width } : m)),
        })),
    setIcon: (id, icon) =>
        set((s) => ({
            presets: s.presets.map((p) => (p.id === id ? { ...p, icon } : p)),
            models: s.models.map((m) => (m.id === id ? { ...m, icon } : m)),
        })),

    setDiscover: (items) => set({ discover: items }),
    setInstalledPacks: (ids) => set({ installedPacks: ids }),
    markInstalled: (id, version) =>
        set((s) => ({
            installedPacks: s.installedPacks.includes(id) ? s.installedPacks : [...s.installedPacks, id],
            discover: s.discover.map((d) =>
                d.id === id ? { ...d, installed: true, installedVersion: version, updateAvailable: false } : d,
            ),
        })),
    markUninstalled: (id) =>
        set((s) => ({
            installedPacks: s.installedPacks.filter((p) => p !== id),
            discover: s.discover.map((d) =>
                d.id === id ? { ...d, installed: false, installedVersion: null } : d,
            ),
        })),

    setPlaying: (id) => set({ playingId: id }),
}));

useLibraryStore.subscribe((s, before) => {
    if (s.presets === before.presets && s.favorites === before.favorites && s.recordingMarks === before.recordingMarks) return;
    storage.set(KEPT, { presets: s.presets, favorites: s.favorites, recordingMarks: s.recordingMarks });
});
