import { AnimatePresence, motion } from "motion/react";
import { useAppStore } from "@/state/useAppStore";
import { spring } from "@/design/motion";
import { IconCheck, IconClose } from "@/components/icons";

const DOT: Record<string, string> = {
    info: "var(--vm-ink-2)",
    success: "var(--vm-accent)",
    error: "var(--vm-rec)",
};

/**
 * Renders the app-wide toast queue. Mount once, near the root. Notifications
 * are announced politely for screen readers via `aria-live`.
 */
export function Toaster() {
    const toasts = useAppStore((s) => s.toasts);
    const dismiss = useAppStore((s) => s.dismissToast);

    return (
        <div
            className="pointer-events-none fixed bottom-[calc(var(--vm-bottom-h)+18px)] left-1/2 z-[var(--vm-z-splash)] flex -translate-x-1/2 flex-col items-center gap-2"
            role="status"
            aria-live="polite"
        >
            <AnimatePresence>
                {toasts.map((t) => (
                    <motion.div
                        key={t.id}
                        layout
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.97 }}
                        transition={spring.enter}
                        className="pointer-events-auto flex items-center gap-2.5 rounded-[var(--vm-radius-pill)] border border-[var(--vm-line)] px-3.5 py-2"
                        style={{ background: "var(--vm-surface-raised)", boxShadow: "0 8px 24px rgba(0,0,0,0.16)" }}
                    >
                        <span className="shrink-0" style={{ color: DOT[t.kind] }}>
                            {t.kind === "success" ? (
                                <IconCheck width={14} height={14} />
                            ) : (
                                <span
                                    className="block rounded-full"
                                    style={{ width: 7, height: 7, background: DOT[t.kind] }}
                                />
                            )}
                        </span>
                        <span className="text-ink" style={{ fontSize: "var(--vm-fs-desc)" }}>
                            {t.message}
                        </span>
                        <button
                            className="vomic-iconbtn no-drag"
                            style={{ width: 20, height: 20 }}
                            aria-label="Dismiss notification"
                            onClick={() => dismiss(t.id)}
                        >
                            <IconClose width={12} height={12} />
                        </button>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
}
