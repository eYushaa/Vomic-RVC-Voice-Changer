# Vomic design system

The interface is treated as an **instrument**, not a form. This document covers
the token system, colour handling, the asymmetric effect strip, the microphone
SVG segment model, the motion vocabulary and dark mode. It reflects the actual
code in `src/styles/`, `src/design/` and `src/components/`.

---

## 1. Tokens

[`src/styles/tokens.css`](../src/styles/tokens.css) is the single source of
truth. No component hard-codes a raw hex value — everything consumes a custom
property.

### Typography
`--vm-font-sans` / `--vm-font-mono` are ordered fallback chains (Geist →
Inter → … → `Segoe UI` on a bare Windows box). A size scale runs from
`--vm-fs-wordmark` (33px) down to `--vm-fs-micro` (10.5px), with tight line
heights (`--vm-lh-tight` 1.05) and careful tracking
(`--vm-track-wordmark` −0.055em, `--vm-track-label` +0.14em for the wide,
uppercase labels).

### Spacing & radii
`--vm-space-1..10` (4→72px) and a breathing outer margin
`--vm-margin: clamp(22px, 2.6vw, 40px)`. Radii: `--vm-radius-strip` 13px,
`--vm-radius-surface` 18px, `--vm-radius-control` 10px, `--vm-radius-pill` 999px.

### Layout constants
`--vm-titlebar-h` 52px, `--vm-bottom-h` 84px, `--vm-strip-h` 52px,
`--vm-strip-gap` 9px, and a z-scale (`--vm-z-bg` … `--vm-z-splash`).

### Motion tokens
`--vm-dur-quick` 110ms, `--vm-dur-hover` 180ms, `--vm-dur-color` 380ms,
`--vm-dur-select` 440ms, with `--vm-ease-out` / `--vm-ease-in-out` curves.

---

## 2. Colour

Two themes, both warm and never pure black/white:

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | `#f7f6f2` | `#151513` |
| Surface | `#faf9f6` | `#1e1e1c` |
| Ink | `#191917` | `#f5f4ef` |
| Ink-2 / Ink-3 | `#85837c` / `#aaa79e` | `#92928a` / `#6d6d66` |
| Rec (record red) | `#e0433f` | `#f0554f` |
| Strip | `rgba(210,207,197,0.42)` | `rgba(255,255,245,0.07)` |

### Accent plumbing
The active effect's signature colour is written at runtime into
`--vm-accent` + `--vm-accent-rgb` (a space-separated triplet). Components build
tints from it, e.g. `--vm-accent-soft: rgb(var(--vm-accent-rgb) / 0.14)`.
Because `--vm-accent-rgb` is a separate property, alpha compositing needs no JS
recomputation and recolouring **tweens** via `--vm-dur-color`.

### `readableInk` and colour utilities
[`src/design/colors.ts`](../src/design/colors.ts) is pure and unit-tested
(`colors.test.ts`):

- `parseHex` / `toHex` / `normalizeHex` — accept `#rgb` and `#rrggbb`.
- `toRgbTriplet(hex)` → `"r g b"` for CSS custom properties.
- `rgbToHsl` / `hslToRgb`, `mixHex`, `shade`.
- `relativeLuminance(hex)` — WCAG 2.1 sRGB relative luminance.
- **`readableInk(background, lightInk="#F7F6F2", darkInk="#191917")`** — returns
  either the light or dark theme ink (never a mid-tone) by comparing the
  background's relative luminance against the **0.42** threshold. This is how
  text placed on an accent chip always stays legible.
- **`themeAccent(hex, theme)`** — in dark mode keeps the hue but lifts
  saturation (×1.06, capped) and remaps luminance (`l*0.72 + 22`, capped at 72)
  so a stroke reads against a dark canvas.

---

## 3. The asymmetric effect strip

Effects are laid out as a **strip collection**, not a grid. Each
`EffectDefinition` carries a `width` in `0..1` — a *deliberately irregular*,
*stable* (never randomised) fraction of the strip track, so the silhouette
reads like a frequency spectrum and is identical on every launch. Typical
widths are 0.5–0.9.

- Colour: each effect has a signature `accent` (`#rrggbb`); the UI derives
  tints and picks ink with `readableInk`.
- Icon: a stroke-only, `currentColor` glyph from the `EffectIconName` set
  ([`src/components/icons.tsx`](../src/components/icons.tsx)), so it recolours
  with the strip.
