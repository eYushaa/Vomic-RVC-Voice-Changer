import { useMemo, useState } from "react";
import { motion } from "motion/react";
import type { ChainModule, CustomPreset, EffectIconName, ProcessorKind } from "@/core/effects/types";
import { EFFECT_ECHO } from "@/core/effects/catalog";
import { chainResponse } from "@/core/effects/dspGraph";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { effectIcons, IconPlus, IconTrash, IconExport, IconDownload } from "@/components/icons";
import { Field, Segmented, Slider, Toggle, Tooltip, EmptyState } from "@/components/ui";
import { spring, fadeRise, staggerParent } from "@/design/motion";
import { themeAccent } from "@/design/colors";
import { useResolvedTheme } from "@/hooks/useTheme";

const PROCESSOR_KINDS: ProcessorKind[] = [
    "noiseGate", "denoise", "highpass", "lowpass", "bandpass", "peakingEq", "lowShelf",
    "highShelf", "pitchShift", "formantShift", "compressor", "limiter", "deEsser", "agc",
    "saturation", "bitcrush", "ringMod", "autowah", "distortion", "chorus", "flanger",
    "phaser", "delay", "reverb", "telephone", "megaphone", "spatial", "vocoder", "subSynth", "radio",
];

const ICON_KEYS = Object.keys(effectIcons) as EffectIconName[];

/** Modular chain builder with a real EQ response graph and preset management. */
export function VoiceLabView() {
    const presets = useLibraryStore((s) => s.presets);
    const addPreset = useLibraryStore((s) => s.addPreset);
    const updatePreset = useLibraryStore((s) => s.updatePreset);
    const removePreset = useLibraryStore((s) => s.removePreset);
    const pushToast = useAppStore((s) => s.pushToast);
    const resolvedTheme = useResolvedTheme();

    const [selectedId, setSelectedId] = useState<string | null>(presets[0]?.id ?? null);

    const selected = presets.find((p) => p.id === selectedId) ?? null;

    const createPreset = () => {
        const now = new Date().toISOString();
        const preset: CustomPreset = {
            id: `preset-${Date.now()}`,
            name: "New Preset",
            description: "Custom chain",
            accent: "#5269E8",
            icon: "sliders",
            width: 0.7,
            chain: EFFECT_ECHO.chain.map(cloneModule),
            intensity: 0.5,
            createdAt: now,
            updatedAt: now,
        };
        addPreset(preset);
        setSelectedId(preset.id);
    };

    const response = useMemo(
        () => chainResponse(selected?.chain ?? [], 160),
        [selected?.chain],
    );

    const accent = themeAccent(selected?.accent ?? "#5269E8", resolvedTheme);

    const updateChain = (chain: ChainModule[]) => {
        if (!selected) return;
        updatePreset(selected.id, { chain, updatedAt: new Date().toISOString() });
        if (isTauri()) {
            void bridge
                .setEffect(selected.id, chain, selected.intensity)
                .catch(() => undefined);
        }
    };

    return (
        <div className="grid h-full grid-cols-[300px_1fr] gap-[var(--vm-margin)] px-[var(--vm-margin)] pb-4 pt-2">
            {/* preset list */}
            <aside className="flex min-h-0 flex-col gap-3">
                <div className="flex items-center justify-between">
                    <h1 className="vomic-heading" style={{ fontSize: "var(--vm-fs-heading)" }}>
                        Voice Lab
                    </h1>
                    <Tooltip label="New preset">
                        <button className="vomic-iconbtn no-drag" aria-label="New preset" onClick={createPreset}>
                            <IconPlus width={16} height={16} />
                        </button>
                    </Tooltip>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    <motion.ul variants={staggerParent(0.03)} initial="hidden" animate="show" className="flex flex-col gap-1.5">
                        {presets.map((p) => {
                            const Icon = effectIcons[p.icon] ?? effectIcons.sliders;
                            const on = p.id === selectedId;
                            return (
                                <motion.li key={p.id} variants={fadeRise}>
                                    <button
                                        className="flex w-full items-center gap-2.5 rounded-[var(--vm-radius-control)] px-3 py-2 text-left no-drag transition-colors"
                                        aria-pressed={on}
                                        onClick={() => setSelectedId(p.id)}
                                        style={{
                                            background: on ? "var(--vm-strip-hover)" : "var(--vm-strip)",
                                            transitionDuration: "var(--vm-dur-quick)",
                                        }}
                                    >
                                        <span style={{ color: themeAccent(p.accent, resolvedTheme) }}>
                                            <Icon width={16} height={16} />
                                        </span>
                                        <span className="truncate text-ink">{p.name}</span>
                                    </button>
                                </motion.li>
                            );
                        })}
                    </motion.ul>
                    {presets.length === 0 && (
                        <EmptyState
                            title="No presets"
                            description="Create a preset to start building a chain."
                            action={
                                <button
                                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                                    style={{ background: "var(--vm-accent)" }}
                                    onClick={createPreset}
                                >
                                    New preset
                                </button>
                            }
                        />
                    )}
                </div>
            </aside>

            {/* editor */}
            <section className="flex min-h-0 flex-col gap-4 overflow-y-auto pr-1">
                {!selected ? (
                    <EmptyState title="Select a preset" description="Choose a preset on the left, or create one." />
                ) : (
                    <>
                        <PresetHeader
                            preset={selected}
                            onRename={(name) => updatePreset(selected.id, { name })}
                            onPatch={(patch) => updatePreset(selected.id, patch)}
                            onDelete={() => {
                                removePreset(selected.id);
                                setSelectedId(null);
                            }}
                        />

                        {/* response graph */}
                        <ResponseGraph points={response} accent={accent} />

                        {/* modules */}
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <span className="vomic-label">Modules</span>
                                <AddModuleMenu onAdd={(kind) => updateChain([...selected.chain, makeModule(kind)])} />
                            </div>
                            {selected.chain.length === 0 && (
                                <span className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                                    No modules yet.
                                </span>
                            )}
                            {selected.chain.map((module, index) => (
                                <ModuleEditor
                                    key={module.id}
                                    module={module}
                                    accent={accent}
                                    onChange={(next) => {
                                        const chain = selected.chain.slice();
                                        chain[index] = next;
                                        updateChain(chain);
                                    }}
                                    onMove={(dir) => {
                                        const chain = selected.chain.slice();
                                        const target = index + dir;
                                        if (target < 0 || target >= chain.length) return;
                                        [chain[index], chain[target]] = [chain[target], chain[index]];
                                        updateChain(chain);
                                    }}
                                    onRemove={() => updateChain(selected.chain.filter((m) => m.id !== module.id))}
                                />
                            ))}
                        </div>

                        <ABCompare onToggle={(useB) => {
                            pushToast({
                                kind: "info",
                                message: useB ? "Playing processed signal." : "Playing original signal.",
                            });
                            if (isTauri()) {
                                void bridge
                                    .setEffect(useB ? selected.id : "__bypass__", selected.chain, useB ? selected.intensity : 0)
                                    .catch(() => undefined);
                            }
                        }} />
                    </>
                )}
            </section>
        </div>
    );
}

