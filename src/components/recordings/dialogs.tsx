import { useState } from "react";
import { t } from "@/i18n";
import { describeError } from "@/lib/errors";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { depthsFor, fitting, FORMATS, ratesFor } from "@/core/audio/recordingFormat";
import type { RecordingMeta } from "@/core/audio/types";
import { Modal, Segmented, Slider } from "@/components/ui";

export function ExportDialog({ recording, onClose }: { recording: RecordingMeta; onClose: () => void }) {
    const [choice, setChoice] = useState(() => fitting(recording));
    const { format, bitDepth, sampleRate } = choice;
    const choose = (part: Partial<typeof choice>) => setChoice((c) => fitting({ ...c, ...part }));
    const pushToast = useAppStore((s) => s.pushToast);

    const run = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: t("recordings.export.native") });
            onClose();
            return;
        }
        try {
            const { save } = await import("@tauri-apps/plugin-dialog");
            const dest = await save({
                title: t("recordings.export.title"),
                defaultPath: `${recording.name}.${format}`,
                filters: [{ name: format.toUpperCase(), extensions: [format] }],
            });
            // Cancelled the file picker: keep the dialog open so nothing is lost.
            if (!dest) return;
            const path = await bridge.exportRecording(recording.id, format, bitDepth, sampleRate, dest);
            pushToast({ kind: "success", message: t("recordings.export.done", { path }) });
            void bridge.revealInFolder(path).catch(() => undefined);
        } catch (err) {
            const detail = describeError(err);
            pushToast({ kind: "error", message: detail ? t("recordings.export.failed.why", { detail }) : t("recordings.export.failed") });
        }
        onClose();
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={t("recordings.export.title")}
            footer={
                <>
                    <button className="vomic-iconbtn no-drag" onClick={onClose} aria-label={t("common.cancel")}>
                        <span style={{ padding: "0 8px" }}>{t("common.cancel")}</span>
                    </button>
                    <button
                        className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                        style={{ background: "var(--vm-accent)" }}
                        onClick={() => void run()}
                    >
                        {t("common.export")}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                <Segmented label={t("format.title")} value={format} onChange={(v) => choose({ format: v })} options={FORMATS} />
                {depthsFor(format).length > 0 && (
                    <Segmented label={t("format.depth")} value={bitDepth} onChange={(v) => choose({ bitDepth: v })} options={depthsFor(format)} />
                )}
                <Segmented label={t("format.rate")} value={sampleRate} onChange={(v) => choose({ sampleRate: v })} options={ratesFor(format)} />
            </div>
        </Modal>
    );
}

export function TrimDialog({ recording, onClose }: { recording: RecordingMeta; onClose: () => void }) {
    const total = recording.durationMs;
    const [start, setStart] = useState(0);
    const [end, setEnd] = useState(total);
    const updateRecording = useLibraryStore((s) => s.updateRecording);
    const addRecording = useLibraryStore((s) => s.addRecording);
    const pushToast = useAppStore((s) => s.pushToast);

    const run = async () => {
        if (!isTauri()) {
            // Optimistic local trim so the UI reflects intent even in the browser.
            updateRecording(recording.id, { durationMs: end - start });
            pushToast({ kind: "info", message: t("recordings.trim.local") });
            onClose();
            return;
        }
        try {
            const meta = await bridge.trimRecording(recording.id, start, end);
            addRecording(meta);
            pushToast({ kind: "success", message: t("recordings.trim.done") });
        } catch {
            pushToast({ kind: "error", message: t("recordings.trim.failed") });
        }
        onClose();
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={t("recordings.trim.title")}
            footer={
                <button
                    className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                    style={{ background: "var(--vm-accent)" }}
                    onClick={() => void run()}
                >
                    {t("common.apply")}
                </button>
            }
        >
            <div className="flex flex-col gap-5">
                <WaveformWithHandles peaks={recording.peaks} accent={recording.accent} start={start} end={end} total={total} />
                <Slider
                    label={t("recordings.trim.in")}
                    value={start}
                    min={0}
                    max={total}
                    step={10}
                    digits={0}
                    unit="ms"
                    onChange={(v) => setStart(Math.min(v, end - 50))}
                />
                <Slider
                    label={t("recordings.trim.out")}
                    value={end}
                    min={0}
                    max={total}
                    step={10}
                    digits={0}
                    unit="ms"
                    onChange={(v) => setEnd(Math.max(v, start + 50))}
                />
            </div>
        </Modal>
    );
}

function WaveformWithHandles({
    peaks,
    accent,
    start,
    end,
    total,
}: {
    peaks: number[];
    accent: string;
    start: number;
    end: number;
    total: number;
}) {
    const width = 400;
    const height = 60;
    const n = Math.max(peaks.length, 1);
    const step = width / n;
    let d = `M 0 ${height / 2}`;
    for (let i = 0; i < n; i += 1) {
        const y = height / 2 - (peaks[i] ?? 0) * (height / 2 - 2);
        d += ` L ${(i * step).toFixed(1)} ${y.toFixed(1)}`;
    }
    const startX = (start / total) * width;
    const endX = (end / total) * width;
    return (
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} aria-hidden="true">
            <path d={d} fill="none" stroke={accent} strokeWidth={1.2} opacity={0.8} />
            <rect x={0} y={0} width={startX} height={height} fill="rgba(0,0,0,0.18)" />
            <rect x={endX} y={0} width={width - endX} height={height} fill="rgba(0,0,0,0.18)" />
            <line x1={startX} y1={0} x2={startX} y2={height} stroke={accent} strokeWidth={2} />
            <line x1={endX} y1={0} x2={endX} y2={height} stroke={accent} strokeWidth={2} />
        </svg>
    );
}
