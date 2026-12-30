/** The bars of a recording's waveform, and how they move. */

export const BAR = 3;
export const GAP = 2;

/** `peaks` as `count` bars, 0..1. The loudest one is always full height. */
export function toBars(peaks: number[], count: number): number[] {
    if (count <= 0) return [];
    if (peaks.length === 0) return new Array<number>(count).fill(0);
    const bars = Array.from({ length: count }, (_, i) => {
        const from = Math.floor((i * peaks.length) / count);
        const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / count));
        let most = 0;
        for (let p = from; p < to; p += 1) most = Math.max(most, Math.abs(peaks[p]));
        return most;
    });
    // Near silence stays small instead of being blown up.
    const loudest = Math.max(0.05, ...bars);
    return bars.map((b) => (b / loudest) ** 0.8);
}

const GROW_MS = 620;
const SPREAD_MS = 520;
export const SPROUT_MS = GROW_MS + SPREAD_MS;

/** Height of a bar while the waveform grows out of its middle line, with a swing. */
export function sprout(place: number, ms: number): number {
    const t = Math.max(0, Math.min(1, (ms - place * SPREAD_MS) / GROW_MS));
    return t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * 9.4);
}

/** 1 at the middle, gone a few bars away. */
export const near = (distance: number, reach: number) => Math.exp(-((distance / reach) ** 2));
