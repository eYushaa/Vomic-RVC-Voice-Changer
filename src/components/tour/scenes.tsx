import { useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { envelope } from "@/core/audio/engine";
import { addPainter, loudness } from "@/core/audio/frames";
import { useAppStore } from "@/state/useAppStore";

/** Small moving pictures, one per step of the tour, drawn in 290 x 96. */

const INK = "var(--vm-accent)";
const FAINT = "var(--vm-line-strong)";
const TEXT = "var(--vm-ink-2)";

export function useCalm(): boolean {
    const system = useReducedMotion();
    return useAppStore((s) => s.reducedMotion) || Boolean(system);
}

/** Repeats forever; without motion it goes straight to the last picture. */
function useLoop() {
    const calm = useCalm();
    return (duration: number, more: Transition = {}): Transition =>
        calm ? { duration: 0 } : { duration, repeat: Infinity, ease: "easeInOut", ...more };
}

function Scene({ children }: { children: ReactNode }) {
    return (
        <svg viewBox="0 0 290 96" className="block w-full" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}

const BARS = 29;
/** Taller in the middle, like a voice. */
const reach = (i: number) => 10 + 62 * Math.exp(-(((i - (BARS - 1) / 2) / 7) ** 2));

export function WelcomeScene() {
    const loop = useLoop();
    return (
        <Scene>
            {Array.from({ length: BARS }, (_, i) => {
                const h = reach(i);
                return (
                    <motion.line
                        key={i}
                        x1={5 + i * 10}
                        x2={5 + i * 10}
                        stroke={INK}
                        strokeWidth="4"
                        initial={{ y1: 47, y2: 49 }}
                        animate={{ y1: [47, 48 - h / 2, 44, 48 - h / 3], y2: [49, 48 + h / 2, 52, 48 + h / 3] }}
                        transition={loop(1.9, { delay: i * 0.045, repeatType: "mirror" })}
                    />
                );
            })}
        </Scene>
    );
}

/** The bars follow the real microphone. */
export function MicScene() {
    const bars = useRef<(SVGLineElement | null)[]>([]);
    useEffect(() => {
        let level = 0;
        let phase = 0;
        return addPainter((snap, dt) => {
            const target = useAppStore.getState().muted ? 0 : loudness(snap.rms);
            level = envelope(level, target, 40, 220, dt);
            if (level < 0.004 && target === 0) level = 0;
            phase += dt / 90;
            bars.current.forEach((bar, i) => {
                const half = 1 + (reach(i) / 2) * level * (0.65 + 0.35 * Math.sin(phase + i * 1.7));
                bar?.setAttribute("y1", (48 - half).toFixed(1));
                bar?.setAttribute("y2", (48 + half).toFixed(1));
            });
            return level > 0;
        });
    }, []);
    return (
        <Scene>
            {Array.from({ length: BARS }, (_, i) => (
                <line key={i} ref={(el) => (bars.current[i] = el)} x1={5 + i * 10} x2={5 + i * 10} y1="47" y2="49" stroke={INK} strokeWidth="4" />
            ))}
        </Scene>
    );
}

/** A curve through 73 points; equal counts let one shape flow into another. */
function curve(shape: (t: number) => number, from = 10, to = 280): string {
    return Array.from({ length: 73 }, (_, i) => {
        const x = from + ((to - from) * i) / 72;
        return `${i ? "L" : "M"}${x.toFixed(1)} ${(48 - 30 * shape(i / 72)).toFixed(1)}`;
    }).join(" ");
}
const TAU = Math.PI * 2;
const sine = curve((t) => Math.sin(t * TAU * 3));
const robot = curve((t) => (Math.sin(t * TAU * 3) >= 0 ? 0.8 : -0.8));
const deep = curve((t) => Math.sin(t * TAU * 1.5));
const alien = curve((t) => Math.sin(t * TAU * 6) * (0.35 + 0.65 * Math.abs(Math.sin(t * TAU))));

export function EffectScene() {
    const loop = useLoop();
    return (
        <Scene>
            <motion.path
                initial={{ d: sine }}
                stroke={INK}
                strokeWidth="3.5"
                animate={{ d: [sine, sine, robot, robot, deep, deep, alien, alien, sine] }}
                transition={loop(7, { times: [0, 0.14, 0.25, 0.39, 0.5, 0.64, 0.75, 0.89, 1] })}
            />
        </Scene>
    );
}

export function MonitorScene() {
    const loop = useLoop();
    return (
        <Scene>
            <path d="M105 58 V48 A40 40 0 0 1 185 48 V58" stroke={INK} strokeWidth="5" />
            <rect x="97" y="54" width="17" height="30" rx="7" fill={INK} />
            <rect x="176" y="54" width="17" height="30" rx="7" fill={INK} />
            {[0, 1, 2].map((i) => (
                <motion.g
                    key={i}
                    stroke={INK}
                    strokeWidth="3"
                    animate={{ opacity: [0, 0.8, 0] }}
                    transition={loop(1.8, { delay: i * 0.25 })}
                >
                    <path d={`M${84 - i * 13} ${57 - i * 5} Q${77 - i * 14} 69 ${84 - i * 13} ${81 + i * 5}`} />
                    <path d={`M${206 + i * 13} ${57 - i * 5} Q${213 + i * 14} 69 ${206 + i * 13} ${81 + i * 5}`} />
                </motion.g>
            ))}
        </Scene>
    );
}

const clean = curve((t) => Math.sin(t * TAU * 2.5) * 0.8);
const noisy = curve((t) => {
    const hash = Math.sin(t * 72 * 127.1) * 43758.5;
    return Math.sin(t * TAU * 2.5) * 0.7 + (hash - Math.floor(hash) - 0.5) * 0.9;
});

/** A line passes and leaves the clean voice behind it. */
export function NoiseScene() {
    const loop = useLoop();
    const sweep = loop(4.2, { times: [0, 0.6, 1] });
    return (
        <Scene>
            <defs>
                <clipPath id="tour-clean">
                    <motion.rect y="0" height="96" width="290" animate={{ attrX: [-290, 0, 0] }} transition={sweep} />
                </clipPath>
                <clipPath id="tour-noisy">
                    <motion.rect y="0" height="96" width="290" animate={{ attrX: [0, 290, 290] }} transition={sweep} />
                </clipPath>
            </defs>
            <path d={noisy} stroke={TEXT} strokeWidth="2" clipPath="url(#tour-noisy)" />
            <path d={clean} stroke={INK} strokeWidth="3.5" clipPath="url(#tour-clean)" />
            <motion.line y1="6" y2="90" stroke={INK} strokeWidth="2" initial={{ x1: 0, x2: 0 }} animate={{ x1: [0, 290, 290], x2: [0, 290, 290], opacity: [1, 1, 0] }} transition={sweep} />
        </Scene>
    );
}

function Person({ x, filled }: { x: number; filled?: boolean }) {
    const paint = filled ? { fill: INK } : { stroke: INK, strokeWidth: 3.5 };
    return (
        <g {...paint}>
            <circle cx={x} cy="34" r="14" />
            <path d={`M${x - 26} 82 C${x - 26} 62 ${x - 14} 56 ${x} 56 C${x + 14} 56 ${x + 26} 62 ${x + 26} 82 Z`} />
        </g>
    );
}

/** Speech leaves one person and arrives as another. */
export function AiScene() {
    const loop = useLoop();
    const between = [curve((t) => Math.sin(t * TAU * 2) * 0.35, 90, 200), curve((t) => Math.sin(t * TAU * 2 + Math.PI) * 0.35, 90, 200)];
    return (
        <Scene>
            <Person x={42} />
            <motion.path stroke={INK} strokeWidth="3" initial={{ d: between[0]! }} animate={{ d: [between[0]!, between[1]!, between[0]!] }} transition={loop(1.4, { ease: "linear" })} />
            <motion.g animate={{ opacity: [0.25, 1, 1, 0.25] }} transition={loop(3)}>
                <Person x={248} filled />
            </motion.g>
        </Scene>
    );
}

/** Vomic -> CABLE -> the other app, with sound travelling along the line. */
export function OutputScene() {
    const loop = useLoop();
    return (
        <Scene>
            <path d="M40 38 H250" stroke={FAINT} strokeWidth="3" />
            {[0, 1, 2, 3, 4].map((i) => (
                <motion.circle
                    key={i}
                    cy="38"
                    r="4"
                    fill={INK}
                    initial={{ cx: 40 }}
                    animate={{ cx: [40, 250] }}
                    transition={loop(2.6, { delay: i * 0.52, ease: "linear" })}
                />
            ))}
            {["Vomic", "CABLE", "Discord"].map((name, i) => (
                <g key={name}>
                    <circle cx={40 + i * 105} cy="38" r="21" fill="var(--vm-surface-raised)" stroke={INK} strokeWidth="3" />
                    <text x={40 + i * 105} y="84" textAnchor="middle" fill={TEXT} fontSize="12">
                        {name}
                    </text>
                </g>
            ))}
            <path d="M31 31 L40 47 L49 31" stroke={INK} strokeWidth="3.5" />
            <path d="M136 38 H141 M149 38 H154 M141 31 V45 M149 31 V45" stroke={INK} strokeWidth="3.5" />
            <path d="M240 33 H260 V44 H250 L244 49 V44 H240 Z" stroke={INK} strokeWidth="3" />
        </Scene>
    );
}

export function RecordScene() {
    const loop = useLoop();
    return (
        <Scene>
            <motion.circle cx="50" cy="48" r="26" fill="var(--vm-rec)" initial={{ r: 22 }} animate={{ r: [22, 34, 22], opacity: [0.25, 0.05, 0.25] }} transition={loop(1.8)} />
            <circle cx="50" cy="48" r="16" fill="var(--vm-rec)" />
            <path d="M100 48 H278" stroke={FAINT} strokeWidth="3" />
            <defs>
                <clipPath id="tour-take">
                    <motion.rect y="0" height="96" width="184" animate={{ attrX: [-86, 98, 98] }} transition={loop(4, { times: [0, 0.85, 1], ease: "linear" })} />
                </clipPath>
            </defs>
            <g clipPath="url(#tour-take)" stroke={INK} strokeWidth="4">
                {Array.from({ length: 19 }, (_, i) => {
                    const h = 8 + 22 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * 0.4));
                    return <path key={i} d={`M${102 + i * 9.7} ${48 - h} V${48 + h}`} />;
                })}
            </g>
        </Scene>
    );
}

export function FinishScene() {
    const calm = useCalm();
    return (
        <Scene>
            {!calm &&
                Array.from({ length: 12 }, (_, i) => {
                    const [dx, dy] = [Math.cos((i / 12) * TAU), Math.sin((i / 12) * TAU)];
                    return (
                        <motion.circle
                            key={i}
                            r="3.5"
                            fill={INK}
                            initial={{ cx: 145, cy: 48, opacity: 0 }}
                            animate={{ cx: 145 + dx * (i % 2 ? 70 : 52), cy: 48 + dy * 42, opacity: [0, 1, 0] }}
                            transition={{ duration: 1, delay: 0.45, ease: "easeOut" }}
                        />
                    );
                })}
            <motion.circle cx="145" cy="48" fill={INK} initial={{ r: calm ? 30 : 0 }} animate={{ r: 30 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} />
            <motion.path
                d="M131 49 L141 59 L160 38"
                stroke="var(--vm-accent-ink)"
                strokeWidth="5"
                pathLength={1}
                strokeDasharray="1 1"
                initial={{ strokeDashoffset: calm ? 0 : 1 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: calm ? 0 : 0.4, delay: calm ? 0 : 0.25 }}
            />
        </Scene>
    );
}
