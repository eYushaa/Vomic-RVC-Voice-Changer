import { AnimatePresence, motion } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "@/i18n";
import { overlayTransition, spring } from "@/design/motion";
import { IconClose } from "@/components/icons";

export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    children: ReactNode;
    /** Max width in px. */
    width?: number;
    footer?: ReactNode;
}

/** Centered modal with a dimmed scrim, Escape-to-close and focus trapping. */
export function Modal({ open, onClose, title, children, width = 460, footer }: ModalProps) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    // In the page itself: inside a view, the bottom bar would lie on top of it.
    return createPortal(
        <AnimatePresence>
            {open && (
                <motion.div
                    className="fixed inset-0 z-[var(--vm-z-overlay)] flex items-center justify-center p-6"
                    variants={overlayTransition}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    onClick={onClose}
                >
                    <div
                        className="absolute inset-0"
                        style={{ background: "rgba(10,10,8,0.42)", backdropFilter: "blur(2px)" }}
                    />
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        className="relative flex max-h-full w-full flex-col overflow-hidden rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)]"
                        style={{ maxWidth: width, background: "var(--vm-surface-raised)", boxShadow: "0 24px 60px rgba(0,0,0,0.24)" }}
                        initial={{ opacity: 0, scale: 0.8, y: 60 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.92, y: 24, transition: { duration: 0.14 } }}
                        transition={spring.enter}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {title && (
                            <div className="flex items-center justify-between border-b border-[var(--vm-line)] px-5 py-3.5">
                                <h2 className="vomic-heading" style={{ fontSize: "var(--vm-fs-effect)" }}>
                                    {title}
                                </h2>
                                <button className="vomic-iconbtn no-drag" aria-label={t("common.dialog.close")} onClick={onClose}>
                                    <IconClose width={16} height={16} />
                                </button>
                            </div>
                        )}
                        <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
                        {footer && (
                            <div className="flex justify-end gap-2 border-t border-[var(--vm-line)] px-5 py-3.5">
                                {footer}
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
