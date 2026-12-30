import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import { t } from "@/i18n";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { useAppStore } from "@/state/useAppStore";
import { layoutChosen, useSettingsStore } from "@/state/useSettingsStore";
import { place, type Box, type Size } from "./place";
import { useCalm } from "./scenes";
import { STEPS, isCable, type TourStep } from "./steps";
import { isFirstStart, useTour } from "./useTour";

const PAD = 8;
const CARD_WIDTH = 330;
/** After the start-up splash has gone. */
const FIRST_START_DELAY_MS = 1500;
const VB_CABLE = "https://vb-audio.com/Cable/";

/** The control with whatever menu it has open, and some air around it. */
function measure(target: string | undefined): Box | null {
    const element = target ? document.querySelector(`[data-tour="${target}"]`) : null;
    if (!element) return null;
    const boxes = [element, ...element.querySelectorAll('[role="listbox"]')].map((e) => e.getBoundingClientRect());
    const x = Math.min(...boxes.map((b) => b.left)) - PAD;
    const y = Math.min(...boxes.map((b) => b.top)) - PAD;
    return {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(Math.max(...boxes.map((b) => b.right)) + PAD - x),
        height: Math.round(Math.max(...boxes.map((b) => b.bottom)) + PAD - y),
    };
}

/** Follows the control and the card while cards unfold and menus open. */
function useLayout(target: string | undefined, card: React.RefObject<HTMLElement | null>) {
    const [layout, setLayout] = useState<{ hole: Box | null; card: Size; view: Size }>(() => ({
        hole: measure(target),
        card: { width: CARD_WIDTH, height: 280 },
        view: { width: window.innerWidth, height: window.innerHeight },
    }));
    useEffect(() => {
        let raf = 0;
        let shown = "";
        const follow = () => {
            const next = {
                hole: measure(target),
                card: { width: CARD_WIDTH, height: card.current?.offsetHeight || 280 },
                view: { width: window.innerWidth, height: window.innerHeight },
            };
            const key = JSON.stringify(next);
            if (key !== shown) {
                shown = key;
                setLayout(next);
            }
            raf = requestAnimationFrame(follow);
        };
        follow();
        return () => cancelAnimationFrame(raf);
    }, [target, card]);
    return layout;
}

/**
 * The guided tour: a light on one real control after the other, and a card that
 * asks to try it. The controls stay usable; only they do, so that a stray click
 * does not lead away. Opens by itself the first time Vomic starts.
 */
export function Tour() {
    const step = useTour((s) => s.step);
    const view = useAppStore((s) => s.view);
    const chosen = useSettingsStore(layoutChosen);

    useEffect(() => {
        if (!chosen || !isFirstStart()) return;
        const timer = window.setTimeout(() => useTour.getState().start(), FIRST_START_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [chosen]);

    const current = step === null ? undefined : STEPS[step];
    return (
        <AnimatePresence>
            {current && view === "effects" && <TourOverlay key="tour" step={current} index={step!} />}
            {current && view !== "effects" && (
                <motion.button
                    key="back"
                    type="button"
                    className="fixed bottom-[100px] left-1/2 z-[var(--vm-z-tour)] rounded-[var(--vm-radius-pill)] px-4 py-2 no-drag"
                    style={{ background: "var(--vm-accent)", color: "var(--vm-accent-ink)", fontSize: "var(--vm-fs-desc)", x: "-50%" }}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 12 }}
                    onClick={() => useAppStore.getState().setView("effects")}
                >
                    {t("tour.back")}
                </motion.button>
            )}
        </AnimatePresence>
    );
}

