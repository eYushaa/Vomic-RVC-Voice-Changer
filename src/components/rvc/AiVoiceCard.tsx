import { useEffect, useState } from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { EffIcon, IconChevron } from "@/components/icons";
import { Segmented, Slider, Toggle } from "@/components/ui";
import { isTauri } from "@/core/audio/tauri-bridge";
import type { RvcModel } from "@/core/effects/types";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { needsSetup, useSetupStore } from "@/state/useSetupStore";
import { NOISE_CHOICES, chooseNoise, noiseChoice, useNoiseFilter } from "@/components/effects/noiseFilter";
import { AiSetup } from "./AiSetup";
import { F0Choice } from "./F0Choice";
import { LoadProgress } from "./LoadProgress";
import { VoiceDialog } from "./VoiceDialog";
import { chunkSettings, preferredModel, setRvcEnabled, updateRvcSettings, useRvc } from "./useRvc";

/** Unfolding: quick start, soft landing, no overshoot that would shake the list. */
const EASE = [0.22, 1, 0.36, 1] as const;
const unfold: Variants = {
    closed: { height: 0, transition: { duration: 0.28, ease: EASE } },
    open: { height: "auto", transition: { duration: 0.42, ease: EASE, staggerChildren: 0.045, delayChildren: 0.05 } },
};
const row: Variants = {
    closed: { opacity: 0, y: -8, transition: { duration: 0.14 } },
    open: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } },
};

const CHUNKS = [10, 20, 40, 80, 160];
/** Protect only limits what the .index file changes; at 0.5 it does nothing. */
const FINE = [
    { key: "protect", label: "Protect consonants", min: 0, max: 0.5, step: 0.01, digits: 2 },
    { key: "rmsMixRate", label: "Loudness (RMS mix)", min: 0, max: 1, step: 0.05, digits: 2 },
    { key: "filterRadius", label: "Pitch smoothing", min: 0, max: 7, step: 1, digits: 0 },
    { key: "crossfadeMs", label: "Look-ahead", min: 0, max: 120, step: 1, digits: 0, unit: "ms" },
] as const;
const pill = "rounded-[var(--vm-radius-pill)] border px-3 py-1.5 no-drag transition-colors disabled:opacity-50";
const small = { fontSize: "var(--vm-fs-micro)" };

/**
 * AI voice (RVC) at the top of the Effects page. It is not one of the effects:
 * it replaces the speaker first, and the effect chosen below shapes the result.
 * Its voices and settings unfold when the card is clicked, and only then; they
 * fold again when the effects below are scrolled (see EffectsView).
 */
