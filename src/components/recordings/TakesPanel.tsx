import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { t } from "@/i18n";
import type { RecordingMeta } from "@/core/audio/types";
import { addPainter, loudness } from "@/core/audio/frames";
import { IconTakes } from "@/components/icons";
import { BAR_STEP, BarTrack } from "@/components/microphone/barTrack";
import { formatDuration } from "@/lib/format";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { ExportDialog, TrimDialog } from "./dialogs";
import { Rows } from "./Rows";
import { TakeCard } from "./TakeCard";

/** The recordings in the side panel, the newest on top. */
export function TakesPanel() {
    const recordings = useLibraryStore((s) => s.recordings);
    const live = useAppStore((s) => s.isRecording || s.savingTake);
    const [exported, setExported] = useState<RecordingMeta | null>(null);
    const [trimmed, setTrimmed] = useState<RecordingMeta | null>(null);

    return (
        <>
            <h2 className="shrink-0 pb-3 text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                {t("recordings.title")}
            </h2>
            {recordings.length === 0 && !live ? (
                <div className="flex h-[70%] flex-col items-center justify-center gap-3 text-ink-3">
                    <IconTakes className="vomic-idle-bars" width={44} height={44} />
                    {t("recordings.none")}
                </div>
            ) : (
                <Rows
                    items={recordings}
                    guess={118}
                    aria-label={t("recordings.title")}
                    // The time over the first waveform needs the room above.
                    className="-me-2 -mt-5 min-h-0 flex-1 pe-2 pt-6"
                    header={<AnimatePresence initial={false}>{live && <LiveTake key="live" />}</AnimatePresence>}
                >
                    {(take, i, entering) => (
                        <TakeCard
                            key={take.id}
                            recording={take}
                            big={i === 0}
                            position={i}
                            entering={entering}
                            onExport={() => setExported(take)}
                            onTrim={() => setTrimmed(take)}
                        />
                    )}
                </Rows>
            )}
            {exported && <ExportDialog recording={exported} onClose={() => setExported(null)} />}
            {trimmed && <TrimDialog recording={trimmed} onClose={() => setTrimmed(null)} />}
        </>
    );
}

/** The take that is being recorded: its bars run in from the right. */
function LiveTake() {
    const elapsed = useAppStore((s) => s.elapsedMs);
    const paused = useAppStore((s) => s.isPaused);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const dpr = window.devicePixelRatio || 1;
        const [width, height] = [canvas.clientWidth, canvas.clientHeight];
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const track = new BarTrack();
        track.capacity = Math.ceil(width / BAR_STEP) + 1;
        const color = getComputedStyle(canvas).color;
        return addPainter((snap, dt) => {
            const app = useAppStore.getState();
            if (!app.isRecording || app.isPaused) return false;
            track.advance(dt, app.muted ? 0 : loudness(snap.rms, app.visualizationSensitivity));
            const still = document.documentElement.dataset.reducedMotion === "true";
            ctx.clearRect(0, 0, width, height);
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.lineCap = "round";
            track.levels.forEach((level, i) => {
                const x = width - 2 - i * BAR_STEP - (still ? 0 : track.offset);
                const tall = Math.max(0.5, level * (height / 2 - 3));
                ctx.globalAlpha = Math.min(1, Math.max(0, x / 60));
                ctx.beginPath();
                ctx.moveTo(x, height / 2 - tall);
                ctx.lineTo(x, height / 2 + tall);
                ctx.stroke();
            });
            return true;
        });
    }, []);

    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="overflow-hidden"
        >
            <div className="mb-2.5 flex items-center gap-3 rounded-[var(--vm-radius-surface)] border px-3.5 py-3" style={{ borderColor: "var(--vm-rec)" }}>
                <span className={`h-3 w-3 shrink-0 rounded-full ${paused ? "" : "vomic-beat"}`} style={{ background: "var(--vm-rec)" }} />
                <canvas ref={canvasRef} className="h-10 min-w-0 flex-1 text-ink" aria-hidden="true" />
                <span className="vomic-tech tabular shrink-0">{formatDuration(elapsed)}</span>
            </div>
        </motion.div>
    );
}
