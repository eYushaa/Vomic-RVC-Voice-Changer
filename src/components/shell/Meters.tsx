import { useEffect, useRef } from "react";
import { addPainter, loudness, type Painter } from "@/core/audio/frames";
import { envelope } from "@/core/audio/engine";
import { useAppStore } from "@/state/useAppStore";
import { useResolvedTheme } from "@/hooks/useTheme";

/**
 * A canvas on the shared animation loop. `make` receives its context and
 * returns the painter; it runs again whenever the colours change.
 */
function useCanvasPainter(
    width: number,
    height: number,
    make: (ctx: CanvasRenderingContext2D, colors: Colors) => Painter,
    deps: unknown[],
) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const activeEffectId = useAppStore((s) => s.activeEffectId);
    const theme = useResolvedTheme();

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        let remove = addPainter(make(ctx, readColors()));
        // The accent fades to its new colour for a moment: read it again after.
        const recolor = window.setTimeout(() => {
            remove();
            remove = addPainter(make(ctx, readColors()));
        }, 450);
        return () => {
            window.clearTimeout(recolor);
            remove();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [width, height, activeEffectId, theme, ...deps]);

    return <canvas ref={canvasRef} style={{ width, height }} aria-hidden="true" />;
}

/** Horizontal input level meter with a peak-hold tick that falls back. */
export function LevelMeter({ width = 120, segments = 22 }: { width?: number; segments?: number }) {
    const height = 6;
    return useCanvasPainter(
        width,
        height,
        (ctx, colors) => {
            let level = 0;
            let peak = 0;
            let shown = "";
            const segW = width / segments;
            return (snap, dt) => {
                const target = useAppStore.getState().muted ? 0 : loudness(snap.rms);
                level = envelope(level, target, 40, 200, dt);
                if (level < 0.004 && target === 0) level = 0;
                peak = Math.max(target, peak - (dt / 1000) * 0.8, 0);
                const lit = Math.round(level * segments);
                const tick = Math.min(segments - 1, Math.round(peak * segments));

                const next = `${lit}/${tick}`;
                if (next !== shown) {
                    shown = next;
                    ctx.clearRect(0, 0, width, height);
                    for (let i = 0; i < segments; i += 1) {
                        const hot = i / segments > 0.86;
                        ctx.fillStyle = i >= lit ? colors.line : hot ? colors.rec : colors.accent;
                        ctx.fillRect(i * segW + 1, 0, segW - 2, height);
                    }
                    ctx.fillStyle = colors.rec;
                    ctx.fillRect(tick * segW, 0, 2, height);
                }
                return level > 0 || peak > 0;
            };
        },
        [segments],
    );
}

/** Live waveform scope for the recording cluster, filled while recording. */
export function WaveformScope({ width = 168, height = 34 }: { width?: number; height?: number }) {
    const isRecording = useAppStore((s) => s.isRecording);
    return useCanvasPainter(
        width,
        height,
        (ctx, colors) => {
            const mid = height / 2;
            let drawn = -1;
            let flat = false;
            return (snap) => {
                if (snap.timestampMs === drawn) return false;
                drawn = snap.timestampMs;
                const wave = snap.waveform;
                // Less than a quarter pixel high is a straight line.
                const quiet = useAppStore.getState().muted || snap.peak * mid * 1.4 < 0.25;
                if (quiet && flat) return false;
                flat = quiet;

                ctx.clearRect(0, 0, width, height);
                ctx.beginPath();
                for (let i = 0; i < wave.length; i += 1) {
                    const y = mid - (quiet ? 0 : wave[i]) * mid * 1.4;
                    ctx.lineTo((i * width) / (wave.length - 1), y);
                }
                ctx.strokeStyle = colors.accent;
                ctx.lineWidth = 1.4;
                ctx.stroke();
                if (isRecording) {
                    ctx.lineTo(width, mid);
                    ctx.lineTo(0, mid);
                    ctx.closePath();
                    ctx.fillStyle = colors.accentSoft;
                    ctx.fill();
                }
                return false; // the next snapshot brings the next frame
            };
        },
        [isRecording],
    );
}

interface Colors {
    accent: string;
    accentSoft: string;
    line: string;
    rec: string;
}

function readColors(): Colors {
    const root = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
    const accent = read("--vm-accent-rgb", "52 52 50");
    return {
        accent: `rgb(${accent} / 0.9)`,
        accentSoft: `rgb(${accent} / 0.12)`,
        line: read("--vm-line-strong", "rgba(120, 120, 120, 0.5)"),
        rec: read("--vm-rec", "#e0433f"),
    };
}
