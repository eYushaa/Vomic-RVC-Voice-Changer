import { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { togglePlayback } from "@/core/audio/playback";
import type { RecordingMeta } from "@/core/audio/types";
import { formatBytes, formatDate, formatDurationShort } from "@/lib/format";
import { EmptyState, Modal, Segmented, Slider, Tooltip } from "@/components/ui";
import {
    IconPlay,
    IconPause,
    IconStar,
    IconTrash,
    IconExport,
    IconFolder,
    IconSearch,
} from "@/components/icons";
import { fadeRise, staggerParent } from "@/design/motion";

type SortKey = "date" | "duration" | "effect";

/** Recordings list with waveform previews, rename, favourite, trim, export. */
export function RecordingsView() {
    const recordings = useLibraryStore((s) => s.recordings);
    const renameRecording = useLibraryStore((s) => s.renameRecording);
    const removeRecording = useLibraryStore((s) => s.removeRecording);
    const updateRecording = useLibraryStore((s) => s.updateRecording);
    const playingId = useLibraryStore((s) => s.playingId);

    const [query, setQuery] = useState("");
    const [sort, setSort] = useState<SortKey>("date");
    const [exportTarget, setExportTarget] = useState<RecordingMeta | null>(null);
    const [trimTarget, setTrimTarget] = useState<RecordingMeta | null>(null);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = recordings.filter((r) => r.name.toLowerCase().includes(q));
        return filtered.sort((a, b) => {
            if (sort === "date") return b.createdAt.localeCompare(a.createdAt);
            if (sort === "duration") return b.durationMs - a.durationMs;
            return (a.effectId ?? "").localeCompare(b.effectId ?? "");
        });
    }, [recordings, query, sort]);

    const toggleFavorite = (r: RecordingMeta) => {
        updateRecording(r.id, { favorite: !r.favorite });
    };

    const handleDelete = async (r: RecordingMeta) => {
        removeRecording(r.id);
        if (isTauri()) await bridge.deleteRecording(r.id).catch(() => undefined);
    };

    return (
        <div className="flex h-full min-h-0 flex-col gap-5 px-[var(--vm-margin)] pb-4 pt-2">
            <header className="flex items-center justify-between gap-4">
                <h1 className="vomic-heading" style={{ fontSize: "var(--vm-fs-display)" }}>
                    Recordings
                </h1>
                <div className="flex items-center gap-3">
                    <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3">
                            <IconSearch width={14} height={14} />
                        </span>
                        <input
                            type="search"
                            value={query}
                            aria-label="Search recordings"
                            placeholder="Search"
                            onChange={(e) => setQuery(e.target.value)}
                            className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] py-1.5 pl-8 pr-3 text-ink no-drag"
                            style={{ background: "var(--vm-strip)", fontSize: "var(--vm-fs-desc)" }}
                        />
                    </div>
                    <Segmented
                        size="sm"
                        value={sort}
                        onChange={(v) => setSort(v)}
                        aria-label="Sort recordings"
                        options={[
                            { value: "date", label: "Date" },
                            { value: "duration", label: "Duration" },
                            { value: "effect", label: "Effect" },
                        ]}
                    />
                </div>
            </header>

            {/* Top padding gives the row tooltips room so the scroller never clips them. */}
            <div className="-mt-5 min-h-0 flex-1 overflow-y-auto pb-6 pr-2 pt-7">
                {visible.length === 0 ? (
                    <EmptyState
                        title="No recordings yet"
                        description="Hit the record button in the control bar and your takes will collect here."
                    />
                ) : (
                    <motion.ul
                        variants={staggerParent(0.03)}
                        initial="hidden"
                        animate="show"
                        className="flex flex-col gap-2"
                    >
                        {visible.map((r) => (
                            <motion.li key={r.id} variants={fadeRise}>
                                <RecordingRow
                                    recording={r}
                                    playing={playingId === r.id}
                                    onTogglePlay={() => void togglePlayback(r)}
                                    onRename={(name) => renameRecording(r.id, name)}
                                    onFavorite={() => toggleFavorite(r)}
                                    onDelete={() => void handleDelete(r)}
                                    onExport={() => setExportTarget(r)}
                                    onTrim={() => setTrimTarget(r)}
                                    onReveal={() => {
                                        if (isTauri()) void bridge.revealInFolder(r.path).catch(() => undefined);
                                    }}
                                />
                            </motion.li>
                        ))}
                    </motion.ul>
                )}
            </div>

            {exportTarget && (
                <ExportDialog recording={exportTarget} onClose={() => setExportTarget(null)} />
            )}
            {trimTarget && <TrimDialog recording={trimTarget} onClose={() => setTrimTarget(null)} />}
        </div>
    );
}

