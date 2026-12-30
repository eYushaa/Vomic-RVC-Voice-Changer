import { way } from "@/design/motion";
import { useEffect, useRef, type ReactNode } from "react";
import { t } from "@/i18n";
import { IconAiVoice, IconHush, IconSliders, IconTakes, type IconProps } from "@/components/icons";
import { TakesPanel } from "@/components/recordings/TakesPanel";
import { AiVoiceCard } from "@/components/rvc/AiVoiceCard";
import { glide } from "@/design/glide";
import { useMoves } from "@/design/moves";
import { useAppStore, type SidePanel } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { EffectList } from "./EffectList";
import { NoiseFilterCard } from "./NoiseFilterCard";
import { useNoiseFilter } from "./noiseFilter";

const WIDTH = "clamp(400px, 41vw, 540px)";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const SWING = "cubic-bezier(0.34, 1.7, 0.5, 1)";

const PANELS: { key: SidePanel; label: string; tour?: string; Icon: React.FC<IconProps> }[] = [
    { key: "voice", get label() { return t("ai.title"); }, tour: "ai-voice", Icon: IconAiVoice },
    { key: "noise", get label() { return t("noise.title"); }, tour: "noise", Icon: IconHush },
    { key: "effects", get label() { return t("nav.effects"); }, tour: "effects", Icon: IconSliders },
    { key: "recordings", get label() { return t("nav.recordings"); }, Icon: IconTakes },
];

/**
 * The "Sidebar" layout: icons at the left edge, and beside them the panel of
 * the one that was clicked. Clicking it again closes the panel.
 */
export function SideLayout({ children }: { children: ReactNode }) {
    const panel = useAppStore((s) => s.sidePanel);
    const setPanel = useAppStore((s) => s.setSidePanel);
    const reduced = !useMoves("pages");
    const on: Record<SidePanel, boolean> = {
        voice: useSettingsStore((s) => s.settings.ai.rvcEnabled),
        noise: useNoiseFilter().on,
        effects: useAppStore((s) => s.activeEffectId !== "none"),
        recordings: useAppStore((s) => s.isRecording),
    };

    // Stays in place while the panel closes over it.
    const last = useRef<SidePanel>("voice");
    // The next panel comes from the side its icon is on.
    const from = useRef(0);
    if (panel && panel !== last.current) {
        const place = (key: SidePanel) => PANELS.findIndex((p) => p.key === key);
        from.current = Math.sign(place(panel) - place(last.current));
        last.current = panel;
    }
    const shown = PANELS.find((p) => p.key === last.current)!;

    // The glow behind the microphone moves along with it.
    useEffect(() => {
        const root = document.documentElement.style;
        root.setProperty("--vm-ambient-x", `${way() > 0 ? (panel ? 72 : 52) : panel ? 28 : 48}%`);
        return () => void root.removeProperty("--vm-ambient-x");
    }, [panel]);

    return (
        <div className="relative flex h-full border-t border-[var(--vm-line)]">
            <nav aria-label={t("nav.panels")} className="relative flex w-[56px] shrink-0 flex-col border-e border-[var(--vm-line)] py-1.5">
                <span
                    aria-hidden="true"
                    className="absolute start-0 top-3 h-10 w-[3px] rounded-e-full"
                    style={{
                        background: "var(--vm-ink)",
                        opacity: panel ? 1 : 0,
                        transform: `translateY(${PANELS.indexOf(shown) * 52}px)`,
                        transition: reduced ? undefined : `transform 420ms ${SWING}, opacity 160ms`,
                    }}
                />
                {PANELS.map(({ key, label, tour, Icon }) => {
                    const open = key === panel;
                    return (
                        <button
                            key={key}
                            type="button"
                            aria-label={label}
                            aria-expanded={open}
                            aria-controls="side-panel"
                            data-tour={open ? undefined : tour}
                            data-takes={key === "recordings" ? "" : undefined}
                            onClick={() => glide(() => setPanel(open ? null : key))}
                            className={`vomic-railbtn group relative flex h-[52px] items-center justify-center no-drag transition-colors hover:text-ink ${open ? "text-ink" : "text-ink-3"}`}
                        >
                            {open && <span aria-hidden="true" className="vomic-ripple" />}
                            <Icon width={25} height={25} className={open ? "vomic-jump" : undefined} />
                            {on[key] && (
                                <span
                                    data-testid={`${key}-on`}
                                    className={`absolute bottom-2.5 end-3 rounded-full ${key === "recordings" ? "vomic-beat" : "vomic-pop"}`}
                                    style={{ width: 8, height: 8, background: key === "recordings" ? "var(--vm-rec)" : "var(--vm-ink)", boxShadow: "0 0 0 2px var(--vm-canvas)" }}
                                />
                            )}
                            <span
                                aria-hidden="true"
                                className="vomic-tooltip pointer-events-none absolute start-[calc(100%+8px)] top-1/2 z-[var(--vm-z-overlay)] -translate-y-1/2 whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                            >
                                {label}
                            </span>
                        </button>
                    );
                })}
            </nav>

            {/* The room for the panel is there or gone at once, and the panel slides
                over it: nothing is laid out again on the way. */}
            <div className="shrink-0" style={{ width: panel ? WIDTH : 0 }} />
            <div
                id="side-panel"
                className="absolute inset-y-0 start-[56px] overflow-hidden"
                {...(panel ? {} : { inert: "" })}
                style={{ width: WIDTH, pointerEvents: panel ? undefined : "none" }}
            >
                <div
                    className="h-full"
                    style={{
                        transform: panel ? "none" : "translateX(calc(var(--vm-way) * -101%))",
                        visibility: panel ? "visible" : "hidden",
                        transition: reduced ? undefined : `transform 380ms ${EASE}, visibility 0s ${panel ? "0s" : "380ms"}`,
                    }}
                >
                <section
                    key={shown.key}
                    aria-label={shown.label}
                    data-tour={panel ? shown.tour : undefined}
                    className="vomic-panel-in flex h-full flex-col border-e border-[var(--vm-line)] px-5 py-4"
                    style={{ "--from": `${70 * from.current}px` } as React.CSSProperties}
                >
                    {shown.key === "voice" && <AiVoiceCard panel />}
                    {shown.key === "noise" && <NoiseFilterCard panel />}
                    {shown.key === "recordings" && <TakesPanel />}
                    {shown.key === "effects" && (
                        <>
                            <h2 className="shrink-0 pb-3 text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                                {t("nav.effects")}
                            </h2>
                            <div className="min-h-0 flex-1">
                                <EffectList onOpenSettings={(id) => useAppStore.getState().setActiveEffect(id)} />
                            </div>
                        </>
                    )}
                </section>
                </div>
            </div>

            <div className="min-w-0 flex-1 px-[var(--vm-margin)] pb-4 pt-2">{children}</div>
        </div>
    );
}
