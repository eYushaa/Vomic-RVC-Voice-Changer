import { useLayoutEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import type { RecordingMeta } from "@/core/audio/types";
import { formatName } from "@/core/audio/recordingFormat";
import { deleteTake, revealTake } from "@/core/audio/takes";
import { Tooltip } from "@/components/ui";
import { IconExport, IconFolder, IconScissors, IconStar, IconTrash } from "@/components/icons";
import { formatBytes, formatDate, formatDurationShort } from "@/lib/format";
import { moves } from "@/design/moves";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { PlayButton } from "./PlayButton";
import { Waveform } from "./Waveform";

export interface TakeProps {
    recording: RecordingMeta;
    onExport: () => void;
    onTrim: () => void;
}

/** Off-screen until it has arrived: true for the take that is still flying. */
const useFlying = (id: string) => useAppStore((s) => s.newTake?.id === id && !s.newTake.landed);

function Name({ recording }: { recording: RecordingMeta }) {
    const rename = useLibraryStore((s) => s.renameRecording);
    const [editing, setEditing] = useState(false);
    if (editing) {
        return (
            <input
                defaultValue={recording.name}
                autoFocus
                aria-label={t("common.name")}
                className="w-full min-w-0 rounded-[var(--vm-radius-small)] border border-[var(--vm-line-strong)] bg-transparent px-1.5 py-0.5 text-ink no-drag"
                onBlur={(e) => {
                    rename(recording.id, e.target.value.trim() || recording.name);
                    setEditing(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                }}
            />
        );
    }
    return (
        <button
            dir="auto"
            className="block max-w-full truncate text-start text-ink no-drag"
            aria-label={t("recordings.rename", { name: recording.name })}
            onClick={() => setEditing(true)}
        >
            {recording.name}
        </button>
    );
}

function Actions({ recording, onExport, onTrim, onDelete }: TakeProps & { onDelete: () => void }) {
    const update = useLibraryStore((s) => s.updateRecording);
    const { favorite } = recording;
    return (
        <div className="flex shrink-0 items-center gap-0.5">
            <Tooltip label={favorite ? t("common.unfavourite") : t("common.favourite")}>
                <button
                    className="vomic-iconbtn no-drag"
                    aria-label={t("common.favourite")}
                    aria-pressed={favorite}
                    style={{ color: favorite ? "var(--vm-ink)" : undefined }}
                    onClick={() => update(recording.id, { favorite: !favorite })}
                >
                    <IconStar key={String(favorite)} className={favorite ? "vomic-pop" : undefined} width={16} height={16} fill={favorite ? "currentColor" : "none"} />
                </button>
            </Tooltip>
            <Tooltip label={t("recordings.trim")}>
                <button className="vomic-iconbtn no-drag" aria-label={t("recordings.trim")} onClick={onTrim}>
                    <IconScissors width={15} height={15} />
                </button>
            </Tooltip>
            <Tooltip label={t("common.export")}>
                <button className="vomic-iconbtn no-drag" aria-label={t("common.export")} onClick={onExport}>
                    <IconExport width={15} height={15} />
                </button>
            </Tooltip>
            <Tooltip label={t("common.folder.open")}>
                <button className="vomic-iconbtn no-drag" aria-label={t("common.folder.open")} onClick={() => revealTake(recording)}>
                    <IconFolder width={15} height={15} />
                </button>
            </Tooltip>
            <Tooltip label={t("common.delete")}>
                <button className="vomic-iconbtn no-drag" aria-label={t("common.delete")} onClick={onDelete}>
                    <IconTrash width={15} height={15} />
                </button>
            </Tooltip>
        </div>
    );
}

function Facts({ recording, date }: { recording: RecordingMeta; date?: boolean }) {
    return (
        <div className="flex min-w-0 items-center gap-3 whitespace-nowrap text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
            <span className="vomic-tech tabular">{formatDurationShort(recording.durationMs)}</span>
            {date && <span dir="auto">{formatDate(recording.createdAt)}</span>}
            <span dir="auto">{formatName(recording)}</span>
            <span dir="auto">{formatBytes(recording.bytes)}</span>
        </div>
    );
}

/** Where a row stands when its list opens: they come in one after the other. */
const enter = (entering: boolean, position: number) =>
    entering && position < 10 ? { className: "vomic-row-in", style: { animationDelay: `${position * 40}ms` } } : { className: "" };

/** Slides the row out and closes the gap before it is deleted. */
async function leave(row: HTMLElement | null, take: RecordingMeta) {
    if (row && typeof row.animate === "function" && moves("lists")) {
        const height = `${row.offsetHeight}px`;
        row.style.overflow = "hidden";
        await row.animate(
            [
                { height, opacity: 1, transform: "none" },
                { height, opacity: 0, transform: "translateX(-90px)", offset: 0.5 },
                { height: "0px", opacity: 0, transform: "translateX(-90px)" },
            ],
            { duration: 340, easing: "cubic-bezier(0.4, 0, 0.3, 1)", fill: "forwards" },
        ).finished.catch(() => undefined);
    }
    await deleteTake(take);
}

/** A recording across the whole width of the Recordings page. */
export function TakeRow({ position, entering, ...props }: TakeProps & { position: number; entering: boolean }) {
    const { recording } = props;
    const row = useRef<HTMLLIElement>(null);
    const flying = useFlying(recording.id);
    const fresh = useAppStore((s) => s.newTake?.id === recording.id);
    return (
        <li ref={row} {...enter(entering, position)}>
            <div className="pb-2">
                <div
                    data-take={recording.id}
                    className={`flex items-center gap-4 rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] px-4 py-3 ${fresh && !flying ? "vomic-land" : ""}`}
                    style={{ background: "var(--vm-surface)", opacity: flying ? 0 : 1 }}
                >
                    <PlayButton recording={recording} size={36} />
                    <div className="flex w-[284px] shrink-0 flex-col gap-1">
                        <Name recording={recording} />
                        <Facts recording={recording} date />
                    </div>
                    <Waveform
                        recording={recording}
                        height={40}
                        grown={!flying}
                        sprouting={fresh}
                        unfold={entering && !fresh ? 80 + Math.min(position, 10) * 40 : undefined}
                        className="min-w-[120px] flex-1"
                    />
                    <Actions {...props} onDelete={() => void leave(row.current, recording)} />
                </div>
            </div>
        </li>
    );
}

/** A recording in the side panel. The first one is `big`. */
export function TakeCard({ big, position, entering, ...props }: TakeProps & { big?: boolean; position: number; entering: boolean }) {
    const { recording } = props;
    const row = useRef<HTMLLIElement>(null);
    const flying = useFlying(recording.id);
    const fresh = useAppStore((s) => s.newTake?.id === recording.id);

    // Makes room for a new one first, so that the others move aside for it.
    useLayoutEffect(() => {
        const li = row.current;
        if (!li || !fresh || entering || typeof li.animate !== "function" || !moves("lists")) return;
        li.animate([{ height: "0px" }, { height: `${li.offsetHeight}px` }], { duration: 440, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <li ref={row} {...enter(entering, position)}>
            <div className="pb-2.5">
                <div
                    data-take={recording.id}
                    className={`flex flex-col gap-2 rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] px-3.5 pb-2 pt-3 ${fresh && !flying ? "vomic-land" : ""}`}
                    style={{ background: "var(--vm-surface)", opacity: flying ? 0 : 1 }}
                >
                    <div className="flex items-center gap-3">
                        <PlayButton recording={recording} size={big ? 42 : 34} />
                        <Waveform
                            recording={recording}
                            height={big ? 68 : 36}
                            grown={!flying}
                            sprouting={fresh}
                            unfold={entering && !fresh ? 80 + Math.min(position, 10) * 40 : undefined}
                            className="min-w-0 flex-1"
                        />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                            <Name recording={recording} />
                            <Facts recording={recording} />
                        </div>
                        <Actions {...props} onDelete={() => void leave(row.current, recording)} />
                    </div>
                </div>
            </div>
        </li>
    );
}
