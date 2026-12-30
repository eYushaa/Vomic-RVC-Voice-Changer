/**
 * In-app playback of saved recordings.
 *
 * A single shared `<audio>` element: starting another take always stops
 * whatever is playing first. A take that was stopped halfway goes on from
 * there. Under Tauri the file bytes are fetched through the
 * `read_recording_audio` command and played from a Blob: a raw Windows path is
 * not a URL the webview can load.
 */

import { t } from "@/i18n";
import { describeError } from "@/lib/errors";
import { bridge, isTauri } from "./tauri-bridge";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import type { RecordingMeta } from "./types";

let current: { id: string; audio: HTMLAudioElement; url: string | null } | null = null;
/** Bumped on every request so a slow load can't start after a newer click. */
let token = 0;
/** How far each take was heard, 0..1. */
const heard = new Map<string, number>();

function release() {
    if (!current) return;
    const { id, audio, url } = current;
    heard.set(id, playbackAt(id));
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    if (url) URL.revokeObjectURL(url);
    current = null;
}

const setPlaying = (id: string | null) => useLibraryStore.getState().setPlaying(id);

/** Where a take is, 0..1: playing, or where it was stopped. */
export function playbackAt(id: string): number {
    if (current?.id === id) {
        const { currentTime, duration } = current.audio;
        if (Number.isFinite(duration) && duration > 0) return Math.min(1, currentTime / duration);
    }
    return heard.get(id) ?? 0;
}

/** Moves the place a take will be played from, without playing it. */
export function setPlaybackAt(id: string, at: number): void {
    heard.set(id, at);
    if (current?.id === id && Number.isFinite(current.audio.duration)) {
        current.audio.currentTime = at * current.audio.duration;
    }
}

export function stopPlayback(): void {
    token += 1;
    release();
    setPlaying(null);
}

/** Plays `rec`, or stops it if it is the one playing. */
export async function togglePlayback(rec: RecordingMeta): Promise<void> {
    if (useLibraryStore.getState().playingId === rec.id) stopPlayback();
    else await playFrom(rec, playbackAt(rec.id));
}

/** Plays `rec` from the given place, 0..1. */
export async function playFrom(rec: RecordingMeta, at: number): Promise<void> {
    if (current?.id === rec.id && useLibraryStore.getState().playingId === rec.id) {
        setPlaybackAt(rec.id, at);
        return;
    }
    const mine = ++token;
    release();
    heard.set(rec.id, at);
    setPlaying(rec.id);

    const over = () => {
        release();
        setPlaying(null);
    };
    const fail = (message: string) => {
        if (mine !== token) return;
        over();
        useAppStore.getState().pushToast({ kind: "error", message });
    };

    try {
        let url: string | null = null;
        if (isTauri()) {
            const bytes = await bridge.readRecordingAudio(rec.id);
            if (mine !== token) return;
            const type = rec.format === "mp3" ? "audio/mpeg" : `audio/${rec.format}`;
            url = URL.createObjectURL(new Blob([bytes], { type }));
        }

        const audio = new Audio(url ?? rec.path);
        audio.onended = () => {
            if (mine !== token) return;
            over();
            heard.set(rec.id, 0);
        };
        audio.onerror = () => fail(t("recordings.play.failed"));
        // The place may have been moved again while the file was loading.
        const from = heard.get(rec.id) ?? at;
        if (from > 0) audio.currentTime = (from * rec.durationMs) / 1000;
        current = { id: rec.id, audio, url };
        await audio.play();
    } catch (err) {
        const detail = describeError(err);
        fail(detail ? t("recordings.playback.failed.why", { detail }) : t("recordings.playback.failed"));
    }
}
