import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getVersion } from "@tauri-apps/api/app";
import { t } from "@/i18n";
import { IconComicStar } from "@/components/icons";
import { isFirstStart } from "@/components/tour/useTour";
import { isTauri } from "@/core/audio/tauri-bridge";
import { openRepository } from "@/core/links";
import { spring } from "@/design/motion";
import { storage } from "@/state/persist";
import { useAppStore } from "@/state/useAppStore";
import { layoutChosen, useSettingsStore } from "@/state/useSettingsStore";

const VERSION = "version";
const STARRED = "starred";
/** After the splash or the choice of a layout, and a first look at the app. */
const AFTER_MS = 2_500;

/** Asks for a star on GitHub at the first start after an update. */
export function StarNotice() {
    const [open, setOpen] = useState(false);
    // Versions up to 2.0.1 did not note which one they were, but that the tour was
    // seen. Read before the tour of a first start opens and notes the same.
    const [known] = useState(() => !isFirstStart());
    const reduced = useAppStore((s) => s.reducedMotion);
    const chosen = useSettingsStore(layoutChosen);

    useEffect(() => {
        if (!chosen || !isTauri()) return;
        let timer = 0;
        let active = true;
        void getVersion()
            .then((version) => {
                if (!active) return;
                const before = storage.get<string | null>(VERSION, null);
                const updated = before === null ? known : before !== version;
                if (!updated || storage.get(STARRED, false)) {
                    storage.set(VERSION, version);
                    return;
                }
                timer = window.setTimeout(() => {
                    storage.set(VERSION, version);
                    setOpen(true);
                }, AFTER_MS);
            })
            .catch(() => undefined);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [known, chosen]);

    const star = () => {
        storage.set(STARRED, true);
        openRepository();
        setOpen(false);
    };

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    role="status"
                    aria-label={t("star.label")}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={spring.enter}
                    className="fixed bottom-[calc(var(--vm-bottom-h)+18px)] end-[var(--vm-margin)] z-[var(--vm-z-overlay)] flex w-[360px] max-w-[calc(100vw-2*var(--vm-margin))] items-center gap-4 rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] px-4 py-3.5 no-drag"
                    style={{ background: "var(--vm-surface-raised)", boxShadow: "0 8px 24px rgba(0,0,0,0.16)" }}
                >
                    <motion.span
                        className="shrink-0"
                        initial={reduced ? false : { scale: 0, rotate: -144 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: "spring", stiffness: 170, damping: 12, delay: 0.2 }}
                    >
                        <IconComicStar width={66} height={66} />
                    </motion.span>
                    <div className="flex min-w-0 flex-col gap-2.5">
                        <p className="text-ink" style={{ fontWeight: 600 }}>
                            {t("star.text")}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={star}
                                className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink no-drag"
                                style={{ fontSize: "var(--vm-fs-desc)", fontWeight: 600 }}
                            >
                                {t("star.button")}
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-ink-2 hover:text-ink"
                                style={{ fontSize: "var(--vm-fs-desc)" }}
                            >
                                {t("common.later")}
                            </button>
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
