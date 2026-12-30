import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { t } from "@/i18n";
import { allEffects, effectsByCategory } from "@/core/effects/catalog";
import type { EffectDefinition } from "@/core/effects/types";
import { EffectStrip } from "./EffectStrip";
import { AddEffectRow } from "./AddEffectRow";
import { filterEffects } from "./logic";
import { Calm } from "@/design/Calm";
import { staggerParent } from "@/design/motion";
import { useAppStore, type CategoryFilter } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useResizeObserver } from "@/hooks/useResizeObserver";
import { IconSearch, IconClose } from "@/components/icons";
import { EmptyState } from "@/components/ui";

const CHIPS: { key: CategoryFilter; label: string }[] = [
    { key: "all", get label() { return t("effects.all"); } },
    { key: "favorites", get label() { return t("effects.favorites"); } },
    { key: "basic", get label() { return t("effects.basic"); } },
    { key: "creative", get label() { return t("effects.creative"); } },
    { key: "downloaded", get label() { return t("effects.downloaded"); } },
    { key: "custom", get label() { return t("effects.custom"); } },
];

export interface EffectListProps {
    onOpenSettings: (id: string) => void;
}

/**
 * The left-hand strip collection: category chips, a lightweight search, then
 * the variable-width strips in a vertically scrolling track.
 */
export function EffectList({ onOpenSettings }: EffectListProps) {
    const activeEffectId = useAppStore((s) => s.activeEffectId);
    const setActiveEffect = useAppStore((s) => s.setActiveEffect);
    const categoryFilter = useAppStore((s) => s.categoryFilter);
    const setCategoryFilter = useAppStore((s) => s.setCategoryFilter);
    const searchQuery = useAppStore((s) => s.searchQuery);
    const setSearchQuery = useAppStore((s) => s.setSearchQuery);
    const favorites = useLibraryStore((s) => s.favorites);
    const installedPacks = useLibraryStore((s) => s.installedPacks);
    const presets = useLibraryStore((s) => s.presets);

    // Custom presets surface as extra strips under the Custom filter.
    const customEffects = useMemo<EffectDefinition[]>(
        () =>
            presets.map((p, i) => ({
                id: p.id,
                name: p.name,
                description: p.description,
                blurb: p.description,
                category: "custom" as const,
                accent: p.accent,
                width: p.width,
                icon: p.icon,
                index: allEffects.length + i + 1,
                chain: p.chain,
                intensity: p.intensity,
            })),
        [presets],
    );

    const source = useMemo(() => [...allEffects, ...customEffects], [customEffects]);

    const visible = useMemo(
        () => filterEffects(source, categoryFilter, searchQuery, favorites, installedPacks),
        [source, categoryFilter, searchQuery, favorites, installedPacks],
    );

    const { ref: trackRef } = useResizeObserver<HTMLDivElement>();
    const [focusId, setFocusId] = useState<string | null>(null);
    const focusEffect = source.find((e) => e.id === focusId) ?? null;

    const counts: Record<string, number> = useMemo(
        () => ({
            all: source.length,
            basic: effectsByCategory.basic.length,
            creative: effectsByCategory.creative.length,
            custom: customEffects.length,
            favorites: source.filter((e) => favorites.includes(e.id)).length,
            downloaded: source.filter((e) => installedPacks.includes(e.id)).length,
        }),
        [source, favorites, installedPacks, customEffects.length],
    );

    return (
        <div className="flex h-full min-h-0 flex-col gap-4">
            {/* chips + search */}
            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-1.5">
                    {CHIPS.map((chip) => {
                        const selected = categoryFilter === chip.key;
                        const count = counts[chip.key] ?? 0;
                        return (
                            <button
                                key={chip.key}
                                type="button"
                                onClick={() => setCategoryFilter(chip.key)}
                                className="rounded-[var(--vm-radius-pill)] transition-colors no-drag"
                                aria-pressed={selected}
                                style={{
                                    padding: "4px 11px",
                                    fontSize: "var(--vm-fs-micro)",
                                    background: selected ? "var(--vm-accent)" : "var(--vm-strip)",
                                    color: selected ? "var(--vm-accent-ink)" : "var(--vm-ink-2)",
                                    transitionDuration: "var(--vm-dur-quick)",
                                }}
                            >
                                {chip.label}
                                <span style={{ opacity: 0.55, marginInlineStart: 5 }}>{count}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="relative">
                    <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-3">
                        <IconSearch width={14} height={14} />
                    </span>
                    <input
                        type="search"
                        value={searchQuery}
                        placeholder={t("effects.search")}
                        aria-label={t("effects.search")}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] bg-transparent py-1.5 ps-8 pe-7 text-ink no-drag"
                        style={{ fontSize: "var(--vm-fs-desc)", background: "var(--vm-strip)" }}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            aria-label={t("effects.search.clear")}
                            className="absolute end-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink no-drag"
                            onClick={() => setSearchQuery("")}
                        >
                            <IconClose width={13} height={13} />
                        </button>
                    )}
                </div>
            </div>

            {/* strips */}
            <div
                ref={trackRef}
                className="vomic-strip-track min-h-0 flex-1 overflow-y-auto pe-2"
                role="list"
                aria-label={t("effects.list")}
            >
                {visible.length === 0 ? (
                    <EmptyState
                        title={t("effects.empty")}
                        description={
                            categoryFilter === "downloaded"
                                ? t("effects.empty.downloaded")
                                : t("effects.empty.other")
                        }
                        action={
                            <button
                                className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                                style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-desc)" }}
                                onClick={() => setCategoryFilter("all")}
                            >
                                {t("effects.showAll")}
                            </button>
                        }
                    />
                ) : (
                    <Calm kind="lists">
                    <motion.div
                        variants={staggerParent(0.028)}
                        initial="hidden"
                        animate="show"
                        className="flex flex-col"
                        style={{ gap: "var(--vm-strip-gap)" }}
                    >
                        {visible.map((effect, i) => (
                            <div key={effect.id} role="listitem">
                                <EffectStrip
                                    effect={effect}
                                    position={i}
                                    active={activeEffectId === effect.id}
                                    onSelect={(id) => {
                                        setActiveEffect(id);
                                        setFocusId(id);
                                    }}
                                    onOpenSettings={onOpenSettings}
                                />
                            </div>
                        ))}
                        <AddEffectRow position={visible.length} />
                    </motion.div>
                    </Calm>
                )}
            </div>

            {/* Focused-effect footnote — the selected effect stays pinned here. */}
            {focusEffect && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="vomic-tech"
                    aria-live="polite"
                    style={{ opacity: 0.7 }}
                >
                    {focusEffect.index}. {focusEffect.name} — {t("effects.modules", { count: focusEffect.chain.length })}
                </motion.div>
            )}
        </div>
    );
}
