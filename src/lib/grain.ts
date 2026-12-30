/**
 * The fine grain on the canvas: a small tile of random dots, dark ones for the
 * light theme and light ones for the dark theme. Drawn once at the start.
 */
const SIZE = 180;

export function ensureGrain(): void {
    if (typeof document === "undefined") return;
    const root = document.documentElement.style;
    if (root.getPropertyValue("--vm-grain-dark")) return;
    const tile = document.createElement("canvas");
    tile.width = SIZE;
    tile.height = SIZE;
    const ctx = tile.getContext("2d");
    if (!ctx) return;
    for (const [name, ink] of [["dark", 0], ["light", 255]] as const) {
        const dots = ctx.createImageData(SIZE, SIZE);
        for (let i = 0; i < dots.data.length; i += 4) {
            dots.data.fill(ink, i, i + 3);
            dots.data[i + 3] = Math.random() * 255;
        }
        ctx.putImageData(dots, 0, 0);
        root.setProperty(`--vm-grain-${name}`, `url(${tile.toDataURL()})`);
    }
}
