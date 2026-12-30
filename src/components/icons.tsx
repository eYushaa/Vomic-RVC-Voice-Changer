/**
 * Vomic icon set.
 *
 * Hand-drawn, monochrome line art on a 24×24 grid. Everything uses
 * `stroke="currentColor"` so icons inherit the surrounding text colour — this
 * is how the effect strips recolour when they become active. No fills, except
 * intentional indicator dots.
 */

import type * as React from "react";
import { useId, type SVGProps } from "react";
import type { EffectIconName, VoiceIconName } from "@/core/effects/types";
import { VOICE_ICON_PATHS } from "./voiceIcons";

export type IconProps = SVGProps<SVGSVGElement>;

const BASE = {
    viewBox: "0 0 24 24",
    width: "1em",
    height: "1em",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
};

function Ico({ children, ...rest }: IconProps) {
    return (
        <svg {...BASE} {...rest}>
            {children}
        </svg>
    );
}

/* ---------------------------------------------------------- effect glyphs */

export const IconWave: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M2 12h2l2-6 3 12 3-15 3 15 3-12 2 6h2" />
    </Ico>
);

export const IconDepth: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M3 8c2 0 2 3 4 3s2-3 4-3 2 3 4 3 2-3 4-3" />
        <path d="M2.5 15c2.4 0 2.4 4 4.8 4s2.4-4 4.8-4 2.4 4 4.8 4 2.4-4 4.8-4" />
    </Ico>
);

export const IconBalloon: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3a6 6 0 0 1 6 6c0 3.3-2.7 6-6 6s-6-2.7-6-6a6 6 0 0 1 6-6z" />
        <path d="M10.7 15.2 12 17l1.3-1.8" />
        <path d="M12 17v4" />
    </Ico>
);

export const IconCircuit: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="9" y="9" width="6" height="6" rx="1" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M18 6l-2 2M6 18l2-2M18 18l-2-2" />
    </Ico>
);

export const IconBroadcast: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 21V11" />
        <circle cx="12" cy="9" r="1.3" />
        <path d="M8.5 6.5a5 5 0 0 0 7 0M6 4a9 9 0 0 0 12 0" />
    </Ico>
);

export const IconRipple: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M3.5 16a8.5 8.5 0 0 1 17 0" />
        <path d="M7 16a5 5 0 0 1 10 0" />
        <path d="M10.3 16a1.7 1.7 0 0 1 3.4 0" />
    </Ico>
);

export const IconFang: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M4 8h16" />
        <path d="M6 8l1.6 6L10 8M11 8l1.6 6L14.5 8M15.5 8l1.6 6L19 8" />
    </Ico>
);

export const IconHush: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M3 9c1.6 0 1.6 6 3.2 6s1.6-6 3.2-6 1.6 6 3.2 6 1.6-6 3.2-6 1.6 3 3.2 3" />
        <path d="M20 4 4 20" />
    </Ico>
);

export const IconFilm: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="3" y="4" width="18" height="16" rx="1.5" />
        <path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4" />
    </Ico>
);

export const IconReel: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="2.4" />
        <path d="M12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21" />
    </Ico>
);

export const IconSpark: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    </Ico>
);

export const IconSliders: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M6 3v18M12 3v18M18 3v18" />
        <path d="M3.6 9h4.8M9.6 15h4.8M15.6 7h4.8" />
    </Ico>
);

export const IconAlien: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3c4.1 0 7 3.1 7 7 0 2-.9 3-1 5-.2 3.3-3 6-6 6s-5.8-2.7-6-6c-.1-2-1-3-1-5 0-3.9 2.9-7 7-7z" />
        <path d="M9 10.5h.01M15 10.5h.01" strokeWidth={2.2} />
    </Ico>
);

export const IconGhost: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M5 20v-9a7 7 0 0 1 14 0v9l-2.3-1.6-2.3 1.6L12 18.4l-2.4 1.6-2.3-1.6z" />
        <path d="M9.5 11h.01M14.5 11h.01" strokeWidth={2.2} />
    </Ico>
);

