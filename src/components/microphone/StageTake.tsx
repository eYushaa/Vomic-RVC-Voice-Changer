import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { IconClose, IconTrash } from "@/components/icons";
import { PlayButton } from "@/components/recordings/PlayButton";
import { Waveform } from "@/components/recordings/Waveform";
import { Tooltip } from "@/components/ui";
import { playbackAt, stopPlayback } from "@/core/audio/playback";
import { deleteTake } from "@/core/audio/takes";
import type { RecordingMeta } from "@/core/audio/types";
import { formatDurationShort } from "@/lib/format";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { MIC_VIEWBOX } from "./geometry";

/** In units of the microphone drawing: half the room it takes, the middle of the wave, its tallest half. */
const EDGE = 80;
const MIDDLE = 204;
const TALLEST = 120;

/** The finished take, standing where its voice came out: behind the microphone. */
export function useStageTake(): RecordingMeta | undefined {
    const id = useAppStore((s) => s.stageTake);
    return useLibraryStore((s) => (id ? s.recordings.find((r) => r.id === id) : undefined));
}

/** Its wave, half of it on each side. Click or drag to play from there. */
export function StageTake() {
    const take = useStageTake();
    const area = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    useEffect(() => {
        const box = area.current;
        if (!box) return;
        const observer = new ResizeObserver(() => setSize({ width: box.clientWidth, height: box.clientHeight }));
        observer.observe(box);
        return () => observer.disconnect();
    }, []);

    const scale = Math.min(size.width / MIC_VIEWBOX.width, size.height / MIC_VIEWBOX.height);
    const half = Math.max(20, Math.round(TALLEST * scale));
    return (
        <div ref={area} className="absolute inset-0">
            {take && (
                <Waveform
                    key={take.id}
                    recording={take}
                    height={half * 2}
                    step={8}
                    gap={EDGE * 2 * scale}
                    className="absolute inset-x-0"
                    top={size.height / 2 + (MIDDLE - MIC_VIEWBOX.height / 2) * scale - half}
                />
            )}
        </div>
    );
}

/** Beside the stand: play, the time, delete and close. */
export function StageControls() {
    const take = useStageTake();
    return take ? <Controls key={take.id} take={take} /> : null;
}

function Controls({ take }: { take: RecordingMeta }) {
    const playing = useLibraryStore((s) => s.playingId === take.id);
    const [at, setAt] = useState(() => playbackAt(take.id));
    useEffect(() => {
        const id = window.setInterval(() => setAt(playbackAt(take.id)), playing ? 200 : 500);
        return () => window.clearInterval(id);
    }, [playing, take.id]);

    const close = () => {
        if (playing) stopPlayback();
        useAppStore.getState().setStageTake(null);
    };
    return (
        <div
            data-testid="stage-controls"
            className="vomic-land absolute bottom-1 end-0 z-[1] flex items-center gap-2 rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] py-1.5 ps-1.5 pe-2"
            style={{ background: "var(--vm-surface-raised)" }}
        >
            <PlayButton recording={take} size={34} />
            <span className="vomic-tech tabular whitespace-nowrap">
                {formatDurationShort(at * take.durationMs)} / {formatDurationShort(take.durationMs)}
            </span>
            <Tooltip label={t("common.delete")}>
                <button type="button" className="vomic-iconbtn no-drag" aria-label={t("common.delete")} onClick={() => void deleteTake(take)}>
                    <IconTrash width={15} height={15} />
                </button>
            </Tooltip>
            <Tooltip label={t("common.close")}>
                <button type="button" className="vomic-iconbtn no-drag" aria-label={t("common.close")} onClick={close}>
                    <IconClose width={15} height={15} />
                </button>
            </Tooltip>
        </div>
    );
}
