/** Pixels from one bar to the next, and how fast the row travels. */
export const BAR_STEP = 8;
const PIXELS_PER_MS = 0.08;

/**
 * The bars of a running recording, newest first. Each holds the loudest moment
 * of its short stretch of time, so a brief sound is never missed.
 */
export class BarTrack {
    levels: number[] = [0];
    /** How far the newest bar has moved, 0..BAR_STEP. */
    offset = 0;

    constructor(public capacity = 1) {}

    /** Move on by `dt` ms at this loudness (0..1). Returns whether a bar was added. */
    advance(dt: number, level: number): boolean {
        this.levels[0] = Math.max(this.levels[0], level);
        this.offset += dt * PIXELS_PER_MS;
        if (this.offset < BAR_STEP) return false;
        this.offset -= BAR_STEP;
        this.levels.unshift(level);
        if (this.levels.length > this.capacity) this.levels.length = this.capacity;
        return true;
    }
}
