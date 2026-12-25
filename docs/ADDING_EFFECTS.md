# Adding effects & marketplace packs

Vomic effects are **pure declarative data**. An effect is metadata (for the
asymmetric strip UI) plus a `ChainModule[]` processing graph that the Rust DSP
engine compiles into an audio graph. Nothing in an effect or a pack executes —
which is exactly what makes marketplace packs safe to load.

This guide covers three things:

1. Adding a **built-in** effect (edit `src/core/effects/catalog.ts`).
2. How the **Rust interpreter** consumes the chain.
3. Authoring a declarative **marketplace pack** (`PackManifest` + integrity).

---

## 1. Add a built-in effect

All built-ins live in [`src/core/effects/catalog.ts`](../src/core/effects/catalog.ts)
as `EffectDefinition` objects. The file exposes small builders — `param(...)`
and `mod(...)` — plus reusable sub-graphs (`compressor()`, `limiter()`,
`highpass()`, `lowpass()`).

### The shape

```ts
export interface EffectDefinition {
    id: string;                 // stable, unique, used as the effect key
    name: string;               // "Deep Voice"
    description: string;        // one line, shown under the microphone
    blurb?: string;             // longer text for the Voice Lab
    category: "basic" | "creative" | "professional" | "ai" | "custom";
    accent: string;             // signature colour, "#rrggbb"
    width: number;              // 0..1 resting width on the strip track
    icon: EffectIconName;       // see the icon union in types.ts
    index: number;              // monospaced index shown on the strip
    chain: ChainModule[];       // the processing graph (applied in order)
    intensity: number;          // recommended default intensity, 0..1
    featured?: boolean;         // the four "hero" effects enabled by default
}
```

> **Widths are deliberately irregular.** Use 0.5–0.9, *stable constants never
> randomised*, so the strip reads as a frequency spectrum and its silhouette is
> identical on every launch. Reach for `0.5`–`0.9`, not `0.7` everywhere.

### Worked example — a new "Radio Booth" effect

```ts
{
    id: "radiobooth",
    name: "Radio Booth",
    description: "Warm, close, broadcast radio.",
    blurb: "A tight band-pass, gentle compression and a touch of drive give an intimate on-air voice.",
    category: "creative",
    accent: "#B5763C",
    width: 0.63,
    icon: "broadcast",
    index: 12,
    intensity: 0.6,
    chain: [
        // keep only the speech band
        mod("highpass", "hp", "High-pass", [
            param("frequency", "Frequency", 20, 400, 1, 120, "Hz"),
            param("q", "Q", 0.1, 8, 0.05, 0.707),
        ]),
        lowpass(7000),
        // a little "console" drive, blended 35% wet
        mod("saturation", "drive", "Drive", [
            param("drive", "Drive", 0, 1, 0.01, 0.3),
            param("tone", "Tone", 0, 1, 0.01, 0.45),
        ], { mix: 0.35 }),
        compressor({ threshold: -20, ratio: 3, makeup: 4 }),
        // presence lift so consonants cut through
        mod("peakingEq", "presence", "Presence", [
            param("frequency", "Frequency", 1000, 8000, 10, 2600, "Hz"),
            param("gain", "Gain", -12, 12, 0.1, 3, "dB"),
            param("q", "Q", 0.2, 6, 0.05, 0.9),
        ]),
        limiter(-1), // always finish on a safety limiter
    ],
}
```

Notes:
- `param(id, label, min, max, step, value, unit?, extra?)` — `value` must be
  inside `[min, max]`; `extra` may carry `{ compact, options, smoothingMs }`.
- `mod(kind, id, label, params, { enabled?, mix? })` — `id` is unique within the
  chain and is the reorder handle.
- Use a shared-builder sub-graph where possible (`compressor`, `limiter`, …) so
  ranges stay consistent across the catalogue.

### It is validated

[`catalog.test.ts`](../src/core/effects/catalog.test.ts) asserts the catalogue's
invariants (unique ids, in-range params, sensible widths). Run it with
`npm test`. Keep `index` monotonic within a bank and `id` unique across the
whole catalogue.

### The three placeholders you must fill

| Field | Rule |
| --- | --- |
| `id` | Unique across the catalogue. |
| `width` | `0..1`, irregular, stable. |
| `accent` | `#rrggbb`. The UI derives tints via `themeAccent`/`toRgbTriplet` and picks icon ink with `readableInk`. |

---

## 2. How Rust consumes the chain

The chain is **not** compiled by the frontend. `set_effect(effectId, chainJson,
intensity)` serializes the `ChainModule[]` to JSON and sends it to the backend,
which deserializes it into the Rust `ChainModule` type (`src-tauri/src/types.rs`)
and builds the graph.

```
src/core/effects/catalog.ts           src-tauri/src/dsp/
   ChainModule[]  ──set_effect────▶  Chain::build(&modules, sr, block)
                                          │  make_processor(kind, module, …) (presets.rs)
                                          ▼
                                     Vec<ChainLink> { id, enabled, mix, processor }
                                     ChainEngine (active + previous, 50 ms crossfade)
```

- `Chain::build` (`dsp/chain.rs`) calls `make_processor` per node and stores
  `enabled` and `mix` (default `1.0`, clamped `0..1`).
