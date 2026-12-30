import { t } from "@/i18n";
import type { RecordingMeta } from "@/core/audio/types";
import { togglePlayback } from "@/core/audio/playback";
import { IconPause, IconPlay } from "@/components/icons";
import { useLibraryStore } from "@/state/useLibraryStore";

export function PlayButton({ recording, size }: { recording: RecordingMeta; size: number }) {
    const playing = useLibraryStore((s) => s.playingId === recording.id);
    return (
        <button
            type="button"
            className="vomic-play relative flex shrink-0 items-center justify-center rounded-full no-drag"
            data-playing={playing || undefined}
            aria-label={playing ? t("common.pause") : t("common.play")}
            onClick={() => void togglePlayback(recording)}
            style={{ width: size, height: size, background: "var(--vm-ink)", color: "var(--vm-canvas)" }}
        >
            {playing ? <IconPause width={size * 0.5} height={size * 0.5} /> : <IconPlay width={size * 0.5} height={size * 0.5} fill="currentColor" />}
        </button>
    );
}
