import { AnimatePresence, motion } from "motion/react";
import { EffIcon } from "@/components/icons";
import { Slider, Toggle } from "@/components/ui";
import { setNoiseFilter, useNoiseFilter } from "./noiseFilter";

/**
 * Noise filter for the microphone. It comes before the AI voice and every
 * effect, so it can be combined with all of them.
 */
export function NoiseFilterCard() {
    const { on, amount } = useNoiseFilter();
    return (
        <section
            aria-label="Noise filter"
            data-tour="noise"
            className="shrink-0 rounded-[var(--vm-radius-control)] border px-4 py-2.5"
            style={{
                background: "var(--vm-strip)",
                borderColor: on ? "var(--vm-accent)" : "var(--vm-line)",
                transition: "border-color 200ms",
            }}
        >
            <div className="flex items-center gap-3">
                <EffIcon name="hush" width={20} height={20} className="shrink-0" />
                <span className="min-w-0 flex-1 text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                    Noise filter
                </span>
                <Toggle checked={on} onChange={(next) => setNoiseFilter({ on: next })} aria-label="Noise filter" />
            </div>
            <AnimatePresence initial={false}>
                {on && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        style={{ overflow: "hidden" }}
                    >
                        <div className="px-0.5 pb-1.5 pt-2.5">
                            <Slider
                                label="Strength"
                                value={amount}
                                min={0}
                                max={1}
                                step={0.05}
                                digits={0}
                                unit="%"
                                onChange={(next) => setNoiseFilter({ amount: next })}
                                aria-label="Noise filter strength"
                            />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    );
}
