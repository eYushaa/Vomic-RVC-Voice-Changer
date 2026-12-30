import { t } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import type { RecordingMeta } from "@/core/audio/types";
import { playbackAt, playFrom, setPlaybackAt, togglePlayback } from "@/core/audio/playback";
import { useResolvedTheme } from "@/hooks/useTheme";
import { formatDurationShort } from "@/lib/format";
import { useMoves } from "@/design/moves";
import { useLibraryStore } from "@/state/useLibraryStore";
import { BAR, GAP, near, SPROUT_MS, sprout, toBars } from "./waveBars";

export interface WaveformProps {
    recording: RecordingMeta;
    height: number;
    /** False keeps it flat, so that it can grow once it may be seen. */
    grown?: boolean;
    /** False: it is simply there. */
    sprouting?: boolean;
    /** Unfolds as a whole after so many ms: cheaper than growing, for many at once. */
    unfold?: number;
    /** From one bar to the next, in pixels. */
    step?: number;
    /** Room left free in the middle, e.g. for the microphone in front of it. */
    gap?: number;
    top?: number;
    className?: string;
}

/** Scrolling takes the rows along under a resting mouse; that is not pointing at them. */
let scrolled = -Infinity;
if (typeof window !== "undefined") {
    window.addEventListener("scroll", () => (scrolled = performance.now()), { capture: true, passive: true });
}

/** The colour of the bars, looked up once per theme: asking for it makes the browser work out all styles. */
let ink: { theme: string | undefined; color: string } | null = null;
function inkNow(): string {
    const { theme } = document.documentElement.dataset;
    if (ink?.theme !== theme) ink = { theme, color: getComputedStyle(document.documentElement).getPropertyValue("--vm-ink").trim() };
    return ink!.color;
}

/** A place 0..1 in pixels, and back, with the free room in the middle. */
const toPixels = (place: number, width: number, gap: number) => place * (width - gap) + (place >= 0.5 ? gap : 0);
const toPlace = (x: number, width: number, gap: number) => {
    const side = (width - gap) / 2;
    const at = x <= side ? x : Math.max(side, x - gap);
    return width > gap ? Math.max(0, Math.min(1, at / (width - gap))) : 0;
};

/**
 * A recording as bars. Click or drag to a place and it plays from there; the
 * bars swell under the mouse and where it is playing.
 */
