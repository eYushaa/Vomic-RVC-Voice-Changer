import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import {
    BADGE,
    BADGE_V,
    BAND,
    BODY,
    CORDS,
    FILL,
    FOOT,
    GRILLE,
    MESH,
    MIC_VIEWBOX,
    MOUNT,
    STEM,
    SURFACE,
    WAVE_PERIOD,
} from "./geometry";
import { addPainter, loudness, requestPaint } from "@/core/audio/frames";
import { envelope } from "@/core/audio/engine";
import { useAppStore } from "@/state/useAppStore";
import { IconMicOff } from "@/components/icons";

export interface MicrophoneProps {
    /** When false the mic is unavailable (permission denied / no device). */
    available?: boolean;
}

const INK = "rgb(var(--vm-accent-rgb))";
const PAPER = "var(--vm-canvas)";
/** Height of the surface for a level 0..1; the wave needs some room. */
const surfaceY = (level: number) => FILL.bottom + 10 - level * (FILL.bottom - FILL.top + 14);

/**
 * The Vomic microphone centrepiece: a studio microphone in a shock mount. The
 * voice rises through its body into the mesh head, higher the louder it is.
 *
 * React renders the drawing once. A painter on the shared loop then moves the
 * filling, and only when its position really changed, so silence costs nothing.
 */
export function Microphone({ available = true }: MicrophoneProps) {
    const muted = useAppStore((s) => s.muted);
    const setStartupComplete = useAppStore((s) => s.setStartupComplete);
    const fillRef = useRef<SVGPathElement>(null);

    useEffect(() => {
        const t = window.setTimeout(() => setStartupComplete(true), 1100);
        return () => window.clearTimeout(t);
    }, [setStartupComplete]);

    useEffect(() => {
        if (!available) return;
        let level = 0;
        let drift = 0;
        let shown = "";

        return addPainter((snap, dt) => {
            const app = useAppStore.getState();
            const target = app.muted ? 0 : loudness(snap.rms, app.visualizationSensitivity);
            level = envelope(level, target, 45, 260, dt);
            if (level < 0.004 && target === 0) level = 0;
            // The surface travels while there is sound and rests with it.
            const still = document.documentElement.dataset.reducedMotion === "true";
            if (!still) drift = (drift + dt * 0.12 * level) % WAVE_PERIOD;

            const transform = `translate(${drift.toFixed(1)} ${surfaceY(level).toFixed(1)})`;
            if (transform !== shown) {
                shown = transform;
                fillRef.current?.setAttribute("transform", transform);
            }
            return level > 0 || target > 0;
        });
    }, [available]);

    // Muting must empty the body even if no new audio arrives.
    useEffect(() => requestPaint(), [muted]);

    return (
        <div className="pointer-events-none relative flex h-full w-full items-center justify-center">
            <svg
                viewBox={`0 0 ${MIC_VIEWBOX.width} ${MIC_VIEWBOX.height}`}
                className="h-full w-full max-h-full transition-opacity"
                style={{ pointerEvents: "none", opacity: available && !muted ? 1 : 0.4 }}
                data-testid="microphone"
                aria-hidden="true"
            >
                <defs>
                    <clipPath id="vm-mic-inside">
                        <path d={GRILLE} />
                        <path d={BODY} />
                    </clipPath>
                    <clipPath id="vm-mic-grille">
                        <path d={GRILLE} />
                    </clipPath>
                    <linearGradient id="vm-mic-fill" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="340">
                        <stop offset="0" stopColor={INK} />
                        <stop offset="1" stopColor={INK} stopOpacity="0.55" />
                    </linearGradient>
                    {/* Light on a cylinder: dark edges, one soft highlight. */}
                    <linearGradient id="vm-mic-metal" gradientUnits="userSpaceOnUse" x1="126" y1="0" x2="274" y2="0">
                        <stop offset="0" stopColor="#000" stopOpacity="0.16" />
                        <stop offset="0.28" stopColor="#fff" stopOpacity="0.2" />
                        <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
                        <stop offset="1" stopColor="#000" stopOpacity="0.16" />
                    </linearGradient>
                </defs>

                {/* Mount and stand, behind the microphone */}
                <g fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
                    <path d={CORDS} strokeWidth="2.5" opacity="0.7" />
                    <path d={MOUNT} strokeWidth="7" />
                    <path d={STEM} strokeWidth="9" />
                    <path d={FOOT} fill={PAPER} strokeWidth="4" />
                    <rect x="182" y="418" width="36" height="32" rx="8" fill={PAPER} strokeWidth="4" />
                </g>

                {/* Inside: tint, the rising voice, the wire mesh and the light. */}
                <g clipPath="url(#vm-mic-inside)">
                    <rect x="120" y="26" width="160" height="356" fill={PAPER} />
                    <rect x="120" y="26" width="160" height="356" fill={INK} opacity="0.1" />
                    <path
                        ref={fillRef}
                        d={SURFACE}
                        fill="url(#vm-mic-fill)"
                        transform={`translate(0 ${surfaceY(0)})`}
                        data-testid="mic-fill"
                    />
                </g>
                <g clipPath="url(#vm-mic-grille)" fill="none">
                    <path d={MESH} stroke={PAPER} strokeWidth="3" opacity="0.55" />
                    <path d={MESH} stroke={INK} strokeWidth="1.2" opacity="0.6" />
                </g>
                <path d={`${GRILLE} ${BODY}`} fill="url(#vm-mic-metal)" stroke={INK} strokeWidth="4" />

                {/* Band and badge */}
                <rect {...BAND} rx="7" fill={PAPER} stroke={INK} strokeWidth="4" />
                <path
                    d={`M${BAND.x + 14} ${BAND.y + BAND.height / 2} H${BAND.x + BAND.width - 14}`}
                    stroke={INK}
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.45"
                />
                <circle cx={BADGE.x} cy={BADGE.y} r={BADGE.r} fill={PAPER} stroke={INK} strokeWidth="3" />
                <path
                    d={BADGE_V}
                    fill="none"
                    stroke={INK}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>

            {!available && (
                <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2 text-ink-3">
                        <IconMicOff width={30} height={30} />
                        <span className="vomic-label">{t("mic.unavailable")}</span>
                    </div>
                </div>
            )}
        </div>
    );
}
