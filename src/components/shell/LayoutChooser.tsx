import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { t } from "@/i18n";
import { overlayTransition, spring } from "@/design/motion";
import { useAppStore } from "@/state/useAppStore";
import { layoutPending, useSettingsStore, type Layout } from "@/state/useSettingsStore";

/** After the start-up splash has gone. */
const DELAY_MS = 1_300;
const LOOP = { duration: 7, repeat: Infinity, times: [0, 0.1, 0.18, 0.5, 0.58, 0.82, 0.9, 1], ease: "easeInOut" } as const;

const INK = "var(--vm-ink)";
const STRIP = "var(--vm-line-strong)";
const WIDTHS = [62, 86, 54, 74, 68, 46];

function Mic({ x }: { x: number }) {
    return (
        <g transform={`translate(${x} 0)`} fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round">
            <rect x="-15" y="36" width="30" height="60" rx="13" fill="var(--vm-canvas)" />
            <path d="M-15 62h30M-9 45l18 12M-9 57l18-12" strokeWidth="1.1" />
            <path d="M-23 66v14a23 23 0 0 0 46 0V66M0 103v19M-15 122h30" />
        </g>
    );
}

const strips = (x: number, y: number, count: number) =>
    WIDTHS.slice(0, count).map((width, i) => (
        <rect key={i} x={x} y={y + i * 17} width={width} height="12" rx="4" fill={i === 1 ? INK : STRIP} />
    ));

const switchAt = (x: number, y: number) => (
    <>
        <rect x={x} y={y} width="16" height="8" rx="4" fill={INK} />
        <circle cx={x + 12} cy={y + 4} r="2.6" fill="var(--vm-canvas)" />
    </>
);

/** Everything on the left, below each other. */
function ClassicPicture() {
    return (
        <>
            <rect x="14" y="34" width="106" height="20" rx="5" fill="none" stroke={INK} strokeWidth="1.2" />
            <rect x="21" y="42" width="36" height="4" rx="2" fill={INK} />
            {switchAt(98, 40)}
            <rect x="14" y="59" width="106" height="15" rx="5" fill="none" stroke={STRIP} strokeWidth="1.2" />
            <rect x="21" y="65" width="28" height="4" rx="2" fill={STRIP} />
            {strips(14, 82, 5)}
            <Mic x={196} />
        </>
    );
}

/** The panel opens, shows something else and closes, over and over. */
function SidebarPicture({ calm }: { calm: boolean }) {
    const loop = (values: Record<string, number[]>) => (calm ? {} : { animate: values, transition: LOOP });
    return (
        <>
            <clipPath id="layout-panel">
                <rect x="27" y="26" width="240" height="140" />
            </clipPath>
            <g clipPath="url(#layout-panel)">
                <motion.g initial={{ x: 0 }} {...loop({ x: [0, 0, 0, 0, 0, 0, -106, -106] })}>
                    <path d="M130 26v140" stroke={STRIP} strokeWidth="1" />
                    <motion.g initial={{ opacity: 1 }} {...loop({ opacity: [1, 1, 1, 1, 0, 0, 0, 0] })}>
                        <rect x="38" y="38" width="36" height="5" rx="2.5" fill={INK} />
                        {switchAt(104, 36)}
                        {[0, 1, 2].map((i) => (
                            <rect key={i} x={38 + i * 28} y="53" width="24" height="11" rx="5.5" fill={i === 0 ? INK : STRIP} />
                        ))}
                        {[78, 98, 118, 138].map((y, i) => (
                            <g key={y} strokeLinecap="round" strokeWidth="2.4">
                                <path d={`M38 ${y}h38M84 ${y}h36`} stroke={STRIP} />
                                <path d={`M38 ${y}h${12 + ((i * 11) % 24)}M84 ${y}h${8 + ((i * 17) % 26)}`} stroke={INK} />
                            </g>
                        ))}
                    </motion.g>
                    {!calm && (
                        <motion.g initial={{ opacity: 0 }} {...loop({ opacity: [0, 0, 0, 0, 1, 1, 1, 0] })}>
                            {strips(38, 38, 6)}
                        </motion.g>
                    )}
                </motion.g>
            </g>
            <path d="M27 26v140" stroke={STRIP} strokeWidth="1" />
            <motion.rect x="0" y="36" width="2.4" height="14" rx="1.2" fill={INK} initial={{ y: 0 }} {...loop({ y: [0, 0, 0, 0, 40, 40, 40, 0] })} />
            {[43, 63, 83].map((y) => (
                <circle key={y} cx="13.5" cy={y} r="4.2" fill="none" stroke={INK} strokeWidth="1.6" />
            ))}
            <motion.g initial={{ x: 0 }} {...loop({ x: [0, 0, 0, 0, 0, 0, -52, -52] })}>
                <Mic x={199} />
            </motion.g>
        </>
    );
}

