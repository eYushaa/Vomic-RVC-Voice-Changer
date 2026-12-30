/** What can be done with a recording, wherever it is shown. */

import { t } from "@/i18n";
import { glide } from "@/design/glide";
import { moves } from "@/design/moves";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { stopPlayback } from "./playback";
import { bridge, isTauri } from "./tauri-bridge";
import type { RecordingMeta } from "./types";

export async function deleteTake(take: RecordingMeta): Promise<void> {
    const lib = useLibraryStore.getState();
    // Its file cannot be removed while it is playing.
    if (lib.playingId === take.id) stopPlayback();
    lib.removeRecording(take.id);
    if (isTauri()) await bridge.deleteRecording(take.id).catch(() => undefined);
}

export function revealTake(take: RecordingMeta): void {
    if (isTauri()) void bridge.revealInFolder(take.path).catch(() => undefined);
}

/**
 * A take has just been finished: into the library with it, and to where the
 * settings want it. The "Sidebar" layout can open its recordings for that.
 */
export function welcomeTake(take: RecordingMeta, wanted: RecordingMeta["format"]): void {
    const app = useAppStore.getState();
    useLibraryStore.getState().addRecording(take);
    const { appearance, recording } = useSettingsStore.getState().settings;
    const here = app.view === "effects";
    const stage = here && recording.afterStop === "microphone";
    const list = here && recording.afterStop === "list" && appearance.layout === "side";
    if (stage) app.setStageTake(take.id);
    else {
        if (list && app.sidePanel !== "recordings") glide(() => app.setSidePanel("recordings"));
        app.setNewTake({ id: take.id, landed: !moves("recording") });
    }

    if (take.format !== wanted) {
        app.pushToast({ kind: "info", message: t("recordings.saved.other", { format: take.format.toUpperCase(), wanted: wanted.toUpperCase() }) });
    } else if (!stage && !list && app.view !== "recordings") {
        app.pushToast({ kind: "success", message: t("recordings.saved") });
    }
}
