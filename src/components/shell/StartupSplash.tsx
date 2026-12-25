import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/icons";
import { spring } from "@/design/motion";
import { useAppStore } from "@/state/useAppStore";

/**
 * The ~1 second, non-blocking startup flourish from spec §19: the wordmark
 * fades in over the canvas while the microphone, strips and accent transition
 * run behind it. It never blocks input and disappears on its own.
 */
export function StartupSplash() {
    const [visible, setVisible] = useState(true);
    const reduced = useAppStore((s) => s.reducedMotion);
    const startupComplete = useAppStore((s) => s.startupComplete);

    useEffect(() => {
        const dwell = reduced || startupComplete ? 620 : 980;
        const t = window.setTimeout(() => setVisible(false), dwell);
        return () => window.clearTimeout(t);
    }, [reduced, startupComplete]);

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    className="pointer-events-none fixed inset-0 z-[var(--vm-z-splash)] flex items-center justify-center"
                    initial={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0.01 : 0.42, ease: [0.22, 1, 0.36, 1] }}
                >
                    <motion.span
                        className="vomic-wordmark flex items-center"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={reduced ? { duration: 0 } : spring.enter}
                    >
                        <Wordmark className="h-[34px] w-auto" />
                    </motion.span>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