function PresetHeader({
    preset,
    onRename,
    onPatch,
    onDelete,
}: {
    preset: CustomPreset;
    onRename: (name: string) => void;
    onPatch: (patch: Partial<CustomPreset>) => void;
    onDelete: () => void;
}) {
    const pushToast = useAppStore((s) => s.pushToast);

    const exportPreset = () => {
        const json = JSON.stringify(preset, null, 2);
        navigator.clipboard?.writeText(json).then(
            () => pushToast({ kind: "success", message: "Preset JSON copied to clipboard." }),
            () => pushToast({ kind: "error", message: "Could not copy preset." }),
        );
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
                <input
                    value={preset.name}
                    aria-label="Preset name"
                    onChange={(e) => onRename(e.target.value)}
                    className="vomic-heading bg-transparent text-ink no-drag"
                    style={{ fontSize: "var(--vm-fs-heading)" }}
                />
                <div className="ml-auto flex items-center gap-1">
                    <Tooltip label="Export preset">
                        <button className="vomic-iconbtn no-drag" aria-label="Export preset" onClick={exportPreset}>
                            <IconExport width={15} height={15} />
                        </button>
                    </Tooltip>
                    <Tooltip label="Duplicate">
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label="Duplicate"
                            onClick={() => pushToast({ kind: "info", message: "Duplicate via New preset." })}
                        >
                            <IconDownload width={15} height={15} />
                        </button>
                    </Tooltip>
                    <Tooltip label="Delete preset">
                        <button className="vomic-iconbtn no-drag" aria-label="Delete preset" onClick={onDelete}>
                            <IconTrash width={15} height={15} />
                        </button>
                    </Tooltip>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
                <Field label="Accent">
                    <input
                        type="color"
                        value={preset.accent}
                        aria-label="Preset accent"
                        onChange={(e) => onPatch({ accent: e.target.value })}
                        className="h-8 w-full rounded-[var(--vm-radius-small)] border border-[var(--vm-line)] no-drag"
                    />
                </Field>
                <Field label="Icon">
                    <select
                        value={preset.icon}
                        aria-label="Preset icon"
                        onChange={(e) => onPatch({ icon: e.target.value as EffectIconName })}
                        className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] bg-transparent px-2 py-1.5 text-ink no-drag"
                        style={{ background: "var(--vm-surface)" }}
                    >
                        {ICON_KEYS.map((k) => (
                            <option key={k} value={k}>
                                {k}
                            </option>
                        ))}
                    </select>
                </Field>
                <Slider
                    label="Width"
                    value={preset.width}
                    min={0.5}
                    max={0.9}
                    step={0.01}
                    digits={2}
                    onChange={(v) => onPatch({ width: v })}
                />
            </div>
        </div>
    );
}