export const IconTape: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <circle cx="8" cy="12" r="2.6" />
        <circle cx="16" cy="12" r="2.6" />
        <path d="M7 16.5h10" />
    </Ico>
);

export const IconChip: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="7" y="7" width="10" height="10" rx="1.5" />
        <path d="M9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" />
    </Ico>
);

export const IconRadio: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="3" y="7" width="18" height="12" rx="2" />
        <path d="M8.5 7 10 4M15.5 7 14 4" />
        <path d="M6.5 12h4M14 11h3.5M14 13h3.5M14 15h3.5" />
        <circle cx="8.5" cy="15" r="1.4" />
    </Ico>
);

export const IconCathedral: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M4 21V11c0-4.2 3.6-8 8-8s8 3.8 8 8v10" />
        <path d="M12 3v18M7.5 15h9M9.5 8.5h5" />
    </Ico>
);

export const IconCyber: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3l7 4v10l-7 4-7-4V7z" />
        <path d="M12 8v8M8.6 10l6.8 4M15.4 10l-6.8 4" />
    </Ico>
);

export const IconDive: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3v10M8.5 9.5 12 13l3.5-3.5" />
        <path d="M3 17c1.5 1.4 3 1.4 4.5 0s3-1.4 4.5 0 3 1.4 4.5 0 3-1.4 4.5 0" />
        <path d="M3 20.5c1.5 1.4 3 1.4 4.5 0s3-1.4 4.5 0 3 1.4 4.5 0 3-1.4 4.5 0" />
    </Ico>
);

export const IconOrbit: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="3.6" />
        <path d="M3 12c0-2.5 4-4.5 9-4.5s9 2 9 4.5-4 4.5-9 4.5S3 14.5 3 12z" />
        <circle cx="19" cy="8.5" r="1.2" />
    </Ico>
);

/* ------------------------------------------------------------- UI glyphs */

/** Someone speaking: the AI voice. */
export const IconAiVoice: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="9" cy="8" r="3.8" />
        <path d="M2.5 20.5c.4-4 2.9-6 6.5-6s6.1 2 6.5 6M16 5.3a4.6 4.6 0 0 1 0 5.4M19 2.8a8.6 8.6 0 0 1 0 10.4" />
    </Ico>
);

export const IconTakes: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M3.5 10.5v3M7.75 7v10M12 3.5v17M16.25 8v8M20.5 10.5v3" strokeWidth={1.9} />
    </Ico>
);

export const IconSettings: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="2.9" />
        <path d="M10.39 5.29L10.45 2.73L13.55 2.73L13.61 5.29L15.61 6.12L17.46 4.35L19.65 6.54L17.88 8.39L18.71 10.39L21.27 10.45L21.27 13.55L18.71 13.61L17.88 15.61L19.65 17.46L17.46 19.65L15.61 17.88L13.61 18.71L13.55 21.27L10.45 21.27L10.39 18.71L8.39 17.88L6.54 19.65L4.35 17.46L6.12 15.61L5.29 13.61L2.73 13.55L2.73 10.45L5.29 10.39L6.12 8.39L4.35 6.54L6.54 4.35L8.39 6.12z" />
    </Ico>
);

export const IconHeadphones: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
        <path d="M4 14a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zM20 14a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z" />
    </Ico>
);

export const IconHeadphonesOff: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M4 14v-2a8 8 0 0 1 1.3-4.4M8.4 4.9A8 8 0 0 1 20 12v4" />
        <path d="M4 14a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zM20 14a2 2 0 0 0-2-2h-1v2M4 4l16 16" />
    </Ico>
);

export const IconSun: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </Ico>
);

export const IconMoon: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z" />
    </Ico>
);

export const IconMonitor: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M9 20h6M12 16v4" />
    </Ico>
);

export const IconMinimize: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M5 12h14" />
    </Ico>
);

export const IconMaximize: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="5" y="5" width="14" height="14" rx="1.5" />
    </Ico>
);

