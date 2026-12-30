import { motion } from "motion/react";
import { t } from "@/i18n";
import { IconPlus } from "@/components/icons";
import { useAppStore } from "@/state/useAppStore";
import { spring, way } from "@/design/motion";

export interface AddEffectRowProps {
    /** Position for the staggered entrance (last row). */
    position: number;
}

/** A slim, dashed row that opens Discover to browse more effects. */
export function AddEffectRow({ position }: AddEffectRowProps) {
    const setView = useAppStore((s) => s.setView);

    return (
        <motion.button
            type="button"
            onClick={() => setView("discover")}
            className="group flex w-full items-center gap-3 no-drag"
            style={{ height: "var(--vm-strip-h)", width: "46%" }}
            initial={{ opacity: 0, x: -14 * way() }}
            animate={{ opacity: 1, x: 0, transition: { ...spring.enter, delay: 0.18 + position * 0.028 } }}
        >
            <span
                className="flex h-full w-full items-center gap-2 px-4 transition-colors"
                style={{
                    borderRadius: "var(--vm-radius-strip)",
                    border: "1px dashed var(--vm-line-strong)",
                }}
            >
                <span className="text-ink-3 group-hover:text-ink" style={{ transitionDuration: "var(--vm-dur-quick)" }}>
                    <IconPlus width={16} height={16} />
                </span>
                <span className="text-ink-3 group-hover:text-ink-2" style={{ fontSize: "var(--vm-fs-desc)", transitionDuration: "var(--vm-dur-quick)" }}>
                    {t("effects.add")}
                </span>
            </span>
        </motion.button>
    );
}
