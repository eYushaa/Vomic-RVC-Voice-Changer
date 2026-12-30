import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore, type MotionKind } from "@/state/useSettingsStore";

export const MOTION_KINDS: MotionKind[] = ["pages", "lists", "controls", "recording"];

/** Whether this kind of thing may move: chosen in the settings, one by one or all at once. */
export const moves = (kind: MotionKind): boolean =>
    !useAppStore.getState().reducedMotion && useSettingsStore.getState().settings.appearance.motion[kind];

export function useMoves(kind: MotionKind): boolean {
    const calm = useAppStore((s) => s.reducedMotion);
    const on = useSettingsStore((s) => s.settings.appearance.motion[kind]);
    return !calm && on;
}
