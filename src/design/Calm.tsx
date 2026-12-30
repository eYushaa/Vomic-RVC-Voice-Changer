import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";
import type { MotionKind } from "@/state/useSettingsStore";
import { useMoves } from "./moves";

/** What is inside moves only if its kind may: see Settings → Appearance. */
export function Calm({ kind, children }: { kind: MotionKind; children: ReactNode }) {
    return <MotionConfig reducedMotion={useMoves(kind) ? "never" : "always"}>{children}</MotionConfig>;
}
