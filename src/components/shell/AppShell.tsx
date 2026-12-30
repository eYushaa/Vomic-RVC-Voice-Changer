import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, MotionGlobalConfig } from "motion/react";
import { TitleBar } from "./TitleBar";
import { BottomBar } from "./BottomBar";
import { ThemeController } from "./ThemeController";
import { viewTransition } from "@/design/motion";
import { MOTION_KINDS, useMoves } from "@/design/moves";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { ensureGrain } from "@/lib/grain";
import { useAudioController } from "@/core/audio/useAudioController";

const PAGES = ["effects", "recordings", "voicelab", "discover", "settings"];

export interface AppShellProps {
    /** The active view element, already keyed by view name. */
    view: ReactNode;
    viewKey: string;
}

/**
 * Top-level frame: the warm canvas with grain + ambient layers, the title bar,
 * the transitioning view and the bottom control bar. Wires the theme controller
 * and starts the audio engine on first interaction.
 */
export function AppShell({ view, viewKey }: AppShellProps) {
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const setReducedMotion = useAppStore((s) => s.setReducedMotion);
    const controller = useAudioController();
    const lively = useMoves("pages");
    const kinds = useSettingsStore((s) => s.settings.appearance.motion);

    // Mirror the settings store's appearance options into the app store so the
    // canvas + controller stay reactive to the same source of truth.
    const appearance = useSettingsStore((s) => s.settings.appearance);
    useEffect(() => {
        useAppStore.getState().setTheme(appearance.theme);
        setReducedMotion(appearance.reducedMotion);
        useAppStore.getState().setInterfaceScale(appearance.interfaceScale);
        useAppStore.getState().setVisualizationSensitivity(appearance.visualizationSensitivity);
    }, [appearance, setReducedMotion]);

    // Render the grain texture token as soon as we mount.
    useEffect(() => {
        ensureGrain();
    }, []);

    // Seed <html> attributes before paint for the very first frame.
    useEffect(() => {
        const root = document.documentElement;
        root.dataset.reducedMotion = String(reducedMotion);
        // Read by motion.css.
        root.dataset.still = MOTION_KINDS.filter((kind) => reducedMotion || !kinds[kind]).join(" ");
        MotionGlobalConfig.skipAnimations = reducedMotion;
    }, [reducedMotion, kinds]);

    // Attempt a non-blocking engine start once the UI is interactive. Routed
    // through the controller so it seeds the *user's* configured devices (a
    // direct engine.start() here would race `ensureStarted` and force defaults).
    // The ref guard keeps the one-shot listener mounted across the controller's
    // identity changes instead of tearing it down before the user's first click.
    const startArmed = useRef(false);
    useEffect(() => {
        if (startArmed.current) return;
        startArmed.current = true;
        const start = () => {
            void controller.ensureStarted().catch(() => undefined);
        };
        window.addEventListener("pointerdown", start, { once: true });
        return () => window.removeEventListener("pointerdown", start);
    }, [controller]);

    // Pages lie side by side in the order of the title bar.
    const page = useRef(viewKey);
    const side = useRef(1);
    if (page.current !== viewKey) {
        side.current = Math.sign(PAGES.indexOf(viewKey) - PAGES.indexOf(page.current)) || 1;
        page.current = viewKey;
    }

    const way = lively ? side.current : 0;

    return (
        <div className="vomic-canvas flex h-full w-full flex-col overflow-hidden">
            <div className="vomic-grain" aria-hidden="true" />
            <div className="vomic-ambient" aria-hidden="true" />

            <ThemeController />
            <TitleBar />

            <main className="relative z-[var(--vm-z-content)] min-h-0 flex-1">
                <AnimatePresence mode="wait" custom={way}>
                    <motion.div
                        key={viewKey}
                        custom={way}
                        variants={viewTransition}
                        initial="hidden"
                        animate="show"
                        exit="exit"
                        className="h-full"
                    >
                        {view}
                    </motion.div>
                </AnimatePresence>
            </main>

            <BottomBar />
        </div>
    );
}
