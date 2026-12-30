import { t } from "@/i18n";
import { memo, useEffect, useMemo, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { EffectDefinition } from "@/core/effects/types";
import { EffIcon, IconPlay, IconSliders } from "@/components/icons";
import { readableInk, themeAccent } from "@/design/colors";
import { spring, stripEntrance, way } from "@/design/motion";
import { useResolvedTheme } from "@/hooks/useTheme";
import { envelope } from "@/core/audio/engine";
import { addPainter, loudness } from "@/core/audio/frames";
import { getAudioEngine } from "@/core/audio/useAnalysis";
import { useAppStore } from "@/state/useAppStore";

export interface EffectStripProps {
    effect: EffectDefinition;
    /** Index within the rendered list, for the staggered entrance. */
    position: number;
    /** True while this is the active effect. */
    active: boolean;
    onSelect: (id: string) => void;
    onOpenSettings: (id: string) => void;
}

/**
 * Width-animation approach (documented as required):
 * The strip is a FULL-WIDTH row; the coloured shape is a child that we animate
 * with `transform: scaleX(fraction)` about its left edge. This keeps the
 * silhouette exact (the shape is always the full track scaled horizontally) and
 * is GPU-composited, so neither the strip nor its siblings incur layout. Text
 * lives in an unscaled overlay so glyphs never stretch. Selection simply
 * animates the fraction toward ~0.97; hover nudges it by ~2.5%.
 */
export const EffectStrip = memo(function EffectStrip({
    effect,
    position,
    active,
    onSelect,
    onOpenSettings,
}: EffectStripProps) {
    const reduce = useReducedMotion();
    const resolvedTheme = useResolvedTheme();

    // Accent resolved for the current theme; readable ink for selected state.
    const accent = useMemo(() => themeAccent(effect.accent, resolvedTheme), [effect.accent, resolvedTheme]);
    const ink = useMemo(() => readableInk(accent), [accent]);

    const targetFraction = active ? 0.97 : effect.width;

    const handleSelect = () => onSelect(effect.id);

    const handlePreview = (e: React.MouseEvent) => {
        e.stopPropagation();
        // Preview simply starts capture through the shared engine so the mic
        // visual feedback is live; real per-effect auditioning is a Rust-side
        // concern and degrades to "start listening" in the browser build.
        const engine = getAudioEngine();
        if (!engine.isRunning()) void engine.start().catch(() => undefined);
    };

    return (
        <motion.button
            type="button"
            role="button"
            aria-pressed={active}
            aria-label={`${effect.name}. ${effect.description}`}
            data-effect-id={effect.id}
            data-active={active}
            data-width-fraction={targetFraction}
            onClick={handleSelect}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelect();
                }
            }}
            className="group relative block w-full text-start no-drag"
            style={{ height: "var(--vm-strip-h)" }}
            variants={stripEntrance(position)}
            initial="hidden"
            animate="show"
            whileHover={active ? undefined : { x: 4 * way() }}
            transition={spring.neighbor}
        >
            {/* The animated silhouette. Full-width, scaled about the left edge. */}
            <motion.span
                aria-hidden="true"
                className="absolute inset-y-0 start-0 block"
                style={{
                    width: "100%",
                    transformOrigin: "var(--vm-start) center",
                    borderRadius: "var(--vm-radius-strip)",
                    background: active ? accent : "var(--vm-strip)",
                }}
                initial={false}
                animate={{ scaleX: targetFraction }}
                whileHover={active ? undefined : { scaleX: Math.min(0.99, effect.width + 0.025) }}
                transition={reduce ? { duration: 0 } : active ? spring.select : spring.hover}
                onAnimationComplete={() => {
                    /* visual only */
                }}
            />

            {/* Light runs across it once when it is chosen. */}
            {active && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 block w-[97%] overflow-hidden" style={{ borderRadius: "var(--vm-radius-strip)" }}>
                    <span className="vomic-sweep" />
                </span>
            )}

            {/* Hover tint layer (separate so the silhouette colour animates independently). */}
            {!active && (
                <span
                    aria-hidden="true"
                    className="absolute inset-y-0 start-0 block opacity-0 transition-opacity group-hover:opacity-100"
                    style={{
                        width: `calc(${(effect.width + 0.025) * 100}% )`,
                        borderRadius: "var(--vm-radius-strip)",
                        background: `rgb(${hexTriplet(effect.accent)} / 0.14)`,
                        transitionDuration: "var(--vm-dur-hover)",
                    }}
                />
            )}

            {/* Unscaled content overlay. */}
            <span className="relative flex h-full items-center gap-3 px-4 mix-blend-normal">
                <span
                    className="block shrink-0"
                    style={{ color: active ? ink : "var(--vm-strip-icon)" }}
                >
                    <EffIcon name={effect.icon} width={20} height={20} className={active ? "vomic-jump" : "vomic-wiggle"} />
                </span>

                <span
                    className="vomic-tech tabular"
                    style={{ color: active ? ink : "var(--vm-ink-3)", opacity: 0.7, minWidth: 18 }}
                >
                    {String(effect.index).padStart(2, "0")}
                </span>

                <span
                    className="truncate"
                    style={{
                        color: active ? ink : "var(--vm-strip-ink)",
                        fontSize: "var(--vm-fs-effect)",
                        fontWeight: active ? 600 : 500,
                        letterSpacing: active ? "var(--vm-track-heading)" : "var(--vm-track-normal)",
                    }}
                >
                    {effect.name}
                </span>

                <span className="ms-auto flex items-center gap-2">
                    {/* Small animated waveform near the right edge when selected. */}
                    {active && <MiniWave color={ink} />}
                    {active && (
                        <span
                            role="button"
                            tabIndex={0}
                            aria-label={t("effects.advanced.of", { name: effect.name })}
                            className="flex items-center justify-center"
                            style={{ color: ink, opacity: 0.85 }}
                            onClick={(e) => {
                                e.stopPropagation();
                                onOpenSettings(effect.id);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onOpenSettings(effect.id);
                                }
                            }}
                        >
                            <IconSliders width={16} height={16} />
                        </span>
                    )}
                    {!active && (
                        <span
                            role="button"
                            tabIndex={-1}
                            aria-hidden="true"
                            className="flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100"
                            style={{ color: "var(--vm-strip-ink-2)" }}
                            onClick={handlePreview}
                        >
                            <IconPlay width={13} height={13} />
                        </span>
                    )}
                </span>
            </span>
        </motion.button>
    );
});

