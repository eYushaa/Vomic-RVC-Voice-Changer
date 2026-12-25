/** The microphone drawing: a studio microphone in its shock mount, 400 x 560. */

export const MIC_VIEWBOX = { width: 400, height: 560 } as const;

/** Mesh head and metal body; the band covers the gap between them. */
export const GRILLE = "M126 180 V112 C126 60 158 32 200 32 C242 32 274 60 274 112 V180 Z";
export const BODY = "M126 196 H274 V338 C274 362 257 376 236 376 H164 C143 376 126 362 126 338 Z";
export const BAND = { x: 119, y: 178, width: 162, height: 26 } as const;

/** The filling runs from the bottom of the body to the top of the head. */
export const FILL = { top: 32, bottom: 376 } as const;

/** Woven wire of the head: crossing diagonals, clipped to the grille. */
export const MESH = Array.from({ length: 24 }, (_, i) => {
    const x = -40 + i * 14;
    return `M${x} 26 L${x + 160} 186 M${x + 160} 26 L${x} 186`;
}).join(" ");

/** Elastic cords from both sides of the body to the mount. */
export const CORDS = [246, 316]
    .flatMap((y) => [
        `M82 ${y - 18} L126 ${y} L82 ${y + 18}`,
        `M318 ${y - 18} L274 ${y} L318 ${y + 18}`,
    ])
    .join(" ");

/** The mount around the body, and the stand below it. */
export const MOUNT = "M80 214 V330 C80 396 128 428 200 428 C272 428 320 396 320 330 V214";
export const STEM = "M200 450 V508";
export const FOOT = "M120 528 C120 512 152 506 200 506 C248 506 280 512 280 528 Z";

/** The V on the badge. */
export const BADGE = { x: 200, y: 330, r: 17 } as const;
export const BADGE_V = "M192 325 L200 335 L208 325";

/** The wave on the surface repeats after this distance. */
export const WAVE_PERIOD = 120;

/** Surface of the filling, wide enough to slide sideways by one period. */
export const SURFACE = (() => {
    const start = 120 - WAVE_PERIOD;
    let d = `M${start} 0`;
    for (let i = 0; i < 5; i += 1) d += ` q${WAVE_PERIOD / 4} ${i % 2 ? 8 : -8} ${WAVE_PERIOD / 2} 0`;
    return `${d} V360 H${start} Z`;
})();