/** SVG magnitude-response graph computed from real biquad coefficients. */
function ResponseGraph({ points, accent }: { points: { hz: number; db: number }[]; accent: string }) {
    const width = 640;
    const height = 180;
    const dbRange = 30; // ±30 dB window
    const path = useMemo(() => {
        if (points.length === 0) return "";
        let d = "";
        points.forEach((p, i) => {
            const x = (i / (points.length - 1)) * width;
            const y = height / 2 - (clampDb(p.db) / dbRange) * (height / 2);
            d += `${i === 0 ? "M" : " L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
        });
        return d;
    }, [points]);

    const gridhz = [100, 1000, 10000];
    return (
        <div className="rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] p-3" style={{ background: "var(--vm-strip)" }}>
            <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="EQ frequency response">
                {/* gridlines */}
                {[-20, -10, 0, 10, 20].map((db) => {
                    const y = height / 2 - (db / dbRange) * (height / 2);
                    return (
                        <g key={db}>
                            <line x1={0} y1={y} x2={width} y2={y} stroke="var(--vm-line)" strokeWidth={db === 0 ? 1.4 : 1} />
                            <text x={4} y={y - 3} fill="var(--vm-ink-3)" fontSize={9}>
                                {db > 0 ? `+${db}` : db}
                            </text>
                        </g>
                    );
                })}
                {gridhz.map((hz) => {
                    const x = (Math.log10(hz / 20) / Math.log10(20000 / 20)) * width;
                    return (
                        <g key={hz}>
                            <line x1={x} y1={0} x2={x} y2={height} stroke="var(--vm-line)" strokeWidth={1} />
                            <text x={x + 3} y={height - 4} fill="var(--vm-ink-3)" fontSize={9}>
                                {hz >= 1000 ? `${hz / 1000}k` : hz}
                            </text>
                        </g>
                    );
                })}
                <path d={path} fill="none" stroke={accent} strokeWidth={2} />
            </svg>
        </div>
    );
}

function ModuleEditor({
    module,
    accent,
    onChange,
    onMove,
    onRemove,
}: {
    module: ChainModule;
    accent: string;
    onChange: (module: ChainModule) => void;
    onMove: (dir: -1 | 1) => void;
    onRemove: () => void;
}) {
    return (
        <motion.div
            layout
            transition={spring.enter}
            className="rounded-[var(--vm-radius-surface)] border border-[var(--vm-line)] p-3"
            style={{ background: "var(--vm-surface)" }}
        >
            <div className="flex items-center gap-3">
                <span className="block rounded-full" style={{ width: 7, height: 7, background: accent }} />
                <span className="text-ink" style={{ fontWeight: 600 }}>{module.label}</span>
                <span className="vomic-tech" style={{ opacity: 0.6 }}>{module.kind}</span>
                <div className="ml-auto flex items-center gap-1">
                    <Toggle checked={module.enabled} onChange={(v) => onChange({ ...module, enabled: v })} aria-label={`Enable ${module.label}`} />
                    <button className="vomic-iconbtn no-drag" aria-label="Move up" onClick={() => onMove(-1)}>↑</button>
                    <button className="vomic-iconbtn no-drag" aria-label="Move down" onClick={() => onMove(1)}>↓</button>
                    <button className="vomic-iconbtn no-drag" aria-label="Remove module" onClick={onRemove}>
                        <IconTrash width={14} height={14} />
                    </button>
                </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
                {module.params.map((p) =>
                    p.options ? (
                        <Segmented
                            key={p.id}
                            label={p.label}
                            size="sm"
                            value={p.value}
                            options={p.options}
                            onChange={(v) => onChange(replaceParam(module, p.id, v))}
                        />
                    ) : (
                        <Slider
                            key={p.id}
                            label={p.label}
                            unit={p.unit}
                            value={p.value}
                            min={p.min}
                            max={p.max}
                            step={p.step}
                            digits={p.step < 0.1 ? 2 : 1}
                            onChange={(v) => onChange(replaceParam(module, p.id, v))}
                        />
                    ),
                )}
            </div>
        </motion.div>
    );
}

function ABCompare({ onToggle }: { onToggle: (useB: boolean) => void }) {
    const [mode, setMode] = useState<"a" | "b">("b");
    return (
        <div className="flex items-center gap-3">
            <span className="vomic-label">Compare</span>
            <Segmented
                value={mode}
                onChange={(v) => {
                    setMode(v);
                    onToggle(v === "b");
                }}
                options={[
                    { value: "a", label: "Original" },
                    { value: "b", label: "Processed" },
                ]}
                aria-label="A/B compare"
            />
        </div>
    );
}

function AddModuleMenu({ onAdd }: { onAdd: (kind: ProcessorKind) => void }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="relative">
            <button
                className="flex items-center gap-1.5 rounded-[var(--vm-radius-pill)] px-3 py-1 text-[var(--vm-accent-ink)] no-drag"
                style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-micro)" }}
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
            >
                <IconPlus width={13} height={13} /> Add module
            </button>
            {open && (
                <div
                    className="absolute right-0 top-full z-[var(--vm-z-overlay)] mt-1 max-h-72 w-52 overflow-y-auto rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-1"
                    style={{ background: "var(--vm-surface-raised)" }}
                    role="menu"
                >
                    {PROCESSOR_KINDS.map((kind) => (
                        <button
                            key={kind}
                            role="menuitem"
                            className="block w-full rounded-[var(--vm-radius-small)] px-2.5 py-1.5 text-left text-ink hover:bg-[var(--vm-line)] no-drag"
                            style={{ fontSize: "var(--vm-fs-desc)" }}
                            onClick={() => {
                                onAdd(kind);
                                setOpen(false);
                            }}
                        >
                            {kind}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/* ---------------------------------------------------------------- helpers */

function cloneModule(m: ChainModule): ChainModule {
    return {
        ...m,
        id: `${m.id}-${Math.random().toString(36).slice(2, 7)}`,
        params: m.params.map((p) => ({ ...p })),
    };
}

function replaceParam(module: ChainModule, paramId: string, value: number): ChainModule {
    return {
        ...module,
        params: module.params.map((p) => (p.id === paramId ? { ...p, value } : p)),
    };
}

function makeModule(kind: ProcessorKind): ChainModule {
    const id = `${kind}-${Math.random().toString(36).slice(2, 7)}`;
    return {
        kind,
        id,
        label: kind.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()),
        enabled: true,
        params: defaultParam(kind),
    };
}

/** Sensible generic defaults per processor kind. */
function defaultParam(kind: ProcessorKind): import("@/core/effects/types").ModuleParam[] {
    const p = (id: string, label: string, min: number, max: number, step: number, value: number, unit?: string) => ({
        id, label, min, max, step, value, unit,
    });
    switch (kind) {
        case "peakingEq":
            return [p("frequency", "Frequency", 20, 20000, 1, 1000, "Hz"), p("gain", "Gain", -18, 18, 0.1, 0, "dB"), p("q", "Q", 0.1, 12, 0.05, 1)];
        case "lowShelf":
        case "highShelf":
            return [p("frequency", "Frequency", 20, 20000, 1, kind === "lowShelf" ? 120 : 8000, "Hz"), p("gain", "Gain", -18, 18, 0.1, 0, "dB")];
        case "highpass":
        case "lowpass":
            return [p("frequency", "Frequency", 20, 20000, 1, kind === "highpass" ? 80 : 12000, "Hz"), p("q", "Q", 0.1, 8, 0.05, 0.707)];
        case "bandpass":
            return [p("frequency", "Frequency", 100, 8000, 1, 1800, "Hz"), p("q", "Q", 0.5, 8, 0.05, 1.5)];
        case "compressor":
            return [p("threshold", "Threshold", -60, 0, 0.5, -20, "dB"), p("ratio", "Ratio", 1, 20, 0.1, 4, "x"), p("attack", "Attack", 0.1, 200, 0.1, 10, "ms"), p("release", "Release", 10, 1000, 1, 150, "ms")];
        case "limiter":
            return [p("ceiling", "Ceiling", -12, 0, 0.1, -1, "dB"), p("release", "Release", 5, 200, 1, 40, "ms")];
        case "delay":
            return [p("time", "Time", 10, 1200, 1, 300, "ms"), p("feedback", "Feedback", 0, 0.9, 0.01, 0.4), p("mix", "Mix", 0, 1, 0.01, 0.4)];
        case "reverb":
            return [p("size", "Size", 0, 1, 0.01, 0.5), p("decay", "Decay", 0.1, 10, 0.05, 2, "s"), p("mix", "Mix", 0, 1, 0.01, 0.35)];
        case "pitchShift":
            return [p("semitones", "Shift", -24, 24, 0.1, 0, "st")];
        case "formantShift":
            return [p("ratio", "Ratio", 0.5, 1.6, 0.01, 1, "x")];
        case "bitcrush":
            return [p("bits", "Bits", 2, 16, 1, 8), p("rate", "Rate", 0.05, 1, 0.01, 0.5, "x")];
        case "distortion":
        case "saturation":
            return [p("drive", "Drive", 0, 1, 0.01, 0.4), p("tone", "Tone", 0, 1, 0.01, 0.5)];
        case "chorus":
        case "flanger":
        case "phaser":
            return [p("rate", "Rate", 0.05, 8, 0.01, 0.6, "Hz"), p("depth", "Depth", 0, 1, 0.01, 0.5), p("mix", "Mix", 0, 1, 0.01, 0.35)];
        case "deEsser":
            return [p("frequency", "Frequency", 4000, 10000, 100, 6500, "Hz"), p("amount", "Amount", 0, 1, 0.01, 0.5)];
        case "agc":
            return [p("target", "Target", -30, -6, 0.1, -16, "dB"), p("speed", "Speed", 0, 1, 0.01, 0.4)];
        case "noiseGate":
            return [p("threshold", "Threshold", -80, -20, 1, -55, "dB"), p("attack", "Attack", 0.1, 20, 0.1, 3, "ms"), p("release", "Release", 20, 500, 1, 180, "ms")];
        case "denoise":
            return [p("amount", "Amount", 0, 1, 0.01, 0.5)];
        case "ringMod":
            return [p("frequency", "Carrier", 20, 2000, 1, 200, "Hz"), p("mix", "Mix", 0, 1, 0.01, 0.5)];
        case "autowah":
            return [p("rate", "Rate", 0.05, 5, 0.01, 0.6, "Hz"), p("depth", "Depth", 0, 1, 0.01, 0.6), p("resonance", "Resonance", 0, 0.95, 0.01, 0.5)];
        case "spatial":
            return [p("width", "Width", 0, 2, 0.01, 1.2, "x")];
        case "telephone":
            return [p("lowCut", "Low Cut", 200, 600, 10, 300, "Hz"), p("highCut", "High Cut", 2400, 4000, 10, 3400, "Hz")];
        case "megaphone":
            return [p("frequency", "Frequency", 600, 2600, 10, 1600, "Hz"), p("drive", "Drive", 0, 1, 0.01, 0.5)];
        case "vocoder":
            return [
                p("carrier", "Carrier", 55, 320, 1, 110, "Hz"),
                p("noise", "Whisper", 0, 1, 0.01, 0.18),
                p("track", "Track", 0, 1, 0.01, 0.4),
                p("quantize", "Quantise", 0, 1, 0.01, 0),
                p("formant", "Formant", 0.6, 1.5, 0.01, 1, "x"),
                p("chord", "Chord", 0, 1, 0.01, 0.35),
                p("mix", "Mix", 0, 1, 0.01, 0.9),
            ];
        case "subSynth":
            return [
                p("sub", "Sub", 0, 1, 0.01, 0.45),
                p("growl", "Growl", 0, 1, 0.01, 0.5),
                p("bite", "Bite", 0, 1, 0.01, 0.45),
                p("mix", "Mix", 0, 1, 0.01, 0.8),
            ];
        case "radio":
            return [
                p("lowCut", "Low Cut", 200, 800, 10, 420, "Hz"),
                p("highCut", "High Cut", 1800, 4500, 10, 2900, "Hz"),
                p("drive", "Drive", 0, 1, 0.01, 0.55),
                p("static", "Static", 0, 1, 0.01, 0.15),
                p("squelch", "Squelch", 0, 1, 0.01, 0.65),
            ];
        default:
            return [p("amount", "Amount", 0, 1, 0.01, 0.5)];
    }
}

function clampDb(db: number): number {
    return Math.max(-30, Math.min(30, db));
}