function TourOverlay({ step, index }: { step: TourStep; index: number }) {
    const { go, close } = useTour.getState();
    const calm = useCalm();
    const cardRef = useRef<HTMLDivElement>(null);
    const { hole, card, view } = useLayout(step.target, cardRef);
    const [doneStep, setDoneStep] = useState<number | null>(null);
    const [nudge, setNudge] = useState(0);
    const done = doneStep === index;
    const last = index === STEPS.length - 1;

    useEffect(() => step.watch?.(() => setDoneStep(index)), [step, index]);

    useEffect(() => {
        cardRef.current?.focus({ preventScroll: true });
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !document.querySelector('[role="listbox"]')) close();
            // Elsewhere the arrows belong to the slider or list in use.
            if (!cardRef.current?.contains(document.activeElement)) return;
            if (e.key === "ArrowRight" && !last) go(index + 1);
            if (e.key === "ArrowLeft" && index > 0) go(index - 1);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [index, last, go, close]);

    const move: Transition = calm ? { duration: 0 } : { type: "spring", stiffness: 210, damping: 28 };
    const at = place(hole, card, view);
    // Without a control the light closes in the middle.
    const light = hole ?? { x: view.width / 2, y: view.height / 2, width: 0, height: 0 };
    const { Scene } = step;

    return (
        <motion.div
            className="pointer-events-none fixed inset-0 z-[var(--vm-z-tour)] overflow-hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0 : 0.3 }}
        >
            <motion.div
                className="absolute left-0 top-0"
                style={{ borderRadius: 16, boxShadow: "0 0 0 200vmax rgba(12, 12, 10, 0.62)" }}
                initial={false}
                animate={{ ...light }}
                transition={move}
            >
                {hole && (
                    <motion.div
                        key={`${index}-${nudge}`}
                        className="absolute inset-0"
                        style={{ borderRadius: 16, border: "2px solid var(--vm-accent)" }}
                        animate={calm || done ? { opacity: 1 } : { opacity: [1, 0.25, 1], scale: nudge ? [1, 1.03, 1] : 1 }}
                        transition={{ duration: nudge ? 0.5 : 1.6, repeat: calm || done || nudge ? 0 : Infinity }}
                    />
                )}
            </motion.div>

            {/* Around the light clicks do nothing but point back to it. */}
            {around(hole, view).map((box, i) => (
                <div
                    key={i}
                    className="pointer-events-auto absolute"
                    style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
                    onClick={() => setNudge((n) => n + 1)}
                />
            ))}

            <motion.div
                ref={cardRef}
                role="dialog"
                aria-labelledby="tour-title"
                aria-describedby="tour-text"
                tabIndex={-1}
                className="pointer-events-auto absolute left-0 top-0 rounded-[var(--vm-radius-surface)] border p-5 outline-none no-drag"
                style={{
                    width: CARD_WIDTH,
                    background: "var(--vm-surface-raised)",
                    borderColor: "var(--vm-line-strong)",
                    boxShadow: "0 18px 50px rgba(0, 0, 0, 0.3)",
                }}
                initial={{ ...at, scale: 0.94 }}
                animate={{ ...at, scale: 1 }}
                transition={move}
            >
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={index}
                        initial={{ opacity: 0, x: calm ? 0 : 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: calm ? 0 : -16 }}
                        transition={{ duration: calm ? 0 : 0.16 }}
                    >
                        <Scene />
                        <h2 id="tour-title" className="mt-3 text-ink" style={{ fontSize: 19, fontWeight: 650 }}>
                            {step.title}
                        </h2>
                        <p id="tour-text" className="mt-1 text-ink-2" style={{ fontSize: "var(--vm-fs-body)", lineHeight: 1.5 }}>
                            {step.text}
                        </p>
                        {step.target === "output" && <GetCable />}
                        {step.task && <Task words={step.task} done={done} />}
                    </motion.div>
                </AnimatePresence>

                <div className="mt-4 flex items-center justify-between">
                    <div className="flex gap-1.5" role="img" aria-label={t("tour.step", { step: index + 1, count: STEPS.length })}>
                        {STEPS.map((s, i) => (
                            <motion.span
                                key={s.title}
                                className="block h-1.5 rounded-full"
                                initial={false}
                                animate={{ width: i === index ? 16 : 6 }}
                                transition={move}
                                style={{ background: i <= index ? "var(--vm-accent)" : "var(--vm-line-strong)" }}
                            />
                        ))}
                    </div>
                    <div className="flex items-center gap-1" style={{ fontSize: "var(--vm-fs-desc)" }}>
                        {!last && (
                            <button type="button" className="px-2.5 py-1.5 text-ink-2 hover:text-ink" onClick={close}>
                                {t("tour.skip")}
                            </button>
                        )}
                        <button
                            type="button"
                            className="rounded-[var(--vm-radius-pill)] border px-4 py-1.5 transition-colors"
                            style={
                                !step.task || done
                                    ? { background: "var(--vm-accent)", color: "var(--vm-accent-ink)", borderColor: "var(--vm-accent)" }
                                    : { color: "var(--vm-ink)", borderColor: "var(--vm-line-strong)" }
                            }
                            onClick={() => (last ? close() : go(index + 1))}
                        >
                            {index === 0 ? t("tour.start") : last ? t("tour.done") : t("tour.next")}
                        </button>
                    </div>
                </div>
            </motion.div>
        </motion.div>
    );
}

/** The title bar stays free: the window can still be moved and closed. */
const TITLE_BAR = 52;

/** The window below its title bar without `hole`; all of it when there is none. */
function around(hole: Box | null, view: Size): Box[] {
    if (!hole) return [{ x: 0, y: TITLE_BAR, width: view.width, height: view.height - TITLE_BAR }];
    const right = hole.x + hole.width;
    const bottom = hole.y + hole.height;
    return [
        { x: 0, y: TITLE_BAR, width: view.width, height: Math.max(0, hole.y - TITLE_BAR) },
        { x: 0, y: bottom, width: view.width, height: Math.max(0, view.height - bottom) },
        { x: 0, y: hole.y, width: Math.max(0, hole.x), height: hole.height },
        { x: right, y: hole.y, width: Math.max(0, view.width - right), height: hole.height },
    ];
}

function Task({ words: [todo, finished], done }: { words: [string, string]; done: boolean }) {
    return (
        <div className="mt-3 flex items-center gap-2.5" role="status" style={{ fontSize: "var(--vm-fs-body)", fontWeight: 600 }}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="10" cy="10" r="8.5" stroke="var(--vm-accent)" strokeWidth="2" fill={done ? "var(--vm-accent)" : "none"} />
                {done && (
                    <motion.path
                        d="M6 10.4 L9 13.2 L14.2 7.4"
                        stroke="var(--vm-accent-ink)"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength={1}
                        strokeDasharray="1 1"
                        initial={{ strokeDashoffset: 1 }}
                        animate={{ strokeDashoffset: 0 }}
                        transition={{ duration: 0.25 }}
                    />
                )}
            </svg>
            <span className="text-ink">{done ? finished : todo}</span>
        </div>
    );
}

/** Where to get the virtual cable, if this computer does not have it. */
function GetCable() {
    const [missing, setMissing] = useState(false);
    useEffect(() => {
        if (!isTauri()) return;
        void bridge
            .listDevices()
            .then(({ outputs }) => setMissing(!outputs.some((d) => isCable(d.name))))
            .catch(() => undefined);
    }, []);
    if (!missing) return null;
    return (
        <button
            type="button"
            className="mt-2 text-ink underline"
            style={{ fontSize: "var(--vm-fs-desc)" }}
            onClick={() => void bridge.openUrl(VB_CABLE).catch(() => undefined)}
        >
            {t("tour.cable")}
        </button>
    );
}
