import { useEffect, useState } from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { fromEngine, t } from "@/i18n";
import { EffIcon, IconAiVoice, IconChevron, IconClose } from "@/components/icons";
import { Segmented, Slider, Toggle } from "@/components/ui";
import { isTauri } from "@/core/audio/tauri-bridge";
import type { RvcModel } from "@/core/effects/types";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { needsSetup, useSetupStore } from "@/state/useSetupStore";
import { NOISE_CHOICES, chooseNoise, noiseChoice, useNoiseFilter } from "@/components/effects/noiseFilter";
import { AiSetup } from "./AiSetup";
import { DeleteVoiceDialog } from "./DeleteVoiceDialog";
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
    { key: "protect", get label() { return t("ai.protect"); }, min: 0, max: 0.5, step: 0.01, digits: 2 },
    { key: "rmsMixRate", get label() { return t("ai.rms"); }, min: 0, max: 1, step: 0.05, digits: 2 },
    { key: "filterRadius", get label() { return t("ai.smoothing"); }, min: 0, max: 7, step: 1, digits: 0 },
    { key: "crossfadeMs", get label() { return t("ai.lookahead"); }, min: 0, max: 120, step: 1, digits: 0, unit: "ms" },
] as const;
const pill = "rounded-[var(--vm-radius-pill)] border px-3 py-1.5 no-drag transition-colors disabled:opacity-50";
const small = { fontSize: "var(--vm-fs-micro)" };

/**
 * AI voice (RVC) at the top of the Effects page. It is not one of the effects:
 * it replaces the speaker first, and the effect chosen below shapes the result.
 * Its voices and settings unfold when the card is clicked, and only then; they
 * fold again when the effects below are scrolled (see EffectsView). As a `panel`
 * of the "Sidebar" layout it is always unfolded and has no frame of its own.
 */
