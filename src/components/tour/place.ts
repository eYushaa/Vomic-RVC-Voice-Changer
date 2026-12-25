export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface Size {
    width: number;
    height: number;
}

const GAP = 18;
const EDGE = 14;
/** Below the title bar. */
const TOP = 60;

/** Where the card goes: beside what it explains, never on it, inside the window. */
export function place(hole: Box | null, card: Size, view: Size): { x: number; y: number } {
    const clampX = (x: number) => Math.max(EDGE, Math.min(view.width - card.width - EDGE, x));
    const clampY = (y: number) => Math.max(TOP, Math.min(view.height - card.height - EDGE, y));
    const centre = { x: (view.width - card.width) / 2, y: (view.height - card.height) / 2 };
    if (!hole) return centre;

    const middle = {
        x: clampX(hole.x + hole.width / 2 - card.width / 2),
        y: clampY(hole.y + hole.height / 2 - card.height / 2),
    };
    const right = { x: hole.x + hole.width + GAP, y: middle.y };
    const left = { x: hole.x - GAP - card.width, y: middle.y };
    const above = { x: middle.x, y: hole.y - GAP - card.height };
    const below = { x: middle.x, y: hole.y + hole.height + GAP };
    // Controls in the bottom bar read best with the card on top of them.
    const low = hole.y > view.height * 0.7;
    const fits = (p: { x: number; y: number }) =>
        p.x >= EDGE && p.y >= TOP && p.x + card.width <= view.width - EDGE && p.y + card.height <= view.height - EDGE;
    return (low ? [above, right, left, below] : [right, left, above, below]).find(fits) ?? centre;
}
