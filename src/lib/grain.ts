/**
 * Ensures the fine-grain canvas texture is available.
 *
 * The texture is declared as `--vm-grain-image` in tokens.css so it works even
 * before JS runs. This helper is a defensive fallback: if a build strips the
 * token (or a theme override removes it), we regenerate the same inline
 * fractal-noise SVG at runtime and assign it, so the grain always renders.
 */
const GRAIN_SVG =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function ensureGrain(): void {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const current = getComputedStyle(root).getPropertyValue("--vm-grain-image").trim();
    if (!current) {
        root.style.setProperty("--vm-grain-image", GRAIN_SVG);
    }
}
