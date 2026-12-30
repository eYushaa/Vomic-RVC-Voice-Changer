import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { addPainter, loudness } from "@/core/audio/frames";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { BAR_STEP, BarTrack } from "./barTrack";
import { MIC_VIEWBOX } from "./geometry";

const BAR_WIDTH = 3;
/** In units of the microphone drawing: where the bars come out, their middle, the tallest half. */
const EDGE = 66;
const MIDDLE = 204;
const TALLEST = 120;

/** While recording, the voice comes out from behind the microphone as a row of bars. */
export function RecordingBars() {
    // If the take is to stay here, so do the bars until it is there.
    const stays = useSettingsStore((s) => s.settings.recording.afterStop === "microphone");
    const shown = useAppStore((s) => s.isRecording || (stays && s.savingTake));
    return <AnimatePresence>{shown && <Bars key="bars" />}</AnimatePresence>;
}

function Bars() {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const area = canvas?.parentElement;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !area || !ctx) return;

        const track = new BarTrack();
        let width = 0;
        let half = 0;
        let edge = 0;
        let color = "";

        const draw = () => {
            const reach = width / 2 - edge;
            // Without motion the row moves on bar by bar instead of gliding.
            const still = document.documentElement.dataset.reducedMotion === "true";
            ctx.clearRect(0, 0, width, half * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = BAR_WIDTH;
            ctx.lineCap = "round";
            track.levels.forEach((level, i) => {
                const way = i * BAR_STEP + (still ? 0 : track.offset);
                if (way >= reach) return;
                const tall = Math.max(0.5, level * (half - BAR_WIDTH));
                // Fades towards the borders of the picture.
                ctx.globalAlpha = 0.85 * Math.min(1, ((reach - way) / reach) * 1.6);
                ctx.beginPath();
                for (const x of [width / 2 - edge - way, width / 2 + edge + way]) {
                    ctx.moveTo(x, half - tall);
                    ctx.lineTo(x, half + tall);
                }
                ctx.stroke();
            });
        };

        const measure = () => {
            const dpr = window.devicePixelRatio || 1;
            const scale = Math.min(area.clientWidth / MIC_VIEWBOX.width, area.clientHeight / MIC_VIEWBOX.height);
            width = area.clientWidth;
            half = Math.round(TALLEST * scale);
            edge = EDGE * scale;
            track.capacity = Math.max(1, Math.ceil((width / 2 - edge) / BAR_STEP) + 1);
            const top = area.clientHeight / 2 + (MIDDLE - MIC_VIEWBOX.height / 2) * scale - half;
            canvas.width = width * dpr;
            canvas.height = half * 2 * dpr;
            Object.assign(canvas.style, { width: `${width}px`, height: `${half * 2}px`, top: `${top}px` });
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            color = getComputedStyle(canvas).color;
            draw();
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(area);

        const remove = addPainter((snap, dt) => {
            const app = useAppStore.getState();
            if (!app.isRecording || app.isPaused) return false;
            const level = app.muted ? 0 : loudness(snap.rms, app.visualizationSensitivity);
            // The colour follows the chosen effect, looked up ten times a second.
            if (track.advance(dt, level)) color = getComputedStyle(canvas).color;
            draw();
            return true;
        });
        return () => {
            observer.disconnect();
            remove();
        };
    }, []);

    return (
        <motion.canvas
            ref={ref}
            data-testid="recording-bars"
            className="pointer-events-none absolute left-0"
            style={{ color: "rgb(var(--vm-accent-rgb))" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            aria-hidden="true"
        />
    );
}
