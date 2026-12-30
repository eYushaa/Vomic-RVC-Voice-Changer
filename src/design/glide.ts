import { way } from "./motion";
import { flushSync } from "react-dom";
import { MIC_VIEWBOX } from "@/components/microphone/geometry";
import { moves } from "./moves";

const DURATION = 460;
const EASING = "cubic-bezier(0.3, 1.32, 0.5, 1)";

const running = new WeakMap<Element, Animation>();

interface Shape {
    x: number;
    y: number;
    size: number;
}

/**
 * Where a part is. A "picture" is drawn as large as fits into the middle of its
 * area, so its middle and scale count; of anything else the upper corner where its text begins.
 */
function shape(part: HTMLElement): Shape {
    const box = part.getBoundingClientRect();
    if (part.dataset.glide !== "picture") return { x: way() > 0 ? box.left : box.right, y: box.top, size: 1 };
    return {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        size: Math.max(0.01, Math.min(box.width / MIC_VIEWBOX.width, box.height / MIC_VIEWBOX.height)),
    };
}

/**
 * Makes a change that moves the parts marked with `data-glide`, and lets them
 * glide to their new places. The page is laid out and drawn once; the way there
 * is only a transform, which stays smooth while the graphics card is busy.
 */
export function glide(change: () => void): void {
    const parts = [...document.querySelectorAll<HTMLElement>("[data-glide]")];
    if (parts.length === 0 || !moves("pages") || typeof parts[0].animate !== "function") {
        change();
        return;
    }
    const before = parts.map(shape);
    flushSync(change);
    for (const part of parts) running.get(part)?.cancel();
    const after = parts.map(shape);
    parts.forEach((part, i) => {
        const [from, to] = [before[i], after[i]];
        const [x, y, size] = [from.x - to.x, from.y - to.y, from.size / to.size];
        if (!part.isConnected || (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(size - 1) < 0.005)) return;
        const picture = part.dataset.glide === "picture";
        running.set(
            part,
            part.animate(
                [{ transform: `translate(${x}px, ${y}px)${picture ? ` scale(${size})` : ""}` }, { transform: "none" }],
                { duration: DURATION, easing: EASING },
            ),
        );
    });
}
