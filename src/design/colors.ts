/**
 * Colour utilities.
 *
 * Accent colours live as hex in the effect catalog; at runtime we convert them
 * into `r g b` triplets so CSS can use them with arbitrary alpha
 * (e.g. `rgb(var(--vm-accent-rgb) / 0.14)`). Everything here is pure and
 * unit-tested.
 */

export interface Rgb {
    r: number;
    g: number;
    b: number;
}

export interface Hsl {
    h: number;
    s: number;
    l: number;
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parse `#rgb` / `#rrggbb` (with or without `#`) into 0-255 channels. */
export function parseHex(hex: string): Rgb {
    const match = HEX_RE.exec(hex.trim());
    if (!match) {
        throw new Error(`Invalid hex colour: "${hex}"`);
    }
    let body = match[1];
    if (body.length === 3) {
        body = body
            .split("")
            .map((c) => c + c)
            .join("");
    }
    return {
        r: parseInt(body.slice(0, 2), 16),
        g: parseInt(body.slice(2, 4), 16),
        b: parseInt(body.slice(4, 6), 16),
    };
}

const clamp255 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

/** Serialise channels back to a lowercase `#rrggbb` string. */
export function toHex({ r, g, b }: Rgb): string {
    return `#${[r, g, b].map((c) => clamp255(c).toString(16).padStart(2, "0")).join("")}`;
}

/** Normalise any accepted hex form to `#rrggbb`. */
export function normalizeHex(hex: string): string {
    return toHex(parseHex(hex));
}

/** Channels as a space-separated triplet for CSS custom properties. */
export function toRgbTriplet(hex: string): string {
    const { r, g, b } = parseHex(hex);
    return `${clamp255(r)} ${clamp255(g)} ${clamp255(b)}`;
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;

    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case rn:
                h = (gn - bn) / d + (gn < bn ? 6 : 0);
                break;
            case gn:
                h = (bn - rn) / d + 2;
                break;
            default:
                h = (rn - gn) / d + 4;
                break;
        }
        h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
    const hn = ((h % 360) + 360) % 360 / 360;
    const sn = Math.max(0, Math.min(100, s)) / 100;
    const ln = Math.max(0, Math.min(100, l)) / 100;

    if (sn === 0) {
        const v = clamp255(ln * 255);
        return { r: v, g: v, b: v };
    }

    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;

    const hue = (t: number) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
    };

    return {
        r: clamp255(hue(hn + 1 / 3) * 255),
        g: clamp255(hue(hn) * 255),
        b: clamp255(hue(hn - 1 / 3) * 255),
    };
}

/** Relative luminance per WCAG 2.1 (sRGB). */
export function relativeLuminance(hex: string): number {
    const { r, g, b } = parseHex(hex);
    const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * Pick a foreground colour that stays readable on top of `background`.
 * Returns either the light or dark theme ink, never a mid-tone.
 */
export function readableInk(
    background: string,
    lightInk = "#F7F6F2",
    darkInk = "#191917",
): string {
    return relativeLuminance(background) > 0.42 ? darkInk : lightInk;
}

/** Linear sRGB-channel interpolation — used for explicit colour tweening. */
export function mixHex(a: string, b: string, t: number): string {
    const ca = parseHex(a);
    const cb = parseHex(b);
    const k = Math.max(0, Math.min(1, t));
    return toHex({
        r: ca.r + (cb.r - ca.r) * k,
        g: ca.g + (cb.g - ca.g) * k,
        b: ca.b + (cb.b - ca.b) * k,
    });
}

/** Lighten (t > 0) or darken (t < 0) a colour by a relative amount. */
export function shade(hex: string, t: number): string {
    const hsl = rgbToHsl(parseHex(hex));
    const target = t >= 0 ? 100 : 0;
    return toHex(hslToRgb({ ...hsl, l: hsl.l + (target - hsl.l) * Math.abs(t) }));
}

/**
 * Resolve `light`/`dark` variants of an accent. Dark mode keeps the same hue
 * but lifts luminance and saturation so strokes read against a dark canvas.
 */
export function themeAccent(hex: string, theme: "light" | "dark"): string {
    const hsl = rgbToHsl(parseHex(hex));
    if (theme === "dark") {
        return toHex(
            hslToRgb({
                h: hsl.h,
                s: Math.min(100, hsl.s * 1.06),
                l: Math.min(72, hsl.l * 0.72 + 22),
            }),
        );
    }
    return normalizeHex(hex);
}