export function AiVoiceCard() {
    const enabled = useSettingsStore((s) => s.settings.ai.rvcEnabled);
    const rvc = useSettingsStore((s) => s.settings.ai.rvc);
    const setView = useAppStore((s) => s.setView);
    const latencyMs = useAppStore((s) => s.latencyMs);
    const convertMs = useAppStore((s) => s.convertMs);
    const noise = noiseChoice(useNoiseFilter());
    const { models, loaded, status, busyId, progress, load, saveVoice } = useRvc();
    const open = useAppStore((s) => s.aiVoiceOpen);
    const setOpen = useAppStore((s) => s.setAiVoiceOpen);

    // The voice being changed, null to add one, undefined while the dialog is closed.
    const [editing, setEditing] = useState<RvcModel | null>();

    const setup = useSetupStore(needsSetup);
    const settingUp = useSetupStore((s) => (s.running ? Math.round((s.progress?.progress ?? 0) * 100) : null));

    // Follow the thumb while dragging; other places may change the value too.
    const [pitch, setPitch] = useState(rvc.transpose);
    useEffect(() => setPitch(rvc.transpose), [rvc.transpose]);

    const loading = progress !== null && progress.phase !== "error";
    // Without its .index file a voice has nothing to compare with.
    const noIndex = loaded !== undefined && !loaded.indexPath;
    const unavailable = status !== null && !status.ready;

    const toggle = (on: boolean) => {
        if (on && setup) {
            setOpen(true);
            return;
        }
        setRvcEnabled(on);
        const model = preferredModel(models);
        if (on && !loaded && model && !loading) void load(model);
    };

    const state = !isTauri()
        ? "Needs the desktop app"
        : settingUp !== null
          ? `Setting up · ${settingUp} %`
          : setup
            ? "Needs a one-time set-up"
            : unavailable
              ? "Python not ready"
              : loading
                ? "Loading voice…"
                : !enabled
                  ? "Off · turn your voice into another one"
                  : loaded
                    ? [
                          loaded.name,
                          convertMs !== null && `converted in ${convertMs} ms`,
                          latencyMs > 0 && `${latencyMs.toFixed(0)} ms behind you`,
                      ]
                          .filter(Boolean)
                          .join(" · ")
                    : "Click to choose a voice";

    return (
        <section
            aria-label="AI Voice"
            data-testid="ai-voice-card"
            data-tour="ai-voice"
            className="shrink-0 rounded-[var(--vm-radius-control)] border px-4 py-3"
            style={{
                background: "var(--vm-strip)",
                borderColor: enabled ? "var(--vm-accent)" : "var(--vm-line)",
                transition: "border-color 200ms",
            }}
        >
            <div className="flex items-center gap-3">
                <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 text-left no-drag"
                    aria-expanded={open}
                    aria-controls="ai-voice-area"
                    onClick={() => setOpen(!open)}
                >
                    <EffIcon name="circuit" width={20} height={20} className="shrink-0" />
                    <span className="min-w-0 flex-1">
                        <span className="block text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                            AI Voice <span className="text-ink-3" style={{ fontWeight: 500 }}>RVC</span>
                        </span>
                        <span className="block truncate text-ink-2" style={small}>
                            {state}
                        </span>
                    </span>
                    <IconChevron
                        width={14}
                        height={14}
                        style={{ transform: open ? undefined : "rotate(-90deg)", transition: "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                    />
                </button>
                <Toggle checked={enabled} onChange={toggle} aria-label="AI Voice" />
            </div>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        id="ai-voice-area"
                        variants={unfold}
                        initial="closed"
                        animate="open"
                        exit="closed"
                        style={{ overflow: "hidden" }}
                    >
                        {setup ? (
                            <motion.div variants={row} className="pt-3.5">
                                <AiSetup />
                            </motion.div>
                        ) : (
                            <div className="flex max-h-[min(46vh,calc(100vh-470px))] flex-col gap-3.5 overflow-y-auto pr-1 pt-3.5">
                                {unavailable && (
                                    <motion.p variants={row} className="text-ink-2" style={small}>
                                        {status.reason}{" "}
                                        <button type="button" className="underline no-drag" onClick={() => setView("settings")}>
                                            Open settings
                                        </button>
                                    </motion.p>
                                )}

                                <motion.div variants={row} className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Voice">
                                    {models.map((m) => {
                                        const selected = m.id === (busyId ?? loaded?.id);
                                        return (
                                            <button
                                                key={m.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                disabled={busyId !== null || loading}
                                                onClick={() => {
                                                    if (!m.loaded) void load(m);
                                                    if (!enabled) setRvcEnabled(true);
                                                }}
                                                className={`${pill} inline-flex max-w-[240px] items-center gap-1.5`}
                                                style={{
                                                    fontSize: "var(--vm-fs-desc)",
                                                    borderColor: selected ? "var(--vm-accent)" : "var(--vm-line-strong)",
                                                    background: selected ? "var(--vm-accent)" : "transparent",
                                                    color: selected ? "var(--vm-accent-ink)" : "var(--vm-ink)",
                                                }}
                                            >
                                                <EffIcon name={m.icon} width={14} height={14} className="shrink-0" />
                                                <span className="truncate">{m.name}</span>
                                            </button>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        disabled={!isTauri()}
                                        onClick={() => setEditing(null)}
                                        className={`${pill} border-dashed text-ink-2 hover:text-ink`}
                                        style={{ fontSize: "var(--vm-fs-desc)", borderColor: "var(--vm-line-strong)" }}
                                    >
                                        + Add voice
                                    </button>
                                    {loaded && (
                                        <button
                                            type="button"
                                            disabled={busyId !== null || loading}
                                            onClick={() => setEditing(loaded)}
                                            className="px-2 py-1.5 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                                            style={{ fontSize: "var(--vm-fs-desc)" }}
                                        >
                                            Edit
                                        </button>
                                    )}
                                </motion.div>

                                {progress && <LoadProgress progress={progress} />}

                                <motion.div variants={row} className="grid grid-cols-2 gap-x-6 gap-y-3">
                                    <Slider
                                        label="Pitch"
                                        value={pitch}
                                        min={-24}
                                        max={24}
                                        step={1}
                                        digits={0}
                                        unit="st"
                                        onChange={setPitch}
                                        onCommit={(transpose) => updateRvcSettings({ transpose })}
                                        aria-label="AI Voice pitch"
                                    />
                                    <Slider
                                        label={noIndex ? "Likeness (no index)" : "Likeness"}
                                        disabled={noIndex}
                                        value={rvc.indexRate}
                                        min={0}
                                        max={1}
                                        step={0.05}
                                        unit="%"
                                        digits={0}
                                        onChange={(indexRate) => updateRvcSettings({ indexRate })}
                                        aria-label="AI Voice index rate"
                                    />
                                </motion.div>

                                <motion.div variants={row} className="grid grid-cols-2 gap-x-6">
                                    <Segmented
                                        label="Noise filter"
                                        size="sm"
                                        value={noise}
                                        onChange={chooseNoise}
                                        options={[...NOISE_CHOICES]}
                                    />
                                    <Segmented
                                        label="Chunk (ms)"
                                        size="sm"
                                        value={rvc.chunkMs}
                                        onChange={(chunkMs) => updateRvcSettings(chunkSettings(chunkMs))}
                                        options={CHUNKS.map((value) => ({ value, label: String(value) }))}
                                    />
                                </motion.div>

                                {/* In the same two columns as the rows around it; below each other where the first one does not fit. */}
                                <motion.div
                                    variants={row}
                                    className="flex flex-wrap gap-x-6 gap-y-3 [&>*]:basis-[calc(50%-0.75rem)]"
                                >
                                    <F0Choice />
                                    <Segmented
                                        label="Precision"
                                        size="sm"
                                        value={rvc.precision}
                                        onChange={(precision) => updateRvcSettings({ precision })}
                                        options={[
                                            { value: "fp16", label: "FP16", title: "Fastest, sounds the same as FP32" },
                                            { value: "fp32", label: "FP32", title: "Slower, for chunks from 40 ms" },
                                        ]}
                                    />
                                </motion.div>

                                <motion.div variants={row} className="grid grid-cols-2 gap-x-6 gap-y-3">
                                    {FINE.map(({ key, ...slider }) => (
                                        <Slider
                                            key={key}
                                            {...slider}
                                            disabled={key === "protect" && noIndex}
                                            value={rvc[key]}
                                            onChange={(value) => updateRvcSettings({ [key]: value })}
                                        />
                                    ))}
                                </motion.div>

                                <motion.p variants={row} className="text-ink-3" style={small}>
                                    The effect selected below is applied to this voice.{" "}
                                    <button
                                        type="button"
                                        className="underline hover:text-ink no-drag"
                                        onClick={() => setView("settings")}
                                    >
                                        More settings
                                    </button>
                                </motion.p>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
            {editing !== undefined && (
                <VoiceDialog
                    voice={editing}
                    onClose={() => setEditing(undefined)}
                    onSave={(look, modelPath) => saveVoice(editing, look, modelPath)}
                />
            )}
        </section>
    );
}