- Index: a small monospaced number (`index`) anchors each strip in the bank.
- Selection: choosing an effect crossfades the strip states and the microphone's
  accent over `--vm-dur-select` (440ms) with the `select` spring.
- **Neighbour ripple:** strips animate with coordinated neighbour motion
  (`spring.neighbor`) so a selection reads as a ripple across the collection
  rather than a single flipping element.

The strip track uses `--vm-strip-h` (52px) and `--vm-strip-gap` (9px), with
`--vm-radius-strip` corners.

---

## 4. Microphone

[`src/components/microphone/Microphone.tsx`](../src/components/microphone/Microphone.tsx)
is the centrepiece: a studio microphone in a shock mount; the voice rises
through its body into the mesh head. Its shapes live in `geometry.ts`.

- React renders the SVG **once**. A painter then moves one path, the filling,
  clipped to body and head.
- The level is in decibels (`loudness` in `src/core/audio/frames.ts`): speech
  fills about half of it, room noise leaves it empty.
- Colour comes entirely from `--vm-accent-rgb`, so it follows the effect.
- Muted, the drawing is dimmed; with `available=false` it is labelled
  `Microphone unavailable`.

**One animation loop.** Everything that moves with the sound registers a
painter with `addPainter` in `frames.ts`. The loop runs at up to 60 fps, only
while something moves, and painters leave the DOM alone when nothing visible
changed. Do not add endless animations (`repeat: Infinity`, `animate-pulse`) to
the idle window: on a fast display each one repaints it up to 180 times a second.

[`AmbientField.tsx`](../src/components/microphone/AmbientField.tsx) draws faint
still rings behind the microphone.

---

## 5. Motion vocabulary

[`src/design/motion.ts`](../src/design/motion.ts) centralises every animation so
the whole instrument moves with one personality: **spring-based, minimal
overshoot, no exaggerated bouncing.**

### Springs
| Name | Character | Use |
| --- | --- | --- |
| `select` | stiffness 320, damping 34 | Selection / layout resize (350–500ms feel) |
| `hover` | stiffness 520, damping 38 | Hover nudges (nearly critically damped) |
| `neighbor` | stiffness 260, damping 32 | Coordinated neighbour motion (ripple) |
| `enter` | stiffness 280, damping 30 | List / panel entry |

### Durations
`quick` 0.11s, `hover` 0.18s, `select` 0.44s, `color` 0.38s, `slow` 0.72s,
`splash` 0.98s.

### Variants
- `fadeRise` — opacity + small Y offset (enter/exit).
- `staggerParent(stagger, delayChildren)` — stagger children in.
- `stripEntrance(index)` — horizontal scale-x + slide for strips on first paint,
  with a `0.18 + index * 0.028` delay cascade.
- `viewTransition` / `overlayTransition` — cross-fades for view and overlay
  changes.

### Reduced motion
Motion is centralised precisely so it can be disabled in one place. Setting
`data-reduced-motion="true"` collapses every CSS duration token to `1ms`
(`tokens.css`), and the `prefers-reduced-motion: reduce` media query does the
same unless the app has explicitly opted out (`data-reduced-motion="false"`).
The React springs read the same preference via the theme hook.

---

## 6. Dark mode

Dark mode is a first-class theme, not an inversion:

- It uses a warm near-black canvas (`#151513`), never `#000`.
- Grain and ambient opacities rise (`--vm-grain-opacity` 0.05 vs 0.028;
  `--vm-ambient-opacity` 0.85 vs 0.5) so the dark surface still reads as a
  physical material.
- Accents are remapped by `themeAccent(hex, "dark")` (hue preserved, saturation
  and luminance lifted) so strokes and icons keep contrast.
- `readableInk` guarantees text on accent chips stays legible in both themes.

The theme is applied as `data-theme="light|dark"` on the root and driven by the
`Theme` setting (`light | dark | system`).

---

## 7. Material texture

The canvas is not a flat fill. An inline SVG fractal-noise data URI
(`--vm-grain-image`) is repeated at a near-imperceptible opacity
(`--vm-grain-opacity`) to give the surface physicality; `--vm-shadow-lift`
provides a single, restrained elevation shadow. The ambient layer
(`AmbientField`) adds the atmospheric depth behind the microphone.
