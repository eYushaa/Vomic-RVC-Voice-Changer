import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useMoves } from "@/design/moves";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { toBars } from "./waveBars";

/** Out of the record button, on its way, and what it sets off where it lands. */
const RISE = 300;
const FLY = 620;
const BURST = 850;
const CAPSULE = { width: 132, height: 40 };
const BARS = 18;

interface Piece {
    x: number;
    y: number;
    vx: number;
    vy: number;
    turn: number;
    spin: number;
    long: number;
    left: number;
    life: number;
}

const back = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Where the take belongs now: its place in a list, or the way to it in the title bar. */
const goal = (id: string) =>
    document.querySelector(`[data-take="${id}"]`) ?? document.querySelector("[data-takes]") ?? document.querySelector('[data-nav="recordings"]');

/**
 * A finished take jumps out of the record button, flies to its place in the
 * list trailing bars behind it, and lands with a blow.
 */
export function TakeFlight() {
    const id = useAppStore((s) => s.newTake?.id ?? null);
    const calm = !useMoves("recording");
    if (!id) return null;
    return calm ? <Arrived key={id} /> : createPortal(<Flight key={id} id={id} />, document.body);
}

const settle = () => useAppStore.getState().setNewTake(null);

/** Without motion there is nothing to wait for. */
function Arrived() {
    useEffect(settle, []);
    return null;
}

function Flight({ id }: { id: string }) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const land = () => {
            const take = useAppStore.getState().newTake;
            if (take?.id === id && !take.landed) useAppStore.getState().setNewTake({ id, landed: true });
        };
        // If the window is hidden no frame is ever drawn; the take still arrives.
        const landed = window.setTimeout(land, RISE + FLY + 250);
        const over = window.setTimeout(settle, RISE + FLY + BURST + 400);
        const stop = () => {
            window.clearTimeout(landed);
            window.clearTimeout(over);
        };

        const canvas = ref.current;
        const ctx = canvas?.getContext("2d");
        const start = document.querySelector('[data-tour="record"]')?.getBoundingClientRect();
        if (!canvas || !ctx || !start) return stop;

        const dpr = window.devicePixelRatio || 1;
        const [width, height] = [window.innerWidth, window.innerHeight];
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const root = getComputedStyle(document.documentElement);
        const ink = root.getPropertyValue("--vm-ink").trim();
        const paper = root.getPropertyValue("--vm-canvas").trim();
        const bars = toBars(useLibraryStore.getState().recordings.find((r) => r.id === id)?.peaks ?? [], BARS);

        const from = { x: start.left + start.width / 2, y: start.top + start.height / 2 };
        const top = { x: from.x, y: from.y - 74 };
        const pieces: Piece[] = [];
        const throwOut = (x: number, y: number, angle: number, speed: number, life: number) =>
            pieces.push({
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                turn: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 0.02,
                long: 6 + Math.random() * 14,
                left: life,
                life,
            });

        let raf = 0;
        let last = performance.now();
        const born = last;
        let before = { ...top };
        let box = goal(id)?.getBoundingClientRect() ?? start;
        let hit = false;

        const capsule = (x: number, y: number, size: number, angle: number, stretch: number) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.scale(size * stretch, size / stretch);
            ctx.rotate(-angle);
            ctx.fillStyle = ink;
            ctx.beginPath();
            ctx.roundRect(-CAPSULE.width / 2, -CAPSULE.height / 2, CAPSULE.width, CAPSULE.height, CAPSULE.height / 2);
            ctx.fill();
            ctx.fillStyle = paper;
            const gap = (CAPSULE.width - 36) / (BARS - 1);
            bars.forEach((bar, i) => {
                const tall = Math.max(1.5, bar * 12) * (0.8 + 0.2 * Math.sin(last / 60 + i));
                ctx.beginPath();
                ctx.roundRect(-CAPSULE.width / 2 + 18 + i * gap - 1.5, -tall, 3, tall * 2, 1.5);
                ctx.fill();
            });
            ctx.restore();
        };

        const frame = (now: number) => {
            const dt = Math.min(48, now - last);
            last = now;
            const ms = now - born;
            ctx.clearRect(0, 0, width, height);

            // The panel is still opening: the goal moves, and it is followed.
            if (!hit) box = goal(id)?.getBoundingClientRect() ?? box;
            const to = { x: box.left + box.width / 2, y: box.top + box.height / 2 };

            for (let i = pieces.length - 1; i >= 0; i -= 1) {
                const p = pieces[i];
                p.left -= dt;
                if (p.left <= 0) {
                    pieces.splice(i, 1);
                    continue;
                }
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.vy += 0.0011 * dt;
                p.vx *= 0.985;
                p.turn += p.spin * dt;
                const rest = p.left / p.life;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.turn);
                ctx.globalAlpha = Math.min(1, rest * 1.6);
                ctx.fillStyle = ink;
                ctx.beginPath();
                ctx.roundRect(-1.5, -p.long / 2, 3, p.long * rest + 1, 1.5);
                ctx.fill();
                ctx.restore();
            }

            if (ms < RISE) {
                const t = ms / RISE;
                capsule(from.x, from.y + (top.y - from.y) * back(t), Math.max(0.05, back(t)), Math.PI / 2, 1 + 0.35 * Math.sin(t * Math.PI));
            } else if (ms < RISE + FLY) {
                const t = ease((ms - RISE) / FLY);
                // Swings out to the top on the way.
                const bend = { x: (top.x + to.x) / 2, y: Math.min(top.y, to.y) - 90 };
                const at = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c;
                const spot = { x: at(top.x, bend.x, to.x), y: at(top.y, bend.y, to.y) };
                const speed = Math.hypot(spot.x - before.x, spot.y - before.y) / Math.max(1, dt);
                const angle = Math.atan2(spot.y - before.y, spot.x - before.x);
                if (speed > 0.3) {
                    for (let n = 0; n < 2; n += 1) throwOut(spot.x, spot.y, angle + Math.PI + (Math.random() - 0.5) * 1.6, 0.05 + Math.random() * 0.16, 420);
                }
                capsule(spot.x, spot.y, 1 + 0.18 * Math.sin(t * Math.PI) - (box.width < 160 ? 0.6 * t : 0), angle, 1 + Math.min(0.45, speed * 0.16));
                before = spot;
            } else {
                if (!hit) {
                    hit = true;
                    land();
                    for (let i = 0; i < 40; i += 1) {
                        const angle = (i / 40) * Math.PI * 2;
                        throwOut(
                            to.x + (Math.cos(angle) * box.width) / 2,
                            to.y + (Math.sin(angle) * box.height) / 2,
                            angle,
                            0.14 + Math.random() * 0.34,
                            520 + Math.random() * 320,
                        );
                    }
                }
                const since = ms - RISE - FLY;
                ctx.strokeStyle = ink;
                for (const wait of [0, 110, 220]) {
                    const t = (since - wait) / 520;
                    if (t <= 0 || t >= 1) continue;
                    const out = 34 * (1 - (1 - t) ** 3);
                    ctx.globalAlpha = (1 - t) * 0.6;
                    ctx.lineWidth = 3 * (1 - t) + 0.5;
                    ctx.beginPath();
                    ctx.roundRect(box.left - out, box.top - out, box.width + out * 2, box.height + out * 2, 14 + out);
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
            }
            if (ms < RISE + FLY + BURST) raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => {
            stop();
            cancelAnimationFrame(raf);
        };
    }, [id]);

    return <canvas ref={ref} data-testid="take-flight" className="pointer-events-none fixed inset-0 z-[var(--vm-z-splash)] h-full w-full" aria-hidden="true" />;
}