function RecordingRow({
    recording,
    playing,
    onTogglePlay,
    onRename,
    onFavorite,
    onDelete,
    onExport,
    onTrim,
    onReveal,
}: {
    recording: RecordingMeta;
    playing: boolean;
    onTogglePlay: () => void;
    onRename: (name: string) => void;
    onFavorite: () => void;
    onDelete: () => void;
    onExport: () => void;
    onTrim: () => void;
    onReveal: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(recording.name);
    const inputRef = useRef<HTMLInputElement>(null);

    return (
        <div
            className="flex items-center gap-4 rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] px-4 py-3"
            style={{ background: "var(--vm-surface)" }}
        >
            <button
                className="vomic-iconbtn no-drag shrink-0"
                aria-label={playing ? "Pause" : "Play"}
                onClick={onTogglePlay}
            >
                {playing ? <IconPause width={18} height={18} /> : <IconPlay width={18} height={18} />}
            </button>

            <span
                className="h-8 w-1 shrink-0 rounded-full"
                style={{ background: recording.accent }}
                aria-hidden="true"
            />

            <div className="flex min-w-0 flex-1 flex-col gap-1">
                {editing ? (
                    <input
                        ref={inputRef}
                        defaultValue={draft}
                        autoFocus
                        className="rounded-[var(--vm-radius-small)] border border-[var(--vm-line-strong)] bg-transparent px-1.5 py-0.5 text-ink no-drag"
                        onBlur={(e) => {
                            setDraft(e.target.value);
                            onRename(e.target.value || recording.name);
                            setEditing(false);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                    />
                ) : (
                    <Tooltip label="Rename">
                        <button
                            className="truncate text-left text-ink no-drag"
                            aria-label={`Rename ${recording.name}`}
                            onClick={() => setEditing(true)}
                        >
                            {recording.name}
                        </button>
                    </Tooltip>
                )}
                <div className="flex items-center gap-3 text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    <span className="vomic-tech tabular">{formatDurationShort(recording.durationMs)}</span>
                    <span>{formatDate(recording.createdAt)}</span>
                    <span>{recording.format.toUpperCase()} · {recording.bitDepth}-bit</span>
                    <span>{formatBytes(recording.bytes)}</span>
                </div>
            </div>

            <Waveform peaks={recording.peaks} accent={recording.accent} playing={playing} />

            <div className="flex shrink-0 items-center gap-0.5">
                <Tooltip label={recording.favorite ? "Unfavourite" : "Favourite"}>
                    <button
                        className="vomic-iconbtn no-drag"
                        aria-label="Favourite"
                        style={{ color: recording.favorite ? "var(--vm-accent)" : undefined }}
                        onClick={onFavorite}
                    >
                        <IconStar width={16} height={16} />
                    </button>
                </Tooltip>
                <Tooltip label="Trim">
                    <button className="vomic-iconbtn no-drag" aria-label="Trim" onClick={onTrim}>
                        <span className="vomic-tech" style={{ fontSize: "var(--vm-fs-micro)" }}>TRIM</span>
                    </button>
                </Tooltip>
                <Tooltip label="Export">
                    <button className="vomic-iconbtn no-drag" aria-label="Export" onClick={onExport}>
                        <IconExport width={15} height={15} />
                    </button>
                </Tooltip>
                <Tooltip label="Open folder">
                    <button className="vomic-iconbtn no-drag" aria-label="Open folder" onClick={onReveal}>
                        <IconFolder width={15} height={15} />
                    </button>
                </Tooltip>
                <Tooltip label="Delete">
                    <button className="vomic-iconbtn no-drag" aria-label="Delete" onClick={onDelete}>
                        <IconTrash width={15} height={15} />
                    </button>
                </Tooltip>
            </div>
        </div>
    );
}

/** SVG waveform rendered from stored peak samples. */
function Waveform({ peaks, accent, playing }: { peaks: number[]; accent: string; playing: boolean }) {
    const width = 180;
    const height = 30;
    const n = Math.max(peaks.length, 1);
    const path = useMemo(() => {
        const step = width / n;
        let d = `M 0 ${height / 2}`;
        for (let i = 0; i < n; i += 1) {
            const y = height / 2 - (peaks[i] ?? 0) * (height / 2 - 1);
            d += ` L ${(i * step).toFixed(1)} ${y.toFixed(1)}`;
        }
        return d;
    }, [peaks, n]);
    return (
        <svg width={width} height={height} className="shrink-0" aria-hidden="true">
            <path d={path} fill="none" stroke={accent} strokeWidth={1.2} opacity={playing ? 1 : 0.7} />
        </svg>
    );
}

function ExportDialog({ recording, onClose }: { recording: RecordingMeta; onClose: () => void }) {
    const [format, setFormat] = useState<RecordingMeta["format"]>(recording.format);
    const [bitDepth, setBitDepth] = useState(recording.bitDepth);
    const [sampleRate, setSampleRate] = useState(recording.sampleRate);
    const pushToast = useAppStore((s) => s.pushToast);

    const run = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: "Export uses the native backend." });
            onClose();
            return;
        }
        try {
            const { save } = await import("@tauri-apps/plugin-dialog");
            const dest = await save({
                title: "Export recording",
                defaultPath: `${recording.name}.${format}`,
                filters: [{ name: format.toUpperCase(), extensions: [format] }],
            });
            // Cancelled the file picker: keep the dialog open so nothing is lost.
            if (!dest) return;
            const path = await bridge.exportRecording(recording.id, format, bitDepth, sampleRate, dest);
            pushToast({ kind: "success", message: `Exported to ${path}` });
            void bridge.revealInFolder(path).catch(() => undefined);
        } catch (err) {
            const detail =
                err instanceof Error
                    ? err.message
                    : typeof err === "string"
                      ? err
                      : err && typeof err === "object" && "message" in err
                        ? String((err as { message: unknown }).message)
                        : "";
            pushToast({ kind: "error", message: detail ? `Export failed: ${detail}` : "Export failed." });
        }
        onClose();
    };

    return (
        <Modal
            open
            onClose={onClose}
            title="Export recording"
            footer={
                <>
                    <button className="vomic-iconbtn no-drag" onClick={onClose} aria-label="Cancel">
                        <span style={{ padding: "0 8px" }}>Cancel</span>
                    </button>
                    <button
                        className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                        style={{ background: "var(--vm-accent)" }}
                        onClick={() => void run()}
                    >
                        Export
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                <Segmented
                    label="Format"
                    value={format}
                    onChange={(v) => setFormat(v)}
                    options={[
                        { value: "wav", label: "WAV" },
                        { value: "flac", label: "FLAC" },
                        { value: "mp3", label: "MP3" },
                        { value: "ogg", label: "OGG" },
                    ]}
                />
                <Segmented
                    label="Bit depth"
                    value={bitDepth}
                    onChange={(v) => setBitDepth(v as 16 | 24 | 32)}
                    disabled={format !== "wav" && format !== "flac"}
                    options={[
                        { value: 16, label: "16" },
                        { value: 24, label: "24" },
                        { value: 32, label: "32" },
                    ]}
                />
                <Segmented
                    label="Sample rate"
                    value={sampleRate}
                    onChange={(v) => setSampleRate(v)}
                    options={[
                        { value: 44100, label: "44.1k" },
                        { value: 48000, label: "48k" },
                        { value: 96000, label: "96k" },
                    ]}
                />
            </div>
        </Modal>
    );
}