- `Chain::process(buf, intensity)` stashes the dry signal, runs the processor,
  then blends with `wet = mix * intensity`. `intensity = 0` is a pure dry
  passthrough; disabled nodes contribute their input unchanged.
- `ChainEngine` crossfades between the previous and new chain over
  `CROSSFADE_MS = 50 ms`, so changing effects is click- and pop-free.
- `ChainModule::param(id)` / `param_or(id, default)` look up a parameter by id —
  which is why parameter **ids must match** anything the code reads.

### Adding a brand-new **processor kind**

If you need a block the engine does not have yet (i.e. a new `ProcessorKind`),
that is a Rust change, not just data:

1. Add the variant to `ProcessorKind` in `src-tauri/src/types.rs` **and** the
   `ProcessorKind` union in `src/core/effects/types.ts` (both serialize to the
   same camelCase string).
2. Implement a `Processor` in a new `src-tauri/src/dsp/<block>.rs` module
   (allocation-free `process`).
3. Register it in `src-tauri/src/dsp/presets.rs::make_processor`.
4. Add the module to `src-tauri/src/dsp/mod.rs`.

Everything data-only (new effects from existing kinds) needs **no Rust change**.

---

## 3. Author a marketplace pack

A marketplace pack is a ZIP containing a `manifest.json` (the `PackManifest`)
and its payload files. The manifest is validated and its payloads
**integrity-checked**; nothing is executed.

### Schema

TypeScript: `PackManifest` in [`src/core/effects/types.ts`](../src/core/effects/types.ts).
Rust: `PackManifest` in `src-tauri/src/types.rs`, validated by
[`src-tauri/src/pack/manifest.rs`](../src-tauri/src/pack/manifest.rs).

```jsonc
{
  "manifestVersion": 1,
  "id": "com.example.radiobooth",
  "name": "Radio Booth Pack",
  "version": "1.0.0",
  "description": "A warm broadcast voice.",
  "author": { "name": "Studio Example", "homepage": "https://example.invalid" },
  "license": "MIT",
  "kind": "effect",
  "minAppVersion": "0.1.0",
  "accent": "#B5763C",
  "icon": "broadcast",
  "width": 0.63,
  "effect": {
    "name": "Radio Booth",
    "description": "Warm, close, broadcast radio.",
    "category": "creative",
    "accent": "#B5763C",
    "width": 0.63,
    "icon": "broadcast",
    "chain": [ /* ChainModule[] — exactly as in the catalogue */ ],
    "intensity": 0.6
  },
  "integrity": {
    "preset.json": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  }
}
```

### Validation rules (`manifest.rs::validate`)

A manifest is **rejected** unless all of these hold:

| Rule | Detail |
| --- | --- |
| `manifestVersion == 1` | Only version 1 is supported. |
| `id`, `name` non-empty | After trimming. |
| `version` is semver | Parsed with `semver::Version`. |
| `minAppVersion` | Empty allowed; otherwise must be semver. |
| `accent` | Exactly `#rrggbb` (7 chars, `#` + 6 hex). |
| `width` | In `0.0..=1.0`. |
| `integrity` | Every digest must be a **64-char** hex SHA-256; filenames non-empty. |
| `models[].sha256` | Each must be a 64-char hex SHA-256. |
| kind payload | `effect` ⇒ `effect` present & its `chain` valid. `preset-collection` ⇒ `preset` or `effect`. `ai-voice` ⇒ non-empty `models`. |
| chain nodes/params | Each node `id` non-empty; each param `id` non-empty and `min <= max`. |

### Integrity

`integrity` maps **relative filename → SHA-256 hex** for *every* payload file.
Compute it the same way the app does (`sha256_file`, streamed):

```bash
# Windows PowerShell
(Get-FileHash -Algorithm SHA256 .\preset.json).Hash.ToLower()
```
```bash
# macOS / Linux
sha256sum preset.json
```

### Validation rules for `ai-voice` packs

`kind: "ai-voice"` packages additionally reference model assets:

```jsonc
"models": [
  { "filename": "voice.pth", "sha256": "<64-hex>", "bytes": 123456789 }
]
```

The manager verifies each asset's digest on install. The model file itself is
imported (never executed) by the Rust importer; it is only ever loaded inside
the sandboxed Python sidecar on explicit user action. See
[RVC_INTEGRATION.md](RVC_INTEGRATION.md).

### Compatibility

`minAppVersion` is compared against the app version with
`meets_min_app_version`. A version that fails to parse is treated as compatible
(permissive) so a bad tag cannot brick a pack.

---

## Checklist

- [ ] Effect `id` unique; `width` irregular and stable; `accent` is `#rrggbb`.
- [ ] Every `param.value` inside its `[min, max]`; param ids match any code reads.
- [ ] Chain ends with a `limiter` for safety.
- [ ] `npm test` passes (`catalog.test.ts`).
- [ ] For packs: `manifestVersion: 1`, semver versions, and a correct `integrity`
      map for every payload file.
- [ ] For a new processor kind: update **both** `ProcessorKind` unions and
      register the processor in `presets.rs`.