export const IconRestore: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M8 8h11v11H8z" />
        <path d="M5 16V5h11" />
    </Ico>
);

export const IconClose: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M6 6l12 12M18 6 6 18" />
    </Ico>
);

export const IconMic: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z" />
        <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" />
    </Ico>
);

export const IconMicOff: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M9 6a3 3 0 0 1 6 0v3M9 9v2a3 3 0 0 0 4.5 2.6" />
        <path d="M6 11a6 6 0 0 0 9.3 5M18 11v1M12 17v4M9 21h6M4 4l16 16" />
    </Ico>
);

export const IconSearch: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="11" cy="11" r="6" />
        <path d="m20 20-3.6-3.6" />
    </Ico>
);

export const IconStar: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3.5l2.6 5.5 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.9l6-.9z" />
    </Ico>
);

const COMIC_STAR = "M29.1 12.7L37 24.1L50.9 24.3L42.4 35.3L46.6 48.6L33.5 44L22.1 52L22.5 38.1L11.3 29.9L24.6 25.9z";

/** Printed dots, growing towards the lower right, where the star is in shade. */
const COMIC_DOTS = Array.from({ length: 80 }, (_, i) => {
    const row = Math.floor(i / 10);
    const x = 12 + (i % 10) * 4.4 + (row % 2) * 2.2;
    const y = 20 + row * 3.9;
    return { x, y, r: Math.min(2, ((x - 31) * 0.75 + (y - 31) * 0.85) * 0.12 + 0.35) };
}).filter((dot) => dot.r > 0.4);

/** A star as in a comic: thick ink, a hard shadow, printed dots and a shine, cut out
 * with a white edge so that the ink also shows on the dark theme. */
export function IconComicStar(props: IconProps) {
    const clip = useId();
    return (
        <svg {...BASE} viewBox="4 5 56 56" stroke="#000" strokeWidth={3.4} {...props}>
            <clipPath id={clip}>
                <path d={COMIC_STAR} />
            </clipPath>
            <path d={COMIC_STAR} stroke="#fff" strokeWidth={7.4} />
            <path d={COMIC_STAR} stroke="#fff" strokeWidth={7.4} transform="translate(3.2 3.4)" />
            <path d={COMIC_STAR} fill="#000" transform="translate(3.2 3.4)" />
            <path d={COMIC_STAR} fill="#ffd60a" />
            <g clipPath={`url(#${clip})`} stroke="none" fill="#ff8a00">
                {COMIC_DOTS.map(({ x, y, r }) => (
                    <circle key={`${x} ${y}`} cx={x} cy={y} r={r} />
                ))}
            </g>
            <path d={COMIC_STAR} />
            <path d="M28.6 20.5l-1.5 6.7-4.7 1.5M18.8 30.4h.01" stroke="#fff" strokeWidth={2.6} />
        </svg>
    );
}

/** The GitHub mark. */
export const IconGitHub: React.FC<IconProps> = (p) => (
    <Ico fill="currentColor" stroke="none" {...p}>
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.5 11.5 0 0 1 6.006 0c2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.293 0 .319.216.694.825.576C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </Ico>
);

export const IconPlus: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 5v14M5 12h14" />
    </Ico>
);

export const IconPlay: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M8 5.5 18.5 12 8 18.5z" />
    </Ico>
);

export const IconPause: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M9 5.5v13M15 5.5v13" />
    </Ico>
);

export const IconStop: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
    </Ico>
);

export const IconRecord: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="6" />
    </Ico>
);

export const IconHeadphone: React.FC<IconProps> = IconHeadphones;

export const IconSignal: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M5 20v-3M9.7 20v-6M14.3 20v-9M19 20V8" />
    </Ico>
);

export const IconChevron: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="m6 9 6 6 6-6" />
    </Ico>
);

export const IconLock: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <rect x="5" y="11" width="14" height="9.5" rx="2.5" />
        <path d="M8 11V7.5a4 4 0 0 1 8 0V11M12 15v2" />
    </Ico>
);