const CHOICES: { value: Layout; label: string }[] = [
    { value: "classic", get label() { return t("settings.layout.classic"); } },
    { value: "side", get label() { return t("settings.layout.sidebar"); } },
];

/** Asks once which layout to use, after an update as well as on a new computer. */
export function LayoutChooser() {
    const pending = useSettingsStore(layoutPending);
    const patch = useSettingsStore((s) => s.patch);
    const reduced = useAppStore((s) => s.reducedMotion);
    const [waited, setWaited] = useState(false);
    const dialog = useRef<HTMLDivElement>(null);
    const open = pending && waited;

    useEffect(() => {
        const timer = window.setTimeout(() => setWaited(true), DELAY_MS);
        return () => window.clearTimeout(timer);
    }, []);
    useEffect(() => {
        if (open) dialog.current?.focus({ preventScroll: true });
    }, [open]);

    const choose = (layout: Layout) => {
        useAppStore.getState().setView("effects");
        patch({ appearance: { layout } });
    };

    return createPortal(
        <AnimatePresence>
            {open && (
                <motion.div
                    className="fixed inset-0 z-[var(--vm-z-tour)] flex items-center justify-center p-6"
                    variants={overlayTransition}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                >
                    <div className="absolute inset-0" style={{ background: "rgba(10,10,8,0.5)", backdropFilter: "blur(3px)" }} />
                    <motion.div
                        ref={dialog}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="layout-title"
                        tabIndex={-1}
                        className="relative w-full max-w-[720px] rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] p-7 outline-none no-drag"
                        style={{ background: "var(--vm-surface-raised)", boxShadow: "0 24px 60px rgba(0,0,0,0.24)" }}
                        initial={{ opacity: 0, scale: 0.97, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98, y: 6 }}
                        transition={spring.enter}
                    >
                        <h2 id="layout-title" className="vomic-heading pb-5 text-center">
                            {t("layout.choose")}
                        </h2>
                        <div className="grid grid-cols-2 gap-4">
                            {CHOICES.map(({ value, label }) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-label={label}
                                    onClick={() => choose(value)}
                                    className="group flex flex-col gap-3 rounded-[var(--vm-radius-control)] border border-[var(--vm-line-strong)] p-2.5 pb-3.5 transition-colors hover:border-[var(--vm-ink)] focus-visible:border-[var(--vm-ink)]"
                                >
                                    <svg viewBox="0 0 262 166" className="w-full rounded-[6px]" style={{ background: "var(--vm-canvas)" }} aria-hidden="true">
                                        <path d="M0 26h262" stroke={STRIP} strokeWidth="1" />
                                        <rect x="12" y="10" width="26" height="6" rx="3" fill={INK} />
                                        {[92, 118, 144].map((x) => (
                                            <rect key={x} x={x} y="11" width="19" height="4" rx="2" fill={STRIP} />
                                        ))}
                                        {value === "classic" ? <ClassicPicture /> : <SidebarPicture calm={reduced} />}
                                    </svg>
                                    <span className="flex items-center justify-center gap-2 text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                                        {label}
                                        {value === "side" && (
                                            <span
                                                className="rounded-[var(--vm-radius-pill)] px-2 py-0.5"
                                                style={{ background: INK, color: "var(--vm-canvas)", fontSize: "var(--vm-fs-micro)" }}
                                            >
                                                {t("layout.new")}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <p className="pt-4 text-center text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                            {t("layout.hint")}
                        </p>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
