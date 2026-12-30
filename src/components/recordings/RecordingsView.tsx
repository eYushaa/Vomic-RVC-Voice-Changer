import { useMemo, useState } from "react";
import { t } from "@/i18n";
import { useLibraryStore } from "@/state/useLibraryStore";
import type { RecordingMeta } from "@/core/audio/types";
import { EmptyState, Segmented } from "@/components/ui";
import { IconSearch } from "@/components/icons";
import { ExportDialog, TrimDialog } from "./dialogs";
import { Rows } from "./Rows";
import { TakeRow } from "./TakeCard";

type SortKey = "date" | "duration" | "effect";

/** Recordings list with waveform previews, rename, favourite, trim, export. */
export function RecordingsView() {
    const recordings = useLibraryStore((s) => s.recordings);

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

    return (
        <div className="flex h-full min-h-0 flex-col gap-5 px-[var(--vm-margin)] pb-4 pt-2">
            <header className="flex items-center justify-between gap-4">
                <h1 className="vomic-heading" style={{ fontSize: "var(--vm-fs-display)" }}>
                    {t("recordings.title")}
                </h1>
                <div className="flex items-center gap-3">
                    <div className="relative">
                        <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-3">
                            <IconSearch width={14} height={14} />
                        </span>
                        <input
                            type="search"
                            value={query}
                            aria-label={t("recordings.search")}
                            placeholder={t("common.search")}
                            onChange={(e) => setQuery(e.target.value)}
                            className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] py-1.5 ps-8 pe-3 text-ink no-drag"
                            style={{ background: "var(--vm-strip)", fontSize: "var(--vm-fs-desc)" }}
                        />
                    </div>
                    <Segmented
                        size="sm"
                        value={sort}
                        onChange={(v) => setSort(v)}
                        aria-label={t("recordings.sort")}
                        options={[
                            { value: "date", label: t("recordings.sort.date") },
                            { value: "duration", label: t("recordings.sort.duration") },
                            { value: "effect", label: t("recordings.sort.effect") },
                        ]}
                    />
                </div>
            </header>

            {visible.length === 0 ? (
                <EmptyState
                    title={t("recordings.none")}
                    description={t("recordings.none.hint")}
                />
            ) : (
                // The padding gives the tooltips of the first row room.
                <Rows items={visible} guess={76} aria-label={t("recordings.title")} className="-mt-5 min-h-0 flex-1 pb-6 pe-2 pt-7">
                    {(take, i, entering) => (
                        <TakeRow
                            key={take.id}
                            recording={take}
                            position={i}
                            entering={entering}
                            onExport={() => setExportTarget(take)}
                            onTrim={() => setTrimTarget(take)}
                        />
                    )}
                </Rows>
            )}

            {exportTarget && (
                <ExportDialog recording={exportTarget} onClose={() => setExportTarget(null)} />
            )}
            {trimTarget && <TrimDialog recording={trimTarget} onClose={() => setTrimTarget(null)} />}
        </div>
    );
}