export const IconDownload: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.3A3.5 3.5 0 0 1 18 18" />
        <path d="M12 12v6M9.5 15.5 12 18l2.5-2.5" />
    </Ico>
);

export const IconTrash: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5" />
    </Ico>
);

export const IconFolder: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Ico>
);

export const IconExport: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M12 3v10M8.5 9.5 12 13l3.5-3.5" />
        <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </Ico>
);

export const IconScissors: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="6" cy="6.5" r="2.7" />
        <circle cx="6" cy="17.5" r="2.7" />
        <path d="M8.3 8 20 17.5M8.3 16 20 6.5" />
    </Ico>
);

export const IconCheck: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M5 12.5 9.5 17 19 7" />
    </Ico>
);

export const IconSparkles: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <path d="M11 4l1.4 3.6L16 9l-3.6 1.4L11 14 9.6 10.4 6 9l3.6-1.4z" />
        <path d="M18 14l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </Ico>
);

/* --------------------------------------------------------- dispatcher map */

const IconNone: React.FC<IconProps> = (p) => (
    <Ico {...p}>
        <circle cx="12" cy="12" r="8" />
        <path d="M6.4 17.6 17.6 6.4" />
    </Ico>
);

const voiceIcon = (paths: string[]): React.FC<IconProps> => (p) => (
    <Ico {...p}>
        {paths.map((path) => {
            const thick = path.startsWith("!");
            return <path key={path} d={thick ? path.slice(1) : path} strokeWidth={thick ? 2.2 : undefined} />;
        })}
    </Ico>
);

const voiceIcons = Object.fromEntries(
    Object.entries(VOICE_ICON_PATHS).map(([name, paths]) => [name, voiceIcon(paths)]),
) as Record<VoiceIconName, React.FC<IconProps>>;

/** Maps every `EffectIconName` to its glyph so strips render generically. */
export const effectIcons: Record<EffectIconName, React.FC<IconProps>> = {
    none: IconNone,
    wave: IconWave,
    depth: IconDepth,
    balloon: IconBalloon,
    circuit: IconCircuit,
    broadcast: IconBroadcast,
    ripple: IconRipple,
    fang: IconFang,
    hush: IconHush,
    film: IconFilm,
    reel: IconReel,
    spark: IconSpark,
    sliders: IconSliders,
    alien: IconAlien,
    ghost: IconGhost,
    tape: IconTape,
    chip: IconChip,
    radio: IconRadio,
    cathedral: IconCathedral,
    cyber: IconCyber,
    dive: IconDive,
    orbit: IconOrbit,
    ...voiceIcons,
};

/** The icons to choose from for a voice or preset, those made for voices first. */
export const ICON_CHOICES = [
    ...new Set([...Object.keys(voiceIcons), ...Object.keys(effectIcons)] as EffectIconName[]),
].filter((name) => name !== "none");

/** Generic effect-icon dispatcher: `<EffIcon name="robot" />`. */
export function EffIcon({ name, ...rest }: IconProps & { name: EffectIconName }) {
    const Glyph = effectIcons[name] ?? IconWave;
    return <Glyph {...rest} />;
}

/* --------------------------------------------------------------- wordmark */

/**
 * The "Vomic" logotype: Playfair Display SemiBold Italic (SIL Open Font
 * License), as outlines, so it looks the same on every computer without the
 * font. Inherits `currentColor`.
 */