function TrimDialog({ recording, onClose }: { recording: RecordingMeta; onClose: () => void }) {
    const total = recording.durationMs;
    const [start, setStart] = useState(0);
    const [end, setEnd] = useState(total);
    const updateRecording = useLibraryStore((s) => s.updateRecording);
    const pushToast = useAppStore((s) => s.pushToast);

    const run = async () => {
        if (!isTauri()) {
            // Optimistic local trim so the UI reflects intent even in the browser.
            updateRecording(recording.id, { durationMs: end - start });
            pushToast({ kind: "info", message: "Trim applied locally; native backend will re-render." });
            onClose();
            return;
        }
        try {
            const meta = await bridge.trimRecording(recording.id, start, end);
            updateRecording(recording.id, { ...meta, name: recording.name, favorite: recording.favorite });
            pushToast({ kind: "success", message: "Trimmed." });
        } catch {
            pushToast({ kind: "error", message: "Trim failed." });
        }
        onClose();
    };

    return (
        <Modal
            open
            onClose={onClose}
            title="Trim recording"
            footer={
                <button
                    className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                    style={{ background: "var(--vm-accent)" }}
                    onClick={() => void run()}
                >
                    Apply
                </button>
            }
        >
            <div className="flex flex-col gap-5">
                <WaveformWithHandles peaks={recording.peaks} accent={recording.accent} start={start} end={end} total={total} />
                <Slider
                    label="In"
                    value={start}
                    min={0}
                    max={total}
                    step={10}
                    digits={0}
                    unit="ms"
                    onChange={(v) => setStart(Math.min(v, end - 50))}
                />
                <Slider
                    label="Out"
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