/** Tiny equaliser on the active strip; it moves with the voice. */
function MiniWave({ color }: { color: string }) {
    const bars = useRef<(HTMLSpanElement | null)[]>([]);
    useEffect(() => {
        let level = 0;
        let shown = -1;
        return addPainter((snap, dt) => {
            const target = useAppStore.getState().muted ? 0 : loudness(snap.rms);
            level = envelope(level, target, 40, 220, dt);
            if (level < 0.004 && target === 0) level = 0;
            const step = Math.round(level * 16);
            if (step !== shown) {
                shown = step;
                bars.current.forEach((el, i) => {
                    if (el) el.style.transform = `scaleY(${0.25 + 0.75 * MINI_BARS[i] * (step / 16)})`;
                });
            }
            return level > 0;
        });
    }, []);
    return (
        <span className="flex items-end gap-[2px]" aria-hidden="true" style={{ height: 16 }}>
            {MINI_BARS.map((_, i) => (
                <span
                    key={i}
                    ref={(el) => {
                        bars.current[i] = el;
                    }}
                    style={{
                        width: 2,
                        height: 16,
                        background: color,
                        borderRadius: 1,
                        transform: "scaleY(0.25)",
                        transformOrigin: "bottom",
                    }}
                />
            ))}
        </span>
    );
}

const MINI_BARS = [0.5, 0.9, 0.65, 1, 0.55];

function hexTriplet(hex: string): string {
    // Local, allocation-light conversion for the hover tint (no colour logic).
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return "52 52 50";
    const n = parseInt(m[1], 16);
    return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}
