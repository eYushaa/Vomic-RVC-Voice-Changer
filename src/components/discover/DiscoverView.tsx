import { motion } from "motion/react";
import { t } from "@/i18n";
import type { DiscoverItem } from "@/core/effects/types";
import { FALLBACK_DISCOVER } from "./catalogFallback";
import { effectIcons, IconLock } from "@/components/icons";
import { fadeRise, staggerParent } from "@/design/motion";

/** What the pack library will look like. Nothing can be installed yet. */
export function DiscoverView() {
    return (
        <div className="flex h-full min-h-0 flex-col gap-5 px-[var(--vm-margin)] pb-4 pt-2">
            <header className="flex flex-wrap items-center gap-4">
                <h1 className="vomic-heading" style={{ fontSize: "var(--vm-fs-display)" }}>
                    {t("nav.discover")}
                </h1>
                <span
                    className="flex items-center gap-1.5 rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1 text-ink"
                    style={{ fontSize: "var(--vm-fs-body)", fontWeight: 600 }}
                >
                    <IconLock width={14} height={14} /> {t("common.soon")}
                </span>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto pe-2">
                <motion.ul
                    variants={staggerParent(0.03)}
                    initial="hidden"
                    animate="show"
                    aria-label={t("discover.locked")}
                    className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3"
                >
                    {FALLBACK_DISCOVER.map((item) => (
                        <LockedPack key={item.id} item={item} />
                    ))}
                </motion.ul>
            </div>
        </div>
    );
}

function LockedPack({ item }: { item: DiscoverItem }) {
    const Icon = effectIcons[item.icon] ?? effectIcons.sliders;
    return (
        <motion.li
            variants={fadeRise}
            aria-disabled="true"
            className="cursor-not-allowed select-none rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] p-4"
            style={{ background: "var(--vm-surface)" }}
        >
            <div className="flex items-center gap-3">
                <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--vm-radius-control)] text-ink-3"
                    style={{ background: "var(--vm-canvas-alt)" }}
                >
                    <Icon width={20} height={20} />
                </span>
                <h3 className="min-w-0 flex-1 truncate text-ink-2" style={{ fontWeight: 600 }}>
                    {item.name}
                </h3>
                <span className="shrink-0 text-ink-3">
                    <IconLock width={17} height={17} />
                </span>
            </div>
            <p className="mt-3 text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                {item.description}
            </p>
        </motion.li>
    );
}