export function Waveform({ recording, height, grown = true, sprouting = true, unfold, step = BAR + GAP, gap = 0, top, className = "" }: WaveformProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const playing = useLibraryStore((s) => s.playingId === recording.id);
    const reduced = !useMoves("lists");
    const theme = useResolvedTheme();
    /** Place under the mouse, and the one being dragged to. */
    const [hover, setHover] = useState<number | null>(null);
    const [drag, setDrag] = useState<number | null>(null);
    const [place, setPlace] = useState(() => playbackAt(recording.id));

    const dragging = useRef(false);

    const live = useRef({ playing, hover, drag, reduced });
    live.current = { playing, hover, drag, reduced };
    const wake = useRef<() => void>(() => undefined);

    useEffect(() => {
        const canvas = canvasRef.current;
        // Drawn by the processor: many small canvases on the graphics card are slow
        // to scroll, most of all while AI Voice keeps it busy.
        const ctx = canvas?.getContext("2d", { willReadFrequently: true });
        if (!canvas || !ctx) return;
        let bars: number[] = [];
        let width = 0;
        let margin = 0;
        let raf = 0;
        let last = 0;
        let color = "";
        let lift = 0; // how much the bars under the mouse stand out
        let at = 0; // where that is, in bars
        const born = performance.now();

        const frame = (now: number) => {
            raf = 0;
            if (now - last < 14 && last <= now) {
                raf = requestAnimationFrame(frame);
                return;
            }
            const dt = Math.min(64, now - last);
            last = now;
            const s = live.current;
            const aim = s.drag ?? s.hover;
            const calm = s.reduced;
            const head = (s.drag ?? playbackAt(recording.id)) * bars.length;
            const pull = calm ? 1 : 1 - Math.exp(-dt / 70);
            lift += ((aim === null ? 0 : 1) - lift) * pull;
            if (aim !== null) at = lift < 0.05 ? aim * bars.length : at + (aim * bars.length - at) * pull;
            const growing = !calm && sprouting && grown && now - born < SPROUT_MS;

            ctx.clearRect(0, 0, width, height);
            ctx.fillStyle = color;
            const middle = height / 2;
            bars.forEach((bar, i) => {
                let tall = bar * middle * 0.74;
                if (!calm) {
                    tall *= 1 + 0.34 * lift * near(i + 0.5 - at, 5);
                    if (s.playing) tall *= 1 + 0.3 * near(i + 0.5 - head, 4) * (0.65 + 0.35 * Math.sin(now / 90 + i));
                    if (!grown) tall = 0;
                    else if (growing) tall *= sprout(i / bars.length, now - born);
                }
                tall = Math.max(1, Math.min(middle, tall));
                // Fills up bar by bar, the one it is in partly.
                const done = Math.max(0, Math.min(1, head - i));
                const ahead = aim !== null && i < aim * bars.length ? 0.2 * lift : 0;
                ctx.globalAlpha = 0.26 + ahead * (1 - done) + 0.74 * done;
                ctx.beginPath();
                ctx.roundRect(margin + i * step + (gap > 0 && i >= bars.length / 2 ? gap : 0), middle - tall, BAR, tall * 2, BAR / 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
            if (s.playing || s.drag !== null || head > 0) {
                const x = Math.max(1, Math.min(width - 1, toPixels(head / bars.length, width, gap)));
                ctx.fillRect(x - 0.75, 0, 1.5, height);
                ctx.beginPath();
                ctx.arc(x, 3, s.drag !== null ? 4 : 3, 0, Math.PI * 2);
                ctx.fill();
            }
            const settling = aim === null ? lift > 0.01 : lift < 0.99 || Math.abs(aim * bars.length - at) > 0.05;
            if (s.playing || growing || settling) raf = requestAnimationFrame(frame);
        };
        wake.current = () => {
            color = inkNow();
            raf ||= requestAnimationFrame(frame);
        };

        const measure = ([entry]: { contentRect: { width: number } }[]) => {
            const dpr = window.devicePixelRatio || 1;
            width = entry.contentRect.width;
            if (width === 0) return;
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const count = Math.floor((width - gap + step - BAR) / step);
            bars = toBars(recording.peaks, gap > 0 ? count - (count % 2) : count);
            margin = gap > 0 ? (width - gap - bars.length * step) / 2 : 0;
            wake.current();
        };
        // Reports the size once at the start too, without a layout of its own.
        const observer = new ResizeObserver(measure);
        observer.observe(canvas);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(raf);
            wake.current = () => undefined;
        };
        // Whether it grows only counts when it appears.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recording.id, recording.peaks, height, grown, step, gap]);

    useEffect(() => wake.current(), [playing, hover, drag, reduced, theme, place]);

    // For screen readers, and so that the time beside it can follow.
    useEffect(() => {
        setPlace(playbackAt(recording.id));
        if (!playing) return;
        const id = window.setInterval(() => setPlace(playbackAt(recording.id)), 250);
        return () => window.clearInterval(id);
    }, [playing, recording.id]);

    const under = (e: React.PointerEvent<HTMLElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        return toPlace(e.clientX - box.left, box.width, gap);
    };
    const go = (to: number) => {
        const next = Math.max(0, Math.min(1, to));
        setPlaybackAt(recording.id, next);
        setPlace(next);
    };
    const shown = drag ?? hover;
    const time = (part: number) => formatDurationShort(part * recording.durationMs);

    return (
        <div
            role="slider"
            tabIndex={0}
            aria-label={t("recordings.position", { name: recording.name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(place * 100)}
            aria-valuetext={time(place)}
            className={`relative cursor-pointer touch-none no-drag ${className}`}
            style={{ height, top }}
            onPointerMove={(e) => {
                if (dragging.current) setDrag(under(e));
                else if (performance.now() - scrolled > 150) setHover(under(e));
            }}
            onPointerLeave={() => setHover(null)}
            onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                dragging.current = true;
                setDrag(under(e));
            }}
            onPointerUp={(e) => {
                if (!dragging.current) return;
                dragging.current = false;
                const to = under(e);
                setDrag(null);
                setPlace(to);
                void playFrom(recording, to);
            }}
            onPointerCancel={() => {
                dragging.current = false;
                setDrag(null);
            }}
            onKeyDown={(e) => {
                const second = 1000 / Math.max(1000, recording.durationMs);
                const now = playbackAt(recording.id);
                if (e.key === "ArrowRight") go(now + second);
                else if (e.key === "ArrowLeft") go(now - second);
                else if (e.key === "Home") go(0);
                else if (e.key === "End") go(1);
                else if (e.key === "Enter" || e.key === " ") void togglePlayback(recording);
                else return;
                e.preventDefault();
            }}
        >
            <canvas ref={canvasRef} className={`block w-full text-ink ${unfold === undefined ? "" : "vomic-unfold"}`} style={{ height, animationDelay: `${unfold ?? 0}ms` }} aria-hidden="true" />
            {shown !== null && (
                <span
                    aria-hidden="true"
                    className="vomic-tooltip vomic-tech pointer-events-none absolute bottom-full z-[1] mb-0.5 -translate-x-1/2"
                    style={{ left: `clamp(18px, calc((100% - ${gap}px) * ${shown} + ${shown >= 0.5 ? gap : 0}px), calc(100% - 18px))` }}
                >
                    {time(shown)}
                </span>
            )}
        </div>
    );
}