export function AiVoiceCard({ panel = false }: { panel?: boolean }) {
    const enabled = useSettingsStore((s) => s.settings.ai.rvcEnabled);
    const rvc = useSettingsStore((s) => s.settings.ai.rvc);
    const setView = useAppStore((s) => s.setView);
    const latencyMs = useAppStore((s) => s.latencyMs);
    const convertMs = useAppStore((s) => s.convertMs);
    const noise = noiseChoice(useNoiseFilter());
    const { models, loaded, status, busyId, progress, load, remove, saveVoice } = useRvc();
    const open = useAppStore((s) => s.aiVoiceOpen) || panel;
    const setOpen = useAppStore((s) => s.setAiVoiceOpen);

    // The voice being changed, null to add one, undefined while the dialog is closed.
    const [editing, setEditing] = useState<RvcModel | null>();
    const [deleting, setDeleting] = useState<RvcModel>();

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
        ? t("ai.desktop")
        : settingUp !== null
          ? t("ai.settingUp", { percent: settingUp })
          : setup
            ? t("ai.needsSetup")
            : unavailable
              ? t("ai.python.notReady")
              : loading
                ? t("ai.loading")
                : !enabled
                  ? t("ai.off")
                  : loaded
                    ? [
                          loaded.name,
                          convertMs !== null && t("ai.converted", { ms: convertMs }),
                          latencyMs > 0 && t("ai.behind", { ms: latencyMs.toFixed(0) }),
                      ]
                          .filter(Boolean)
                          .join(" · ")
                    : t("ai.click");

    const title = (
        <span className="min-w-0 flex-1">
            <span className="block text-ink" style={{ fontSize: "var(--vm-fs-effect)", fontWeight: 600 }}>
                {t("ai.title")} <span className="text-ink-3" style={{ fontWeight: 500 }}>RVC</span>
            </span>
            <span className="block truncate text-ink-2" style={small}>
                {state}
            </span>
        </span>
    );

    return (
        <section
            aria-label={t("ai.title")}
            data-testid="ai-voice-card"
            data-tour={panel ? undefined : "ai-voice"}
            className={panel ? "flex min-h-0 flex-col" : "shrink-0 rounded-[var(--vm-radius-control)] border px-4 py-3"}
            style={panel ? undefined : {
                background: "var(--vm-strip)",
                borderColor: enabled ? "var(--vm-accent)" : "var(--vm-line)",
                transition: "border-color 200ms",
            }}
        >
            <div className="flex shrink-0 items-center gap-3">
                {panel ? (
                    title
                ) : (
                    <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 text-start no-drag"
                        aria-expanded={open}
                        aria-controls="ai-voice-area"
                        onClick={() => setOpen(!open)}
                    >
                        <IconAiVoice width={21} height={21} className="shrink-0" />
                        {title}
                        <IconChevron
                            width={14}
                            height={14}
                            style={{ transform: open ? undefined : "rotate(-90deg)", transition: "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                        />
                    </button>
                )}
                <Toggle checked={enabled} onChange={toggle} aria-label={t("ai.title")} />
            </div>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        id="ai-voice-area"
                        variants={unfold}
                        initial="closed"
                        animate="open"
                        exit="closed"
                        className={panel ? "flex min-h-0 flex-col" : undefined}
                        style={{ overflow: "hidden" }}
                    >
                        {setup ? (
                            <motion.div variants={row} className="pt-3.5">
                                <AiSetup />
                            </motion.div>
                        ) : (
                            <div
                                className={`flex flex-col overflow-y-auto pe-1 pt-3.5 ${panel ? "min-h-0 gap-5" : "max-h-[min(46vh,calc(100vh-470px))] gap-3.5"}`}
                            >
                                {unavailable && (
                                    <motion.p variants={row} className="text-ink-2" style={small}>
                                        {status.reason && fromEngine(status.reason)}{" "}
                                        <button type="button" className="underline no-drag" onClick={() => setView("settings")}>
                                            {t("ai.settings.open")}
                                        </button>
                                    </motion.p>
                                )}

                                <motion.div variants={row} className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("ai.voice")}>
                                    {models.map((m) => {
                                        const selected = m.id === (busyId ?? loaded?.id);
                                        return (
                                            <span key={m.id} className="relative inline-flex max-w-[260px]">
                                                <button
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={selected}
                                                    disabled={busyId !== null || loading}
                                                    onClick={() => {
                                                        if (!m.loaded) void load(m);
                                                        if (!enabled) setRvcEnabled(true);
                                                    }}
                                                    className={`${pill} inline-flex min-w-0 items-center gap-1.5 !pr-8`}
                                                    style={{
                                                        fontSize: "var(--vm-fs-desc)",
                                                        borderColor: selected ? "var(--vm-accent)" : "var(--vm-line-strong)",
                                                        background: selected ? "var(--vm-accent)" : "transparent",
                                                        color: selected ? "var(--vm-accent-ink)" : "var(--vm-ink)",
                                                    }}
                                                >
                                                    <EffIcon name={m.icon} width={16} height={16} className="shrink-0" />
                                                    <span className="truncate">{m.name}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={t("ai.voice.delete", { name: m.name })}
                                                    title={t("common.delete")}
                                                    disabled={busyId !== null || loading}
                                                    onClick={() => setDeleting(m)}
                                                    className="absolute inset-y-0 end-0 flex w-8 items-center justify-center opacity-70 no-drag transition-opacity hover:opacity-100 focus-visible:opacity-100 disabled:opacity-20"
                                                    style={{ color: selected ? "var(--vm-accent-ink)" : "var(--vm-ink)" }}
                                                >
                                                    <IconClose width={11} height={11} />
                                                </button>
                                            </span>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        disabled={!isTauri()}
                                        onClick={() => setEditing(null)}
                                        className={`${pill} border-dashed text-ink-2 hover:text-ink`}
                                        style={{ fontSize: "var(--vm-fs-desc)", borderColor: "var(--vm-line-strong)" }}
                                    >
                                        {t("ai.voice.add")}
                                    </button>
                                    {loaded && (
                                        <button
                                            type="button"
                                            disabled={busyId !== null || loading}
                                            onClick={() => setEditing(loaded)}
                                            className="px-2 py-1.5 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                                            style={{ fontSize: "var(--vm-fs-desc)" }}
                                        >
                                            {t("common.edit")}
                                        </button>
                                    )}
                                </motion.div>

                                {progress && <LoadProgress progress={progress} />}

                                <motion.div variants={row} className="grid grid-cols-2 gap-x-6 gap-y-3">
                                    <Slider
                                        label={t("ai.pitch")}
                                        value={pitch}
                                        min={-24}
                                        max={24}
                                        step={1}
                                        digits={0}
                                        unit="st"
                                        onChange={setPitch}
                                        onCommit={(transpose) => updateRvcSettings({ transpose })}
                                        aria-label={t("ai.pitch.label")}
                                    />
                                    <Slider
                                        label={noIndex ? t("ai.likeness.noIndex") : t("ai.likeness")}
                                        disabled={noIndex}
                                        value={rvc.indexRate}
                                        min={0}
                                        max={1}
                                        step={0.05}
                                        unit="%"
                                        digits={0}
                                        onChange={(indexRate) => updateRvcSettings({ indexRate })}
                                        aria-label={t("ai.likeness.label")}
                                    />
                                </motion.div>

                                <motion.div variants={row} className="grid grid-cols-2 gap-x-6">
                                    <Segmented
                                        label={t("noise.title")}
                                        size="sm"
                                        value={noise}
                                        onChange={chooseNoise}
                                        options={[...NOISE_CHOICES]}
                                    />
                                    <Segmented
                                        label={t("ai.chunk")}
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
                                        label={t("ai.precision")}
                                        size="sm"
                                        value={rvc.precision}
                                        onChange={(precision) => updateRvcSettings({ precision })}
                                        options={[
                                            { value: "fp16", label: "FP16", title: t("ai.precision.fp16") },
                                            { value: "fp32", label: "FP32", title: t("ai.precision.fp32") },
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
                                    {t(panel ? "ai.effect.panel" : "ai.effect.card")}{" "}
                                    <button
                                        type="button"
                                        className="underline hover:text-ink no-drag"
                                        onClick={() => setView("settings")}
                                    >
                                        {t("ai.moreSettings")}
                                    </button>
                                </motion.p>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
            {deleting && (
                <DeleteVoiceDialog voice={deleting} onClose={() => setDeleting(undefined)} onDelete={remove} />
            )}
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