export function Wordmark({ className, ...rest }: IconProps) {
    return (
        <svg viewBox="2.70 -24.90 88.08 25.65" className={className} role="img" aria-label="Vomic" fill="currentColor" height="1em" {...rest}>
            <path d="M19.44 -17.87Q20.45 -19.42 20.53 -20.3Q20.61 -21.18 19.95 -21.57Q19.28 -21.96 17.98 -22.02L18.14 -22.66Q18.63 -22.62 19.34 -22.61Q20.06 -22.59 20.82 -22.58Q21.59 -22.56 22.14 -22.56Q22.91 -22.56 23.48 -22.59Q24.05 -22.62 24.56 -22.66L24.4 -22.02Q23.83 -21.87 23.27 -21.55Q22.71 -21.23 22.1 -20.58Q21.48 -19.94 20.77 -18.82L8.44 0.16Q8.12 0.13 7.81 0.13Q7.51 0.13 7.19 0.16L4.66 -19.97Q4.53 -21.12 3.99 -21.55Q3.44 -21.98 3 -22.02L3.16 -22.66Q3.91 -22.62 5.08 -22.59Q6.25 -22.56 7.38 -22.56Q8.82 -22.56 9.97 -22.59Q11.12 -22.62 11.91 -22.66L11.75 -22.02Q10.75 -21.98 10.13 -21.79Q9.51 -21.59 9.29 -21.04Q9.08 -20.49 9.19 -19.33L10.92 -4.26L10.25 -3.76ZM31.52 -16.32Q30.69 -16.32 29.83 -15.47Q28.97 -14.61 28.19 -13.16Q27.41 -11.71 26.79 -9.92Q26.18 -8.13 25.82 -6.22Q25.47 -4.31 25.47 -2.58Q25.47 -1.32 25.81 -0.76Q26.14 -0.19 26.81 -0.19Q27.63 -0.19 28.48 -1.03Q29.34 -1.86 30.12 -3.29Q30.9 -4.71 31.51 -6.49Q32.12 -8.27 32.47 -10.19Q32.83 -12.1 32.83 -13.91Q32.83 -15.28 32.5 -15.8Q32.17 -16.32 31.52 -16.32ZM21.7 -4.74Q21.7 -6.19 22.09 -7.85Q22.49 -9.52 23.3 -11.13Q24.1 -12.74 25.3 -14.06Q26.49 -15.38 28.1 -16.17Q29.7 -16.96 31.7 -16.96Q34 -16.96 35.31 -15.66Q36.61 -14.36 36.61 -11.77Q36.61 -10.32 36.21 -8.66Q35.81 -7 35.01 -5.38Q34.2 -3.77 33.01 -2.45Q31.81 -1.13 30.21 -0.34Q28.6 0.45 26.6 0.45Q24.3 0.45 23 -0.86Q21.7 -2.18 21.7 -4.74ZM42.74 0H38.8L42.67 -13.79Q42.79 -14.17 42.83 -14.56Q42.87 -14.96 42.77 -15.24Q42.67 -15.52 42.26 -15.52Q41.66 -15.52 41.15 -14.89Q40.63 -14.27 40.08 -12.76L39.54 -11.26H38.93L39.77 -13.66Q40.24 -14.96 40.91 -15.67Q41.59 -16.38 42.38 -16.67Q43.17 -16.96 43.94 -16.96Q44.99 -16.96 45.5 -16.55Q46.02 -16.13 46.17 -15.46Q46.32 -14.78 46.22 -14Q46.12 -13.22 45.93 -12.48ZM50.91 -13.25Q51.1 -13.83 51.18 -14.32Q51.26 -14.82 51.13 -15.12Q51.01 -15.42 50.54 -15.42Q49.76 -15.42 48.85 -14.47Q47.94 -13.51 46.98 -11.79Q46.02 -10.06 45.11 -7.73Q44.19 -5.4 43.4 -2.65L43.87 -5.82Q45.27 -9.93 46.54 -12.38Q47.81 -14.82 49.23 -15.89Q50.64 -16.96 52.38 -16.96Q53.41 -16.96 53.94 -16.55Q54.47 -16.13 54.64 -15.44Q54.8 -14.75 54.7 -13.89Q54.59 -13.04 54.35 -12.13L50.98 0H46.98ZM59.27 -13.25Q59.56 -14.14 59.56 -14.78Q59.55 -15.42 59.03 -15.42Q58.28 -15.42 57.41 -14.55Q56.54 -13.68 55.57 -11.98Q54.6 -10.27 53.6 -7.8Q52.6 -5.34 51.6 -2.12L51.9 -4.65Q53.07 -8.19 54.12 -10.56Q55.17 -12.93 56.22 -14.34Q57.28 -15.75 58.41 -16.36Q59.55 -16.96 60.84 -16.96Q62.21 -16.96 62.78 -16.26Q63.35 -15.56 63.32 -14.47Q63.3 -13.38 62.89 -12.13L59.76 -2.72Q59.44 -1.77 59.59 -1.38Q59.74 -0.99 60.22 -0.99Q60.7 -0.99 61.23 -1.53Q61.77 -2.07 62.37 -3.76L62.89 -5.18H63.5L62.7 -2.85Q62.25 -1.5 61.56 -0.8Q60.86 -0.1 60.08 0.18Q59.3 0.45 58.55 0.45Q57.64 0.45 57.07 0.17Q56.49 -0.11 56.17 -0.61Q55.77 -1.24 55.85 -2.2Q55.92 -3.17 56.35 -4.44ZM71.17 -22.02Q71.26 -23.21 72.12 -23.9Q72.99 -24.6 74.13 -24.6Q75.19 -24.6 75.76 -24.02Q76.33 -23.44 76.23 -22.5Q76.13 -21.4 75.27 -20.67Q74.4 -19.94 73.24 -19.94Q72.2 -19.94 71.64 -20.52Q71.07 -21.11 71.17 -22.02ZM70.04 -13.79Q70.62 -15.52 69.65 -15.52Q69.02 -15.52 68.51 -14.87Q67.99 -14.21 67.43 -12.76L66.87 -11.26H66.26L67.12 -13.66Q67.58 -14.96 68.26 -15.67Q68.94 -16.38 69.76 -16.67Q70.59 -16.96 71.4 -16.96Q72.51 -16.96 73.09 -16.54Q73.67 -16.13 73.86 -15.46Q74.04 -14.8 73.95 -14.01Q73.85 -13.23 73.59 -12.48L70.21 -2.72Q69.91 -1.84 70.04 -1.42Q70.18 -0.99 70.67 -0.99Q71.17 -0.99 71.69 -1.55Q72.22 -2.11 72.84 -3.76L73.38 -5.18H73.99L73.17 -2.85Q72.71 -1.56 72.03 -0.85Q71.35 -0.13 70.56 0.16Q69.77 0.45 68.98 0.45Q67.59 0.45 66.95 -0.17Q66.31 -0.79 66.31 -1.9Q66.31 -3.01 66.8 -4.44ZM86.96 -16.32Q85.76 -16.32 84.59 -15.32Q83.42 -14.32 82.48 -12.61Q81.54 -10.91 80.98 -8.76Q80.42 -6.6 80.42 -4.3Q80.42 -2.63 81.08 -1.89Q81.73 -1.15 82.79 -1.15Q83.85 -1.15 84.97 -1.79Q86.08 -2.43 87.21 -4.1L87.85 -3.84Q87.21 -2.78 86.21 -1.79Q85.22 -0.8 83.92 -0.18Q82.62 0.45 81.06 0.45Q78.93 0.45 77.59 -0.75Q76.24 -1.95 76.24 -4.4Q76.24 -5.95 76.71 -7.67Q77.18 -9.4 78.08 -11.05Q78.97 -12.7 80.26 -14.03Q81.54 -15.36 83.17 -16.16Q84.81 -16.96 86.74 -16.96Q88.38 -16.96 89.43 -16.13Q90.48 -15.3 90.48 -14Q90.48 -13.22 90.11 -12.48Q89.74 -11.74 89.09 -11.26Q88.45 -10.78 87.62 -10.78Q86.88 -10.78 86.42 -11.24Q85.96 -11.69 85.96 -12.43Q85.96 -13.61 86.8 -14.47Q87.64 -15.32 88.7 -15.57Q88.42 -15.92 88.01 -16.12Q87.6 -16.32 86.96 -16.32Z" />
        </svg>
    );
}
