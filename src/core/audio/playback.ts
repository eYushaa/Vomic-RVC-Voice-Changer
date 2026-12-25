/**
 * In-app playback of saved recordings.
 *
 * A single shared `<audio>` element: starting another take (or the same one
 * again) always stops whatever is playing first. Under Tauri the file bytes are
 * fetched through the `read_recording_audio` command and played from a Blob —
 * a raw Windows path is not a URL the webview can load.
 */

import { bridge, isTauri } from "./tauri-bridge";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import type { RecordingMeta } from "./types";

let current: HTMLAudioElement | null = null;
let currentUrl: string | null = null;
/** Bumped on every request so a slow load can't start after a newer click. */
let token = 0;

function release() {
    if (current) {
        current.onended = null;
        current.onerror = null;
        current.pause();
        current = null;
    }
    if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
        currentUrl = null;
    }
}

export function stopPlayback(): void {
    token += 1;
    release();
    useLibraryStore.getState().setPlaying(null);
}

/** Toggle playback of `rec`: stops it if it is the one playing. */
export async function togglePlayback(rec: RecordingMeta): Promise<void> {
    const lib = useLibraryStore.getState();
    if (lib.playingId === rec.id) {
        stopPlayback();
        return;
    }

    const mine = ++token;
    release();
    lib.setPlaying(rec.id);

    const fail = (message: string) => {
        if (mine !== token) return;
        release();
        useLibraryStore.getState().setPlaying(null);
        useAppStore.getState().pushToast({ kind: "error", message });
    };

    try {
        let src: string;
        if (isTauri()) {
            const bytes = await bridge.readRecordingAudio(rec.id);
            if (mine !== token) return;
            const mime = rec.format === "wav" ? "audio/wav" : `audio/${rec.format}`;
            currentUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
            src = currentUrl;
        } else {
            src = rec.path;
        }

        const audio = new Audio(src);
        current = audio;
        audio.onended = () => {
            if (mine !== token) return;
            release();
            useLibraryStore.getState().setPlaying(null);
        };
        audio.onerror = () => fail("This recording could not be played.");
        await audio.play();
    } catch (err) {
        const detail =
            err instanceof Error
                ? err.message
                : typeof err === "string"
                  ? err
                  : err && typeof err === "object" && "message" in err
                    ? String((err as { message: unknown }).message)
                    : "";
        fail(detail ? `Playback failed: ${detail}` : "Playback failed.");
    }
}
