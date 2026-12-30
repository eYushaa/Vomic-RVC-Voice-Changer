import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { soundName, t } from "@/i18n";
import type { ChainModule, CustomPreset, EffectIconName, ProcessorKind } from "@/core/effects/types";
import { EFFECT_ECHO } from "@/core/effects/catalog";
import { chainResponse } from "@/core/effects/dspGraph";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { effectIcons, ICON_CHOICES, IconPlus, IconTrash, IconExport, IconDownload } from "@/components/icons";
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
            name: t("lab.preset.new"),
            description: t("lab.preset.about"),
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
                        {t("nav.voicelab")}
                    </h1>
                    <Tooltip label={t("lab.preset.add")}>
                        <button className="vomic-iconbtn no-drag" aria-label={t("lab.preset.add")} onClick={createPreset}>
                            <IconPlus width={16} height={16} />
                        </button>
                    </Tooltip>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto pe-1">
                    <motion.ul variants={staggerParent(0.03)} initial="hidden" animate="show" className="flex flex-col gap-1.5">
                        {presets.map((p) => {
                            const Icon = effectIcons[p.icon] ?? effectIcons.sliders;
                            const on = p.id === selectedId;
                            return (
                                <motion.li key={p.id} variants={fadeRise}>
                                    <button
                                        className="flex w-full items-center gap-2.5 rounded-[var(--vm-radius-control)] px-3 py-2 text-start no-drag transition-colors"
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
                            title={t("lab.none")}
                            description={t("lab.none.hint")}
                            action={
                                <button
                                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                                    style={{ background: "var(--vm-accent)" }}
                                    onClick={createPreset}
                                >
                                    {t("lab.preset.add")}
                                </button>
                            }
                        />
                    )}
                </div>
            </aside>

            {/* editor */}
            <section className="flex min-h-0 flex-col gap-4 overflow-y-auto pe-1">
                {!selected ? (
                    <EmptyState title={t("lab.select")} description={t("lab.select.hint")} />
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
                                <span className="vomic-label">{t("lab.modules")}</span>
                                <AddModuleMenu onAdd={(kind) => updateChain([...selected.chain, makeModule(kind)])} />
                            </div>
                            {selected.chain.length === 0 && (
                                <span className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                                    {t("lab.modules.none")}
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
                                message: useB ? t("lab.playing.processed") : t("lab.playing.original"),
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
            () => pushToast({ kind: "success", message: t("lab.copied") }),
            () => pushToast({ kind: "error", message: t("lab.copy.failed") }),
        );
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
                <input
                    value={preset.name}
                    aria-label={t("lab.name")}
                    onChange={(e) => onRename(e.target.value)}
                    className="vomic-heading bg-transparent text-ink no-drag"
                    style={{ fontSize: "var(--vm-fs-heading)" }}
                />
                <div className="ms-auto flex items-center gap-1">
                    <Tooltip label={t("lab.export")}>
                        <button className="vomic-iconbtn no-drag" aria-label={t("lab.export")} onClick={exportPreset}>
                            <IconExport width={15} height={15} />
                        </button>
                    </Tooltip>
                    <Tooltip label={t("lab.duplicate")}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label={t("lab.duplicate")}
                            onClick={() => pushToast({ kind: "info", message: t("lab.duplicate.hint") })}
                        >
                            <IconDownload width={15} height={15} />
                        </button>
                    </Tooltip>
                    <Tooltip label={t("lab.delete")}>
                        <button className="vomic-iconbtn no-drag" aria-label={t("lab.delete")} onClick={onDelete}>
                            <IconTrash width={15} height={15} />
                        </button>
                    </Tooltip>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
                <Field label={t("lab.accent")}>
                    <input
                        type="color"
                        value={preset.accent}
                        aria-label={t("lab.accent.label")}
                        onChange={(e) => onPatch({ accent: e.target.value })}
                        className="h-8 w-full rounded-[var(--vm-radius-small)] border border-[var(--vm-line)] no-drag"
                    />
                </Field>
                <Field label={t("common.icon")}>
                    <select
                        value={preset.icon}
                        aria-label={t("lab.icon.label")}
                        onChange={(e) => onPatch({ icon: e.target.value as EffectIconName })}
                        className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] bg-transparent px-2 py-1.5 text-ink no-drag"
                        style={{ background: "var(--vm-surface)" }}
                    >
                        {ICON_CHOICES.map((k) => (
                            <option key={k} value={k}>
                                {k}
                            </option>
                        ))}
                    </select>
                </Field>
                <Slider
                    label={t("lab.width")}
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
            <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={t("lab.eq")}>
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
                <span className="text-ink" style={{ fontWeight: 600 }}>{soundName(module.label)}</span>
                <span className="vomic-tech" style={{ opacity: 0.6 }}>{module.kind}</span>
                <div className="ms-auto flex items-center gap-1">
                    <Toggle checked={module.enabled} onChange={(v) => onChange({ ...module, enabled: v })} aria-label={t("lab.enable", { name: soundName(module.label) })} />
                    <button className="vomic-iconbtn no-drag" aria-label={t("lab.up")} onClick={() => onMove(-1)}>↑</button>
                    <button className="vomic-iconbtn no-drag" aria-label={t("lab.down")} onClick={() => onMove(1)}>↓</button>
                    <button className="vomic-iconbtn no-drag" aria-label={t("lab.remove")} onClick={onRemove}>
                        <IconTrash width={14} height={14} />
                    </button>
                </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
                {module.params.map((p) =>
                    p.options ? (
                        <Segmented
                            key={p.id}
                            label={soundName(p.label)}
                            size="sm"
                            value={p.value}
                            options={p.options}
                            onChange={(v) => onChange(replaceParam(module, p.id, v))}
                        />
                    ) : (
                        <Slider
                            key={p.id}
                            label={soundName(p.label)}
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
            <span className="vomic-label">{t("lab.compare")}</span>
            <Segmented
                value={mode}
                onChange={(v) => {
                    setMode(v);
                    onToggle(v === "b");
                }}
                options={[
                    { value: "a", label: t("lab.compare.original") },
                    { value: "b", label: t("lab.compare.processed") },
                ]}
                aria-label={t("lab.compare.label")}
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
                <IconPlus width={13} height={13} /> {t("lab.module.add")}
            </button>
            {open && (
                <div
                    className="absolute end-0 top-full z-[var(--vm-z-overlay)] mt-1 max-h-72 w-52 overflow-y-auto rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-1"
                    style={{ background: "var(--vm-surface-raised)" }}
                    role="menu"
                >
                    {PROCESSOR_KINDS.map((kind) => (
                        <button
                            key={kind}
                            role="menuitem"
                            className="block w-full rounded-[var(--vm-radius-small)] px-2.5 py-1.5 text-start text-ink hover:bg-[var(--vm-line)] no-drag"
                            style={{ fontSize: "var(--vm-fs-desc)" }}
                            onClick={() => {
                                onAdd(kind);
                                setOpen(false);
                            }}
                        >
                            {soundName(kind)}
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
        label: kind,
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
            return [p("frequency", "frequency", 20, 20000, 1, 1000, "Hz"), p("gain", "gain", -18, 18, 0.1, 0, "dB"), p("q", "q", 0.1, 12, 0.05, 1)];
        case "lowShelf":
        case "highShelf":
            return [p("frequency", "frequency", 20, 20000, 1, kind === "lowShelf" ? 120 : 8000, "Hz"), p("gain", "gain", -18, 18, 0.1, 0, "dB")];
        case "highpass":
        case "lowpass":
            return [p("frequency", "frequency", 20, 20000, 1, kind === "highpass" ? 80 : 12000, "Hz"), p("q", "q", 0.1, 8, 0.05, 0.707)];
        case "bandpass":
            return [p("frequency", "frequency", 100, 8000, 1, 1800, "Hz"), p("q", "q", 0.5, 8, 0.05, 1.5)];
        case "compressor":
            return [p("threshold", "threshold", -60, 0, 0.5, -20, "dB"), p("ratio", "ratio", 1, 20, 0.1, 4, "x"), p("attack", "attack", 0.1, 200, 0.1, 10, "ms"), p("release", "release", 10, 1000, 1, 150, "ms")];
        case "limiter":
            return [p("ceiling", "ceiling", -12, 0, 0.1, -1, "dB"), p("release", "release", 5, 200, 1, 40, "ms")];
        case "delay":
            return [p("time", "time", 10, 1200, 1, 300, "ms"), p("feedback", "feedback", 0, 0.9, 0.01, 0.4), p("mix", "mix", 0, 1, 0.01, 0.4)];
        case "reverb":
            return [p("size", "size", 0, 1, 0.01, 0.5), p("decay", "decay", 0.1, 10, 0.05, 2, "s"), p("mix", "mix", 0, 1, 0.01, 0.35)];
        case "pitchShift":
            return [p("semitones", "shift", -24, 24, 0.1, 0, "st")];
        case "formantShift":
            return [p("ratio", "ratio", 0.5, 1.6, 0.01, 1, "x")];
        case "bitcrush":
            return [p("bits", "bits", 2, 16, 1, 8), p("rate", "rate", 0.05, 1, 0.01, 0.5, "x")];
        case "distortion":
        case "saturation":
            return [p("drive", "drive", 0, 1, 0.01, 0.4), p("tone", "tone", 0, 1, 0.01, 0.5)];
        case "chorus":
        case "flanger":
        case "phaser":
            return [p("rate", "rate", 0.05, 8, 0.01, 0.6, "Hz"), p("depth", "depth", 0, 1, 0.01, 0.5), p("mix", "mix", 0, 1, 0.01, 0.35)];
        case "deEsser":
            return [p("frequency", "frequency", 4000, 10000, 100, 6500, "Hz"), p("amount", "amount", 0, 1, 0.01, 0.5)];
        case "agc":
            return [p("target", "target", -30, -6, 0.1, -16, "dB"), p("speed", "speed", 0, 1, 0.01, 0.4)];
        case "noiseGate":
            return [p("threshold", "threshold", -80, -20, 1, -55, "dB"), p("attack", "attack", 0.1, 20, 0.1, 3, "ms"), p("release", "release", 20, 500, 1, 180, "ms")];
        case "denoise":
            return [p("amount", "amount", 0, 1, 0.01, 0.5)];
        case "ringMod":
            return [p("frequency", "carrier", 20, 2000, 1, 200, "Hz"), p("mix", "mix", 0, 1, 0.01, 0.5)];
        case "autowah":
            return [p("rate", "rate", 0.05, 5, 0.01, 0.6, "Hz"), p("depth", "depth", 0, 1, 0.01, 0.6), p("resonance", "resonance", 0, 0.95, 0.01, 0.5)];
        case "spatial":
            return [p("width", "width", 0, 2, 0.01, 1.2, "x")];
        case "telephone":
            return [p("lowCut", "lowCut", 200, 600, 10, 300, "Hz"), p("highCut", "highCut", 2400, 4000, 10, 3400, "Hz")];
        case "megaphone":
            return [p("frequency", "frequency", 600, 2600, 10, 1600, "Hz"), p("drive", "drive", 0, 1, 0.01, 0.5)];
        case "vocoder":
            return [
                p("carrier", "carrier", 55, 320, 1, 110, "Hz"),
                p("noise", "whisper", 0, 1, 0.01, 0.18),
                p("track", "track", 0, 1, 0.01, 0.4),
                p("quantize", "quantise", 0, 1, 0.01, 0),
                p("formant", "formant", 0.6, 1.5, 0.01, 1, "x"),
                p("chord", "chord", 0, 1, 0.01, 0.35),
                p("mix", "mix", 0, 1, 0.01, 0.9),
            ];
        case "subSynth":
            return [
                p("sub", "sub", 0, 1, 0.01, 0.45),
                p("growl", "growl", 0, 1, 0.01, 0.5),
                p("bite", "bite", 0, 1, 0.01, 0.45),
                p("mix", "mix", 0, 1, 0.01, 0.8),
            ];
        case "radio":
            return [
                p("lowCut", "lowCut", 200, 800, 10, 420, "Hz"),
                p("highCut", "highCut", 1800, 4500, 10, 2900, "Hz"),
                p("drive", "drive", 0, 1, 0.01, 0.55),
                p("static", "static", 0, 1, 0.01, 0.15),
                p("squelch", "squelch", 0, 1, 0.01, 0.65),
            ];
        default:
            return [p("amount", "amount", 0, 1, 0.01, 0.5)];
    }
}

function clampDb(db: number): number {
    return Math.max(-30, Math.min(30, db));
}
