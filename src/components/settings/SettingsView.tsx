import { useEffect, useState, type ReactNode } from "react";
import { fromEngine, languages, t, type TextKey } from "@/i18n";
import { describeError } from "@/lib/errors";
import { DEFAULT_SHORTCUTS, useSettingsStore, type MotionKind, type ShortcutBinding } from "@/state/useSettingsStore";
import { useAppStore, type SettingsTab } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { MOTION_KINDS } from "@/design/moves";
import { depthsFor, fitting, FORMATS, ratesFor } from "@/core/audio/recordingFormat";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { syncEngineStatus, useAudioController } from "@/core/audio/useAudioController";
import type { AudioDevice, HardwareInfo } from "@/core/audio/types";
import type { PerfPreset, RvcSettings } from "@/core/effects/types";
import { getAudioEngine } from "@/core/audio/useAnalysis";
import { Field, Segmented, Slider, Toggle, Select, Modal } from "@/components/ui";
import { LevelMeter } from "@/components/shell/Meters";
import { F0Choice } from "@/components/rvc/F0Choice";
import { RvcPanel } from "@/components/rvc/RvcPanel";
import { chunkSettings, updateRvcSettings } from "@/components/rvc/useRvc";
import { extras } from "@/core/extras";
import { ServerTab } from "./ServerTab";
import { ShortcutRecorder } from "./ShortcutRecorder";
import { formatLatency } from "@/lib/format";
import { useTour } from "@/components/tour/useTour";
import { storage } from "@/state/persist";

type Tab = SettingsTab;

const TABS: { key: Tab; label: string }[] = [
    { key: "audio", get label() { return t("settings.audio"); } },
    { key: "appearance", get label() { return t("settings.appearance"); } },
    { key: "ai", get label() { return t("settings.ai"); } },
    { key: "recording", get label() { return t("settings.recording"); } },
    { key: "shortcuts", get label() { return t("settings.shortcuts"); } },
    { key: "server", get label() { return t("settings.server"); } },
    { key: "privacy", get label() { return t("settings.privacy"); } },
    ...(extras.settings ? [{ key: "extra" as const, get label() { return extras.settings!.label; } }] : []),
];

/** Full settings surface covering every field in the spec. */
export function SettingsView() {
    const tab = useAppStore((s) => s.settingsTab);
    const setTab = useAppStore((s) => s.setSettingsTab);
    return (
        <div className="flex h-full min-h-0 gap-[var(--vm-margin)] px-[var(--vm-margin)] pb-4 pt-2">
            <aside className="flex w-[180px] shrink-0 flex-col gap-1">
                <h1 className="vomic-heading mb-2" style={{ fontSize: "var(--vm-fs-heading)" }}>
                    {t("nav.settings")}
                </h1>
                {TABS.map((t) => {
                    const on = tab === t.key;
                    return (
                        <button
                            key={t.key}
                            onClick={() => setTab(t.key)}
                            aria-current={on ? "true" : undefined}
                            className="rounded-[var(--vm-radius-control)] px-3 py-2 text-start no-drag transition-colors"
                            style={{
                                background: on ? "var(--vm-strip-hover)" : "transparent",
                                color: on ? "var(--vm-ink)" : "var(--vm-ink-2)",
                                transitionDuration: "var(--vm-dur-quick)",
                            }}
                        >
                            {t.label}
                        </button>
                    );
                })}
            </aside>

            <section className="min-h-0 flex-1 overflow-y-auto pe-2">
                {tab === "audio" && <AudioTab />}
                {tab === "appearance" && <AppearanceTab />}
                {tab === "ai" && <AiTab />}
                {tab === "recording" && <RecordingTab />}
                {tab === "shortcuts" && <ShortcutsTab />}
                {tab === "server" && (
                    <Panel title={t("settings.server")} description={t("settings.server.about")}>
                        <ServerTab />
                    </Panel>
                )}
                {tab === "privacy" && <PrivacyTab />}
                {tab === "extra" && extras.settings && (
                    <Panel title={extras.settings.label}>
                        <extras.settings.View />
                    </Panel>
                )}
            </section>
        </div>
    );
}

/* ------------------------------------------------------------------ audio */

function AudioTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    const pushToast = useAppStore((s) => s.pushToast);
    const controller = useAudioController();
    const [devices, setDevices] = useState<{ inputs: AudioDevice[]; outputs: AudioDevice[] }>({
        inputs: [],
        outputs: [],
    });
    const latency = useAppStore((s) => s.latencyMs);

    const { refreshDevices } = controller;
    useEffect(() => {
        let alive = true;
        void refreshDevices()
            .then((list) => alive && list && setDevices({ inputs: list.inputs, outputs: list.outputs }))
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [refreshDevices]);

    const testDevice = async () => {
        try {
            await controller.restart();
            pushToast({ kind: "success", message: t("settings.test.active") });
        } catch (err) {
            pushToast({ kind: "error", message: describeError(err) || t("settings.test.failed") });
        }
    };

    const handleSampleRateChange = (sampleRate: number) => {
        patch({ audio: { sampleRate } });
        if (getAudioEngine().isRunning()) {
            void controller.restart();
        }
    };

    const handleBufferChange = (bufferFrames: number) => {
        patch({ audio: { bufferFrames } });
        if (getAudioEngine().isRunning()) {
            void controller.restart();
        }
    };

    const handleVirtualMicToggle = (enabled: boolean) => {
        patch({ audio: { virtualMicEnabled: enabled } });
        if (isTauri()) {
            void useSettingsStore
                .getState()
                .save()
                .then(() => syncEngineStatus())
                .then((vm) => {
                    if (enabled && vm && typeof vm === "object" && "unavailable" in vm) {
                        pushToast({ kind: "info", message: fromEngine(vm.unavailable.reason) });
                    }
                });
        } else {
            useAppStore.getState().setVirtualMic(enabled ? "error" : "off");
        }
    };

    return (
        <Panel title={t("settings.audio")} description={t("settings.audio.about")}>
            <Field label={t("settings.input")}>
                <Select
                    value={settings.audio.inputDeviceId ?? ""}
                    onChange={(v) => void controller.selectInputDevice(v || null)}
                    placeholder={t("common.default.microphone")}
                    options={devices.inputs.map((d) => ({ value: d.id, label: d.name }))}
                />
            </Field>
            <Field label={t("settings.output")}>
                <Select
                    value={settings.audio.outputDeviceId ?? ""}
                    onChange={(v) => void controller.selectOutputDevice(v || null)}
                    placeholder={t("common.default.output")}
                    options={devices.outputs.map((d) => ({ value: d.id, label: d.name }))}
                />
            </Field>
            <Field label={t("settings.test")} hint={t("settings.test.about")}>
                <button
                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                    style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => void testDevice()}
                >
                    {t("settings.test.button")}
                </button>
            </Field>
            <div className="flex items-center gap-3">
                <span className="vomic-label">{t("settings.live")}</span>
                <LevelMeter />
                <span className="vomic-tech" style={{ opacity: 0.6 }}>{formatLatency(latency)}</span>
            </div>
            <div className="grid grid-cols-2 gap-6">
                <Segmented
                    label={t("format.rate")}
                    soon
                    value={settings.audio.sampleRate}
                    onChange={handleSampleRateChange}
                    options={[
                        { value: 44100, label: "44.1k" },
                        { value: 48000, label: "48k" },
                        { value: 96000, label: "96k" },
                    ]}
                />
                <Segmented
                    label={t("settings.buffer")}
                    soon
                    size="sm"
                    value={settings.audio.bufferFrames}
                    onChange={handleBufferChange}
                    options={[
                        { value: 64, label: "64" },
                        { value: 128, label: "128" },
                        { value: 256, label: "256" },
                    ]}
                />
            </div>
            <Slider
                label={t("settings.gain.input")}
                value={settings.audio.inputGain}
                min={0}
                max={2}
                step={0.01}
                digits={2}
                unit="x"
                onChange={(v) => {
                    patch({ audio: { inputGain: v } });
                    useAppStore.getState().setInputGain(v);
                    if (isTauri()) void bridge.setGain(v, settings.audio.outputGain).catch(() => undefined);
                }}
                onCommit={(v) => isTauri() && void bridge.setGain(v, settings.audio.outputGain).catch(() => undefined)}
            />
            <Slider
                label={t("settings.gain.output")}
                value={settings.audio.outputGain}
                min={0}
                max={2}
                step={0.01}
                digits={2}
                unit="x"
                onChange={(v) => {
                    patch({ audio: { outputGain: v } });
                    useAppStore.getState().setOutputGain(v);
                    if (isTauri()) void bridge.setGain(settings.audio.inputGain, v).catch(() => undefined);
                }}
                onCommit={(v) => isTauri() && void bridge.setGain(settings.audio.inputGain, v).catch(() => undefined)}
            />
            <Toggle
                label={t("settings.monitoring")}
                description={t("settings.monitoring.about")}
                checked={settings.audio.monitoring}
                onChange={() => controller.toggleMonitoring()}
            />
            <Slider
                label={t("bar.monitoring.volume")}
                value={settings.audio.monitoringVolume}
                min={0}
                max={1}
                step={0.01}
                digits={0}
                unit="%"
                disabled={!settings.audio.monitoring}
                onChange={(v) => controller.setMonitoringVolume(v)}
            />
            <Toggle
                label={t("settings.virtual")}
                description={t("settings.virtual.about")}
                checked={settings.audio.virtualMicEnabled}
                onChange={handleVirtualMicToggle}
            />
        </Panel>
    );
}

/* ------------------------------------------------------------- appearance */

const MOTION_LABELS: Record<MotionKind, string> = {
    get pages() { return t("settings.motion.pages"); },
    get lists() { return t("settings.motion.lists"); },
    get controls() { return t("settings.motion.controls"); },
    get recording() { return t("settings.motion.recording"); },
};

function AppearanceTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    return (
        <Panel title={t("settings.appearance")} description={t("settings.appearance.about")}>
            <Field label={t("settings.language")}>
                <Select
                    aria-label={t("settings.language")}
                    value={settings.appearance.language}
                    onChange={(language) => patch({ appearance: { language } })}
                    options={[{ value: "system", label: t("common.system") }, ...languages]}
                />
            </Field>
            <Segmented
                label={t("settings.theme")}
                value={settings.appearance.theme}
                onChange={(v) => {
                    patch({ appearance: { theme: v } });
                    useAppStore.getState().setTheme(v);
                }}
                options={[
                    { value: "light", label: t("settings.theme.light") },
                    { value: "dark", label: t("settings.theme.dark") },
                    { value: "system", label: t("common.system") },
                ]}
            />
            <Segmented
                label={t("settings.layout")}
                value={settings.appearance.layout ?? "classic"}
                onChange={(layout) => patch({ appearance: { layout } })}
                options={[
                    { value: "classic", label: t("settings.layout.classic") },
                    { value: "side", label: t("settings.layout.sidebar") },
                ]}
            />
            <Toggle
                label={t("settings.motion")}
                checked={!settings.appearance.reducedMotion}
                onChange={(on) => {
                    patch({ appearance: { reducedMotion: !on } });
                    useAppStore.getState().setReducedMotion(!on);
                }}
            />
            {!settings.appearance.reducedMotion && (
                <div className="flex flex-col gap-3 border-s-2 border-[var(--vm-line-strong)] ps-4">
                    {MOTION_KINDS.map((kind) => (
                        <Toggle
                            key={kind}
                            label={MOTION_LABELS[kind]}
                            checked={settings.appearance.motion[kind]}
                            onChange={(on) => patch({ appearance: { motion: { [kind]: on } } })}
                        />
                    ))}
                </div>
            )}
            <Slider
                label={t("settings.scale")}
                value={settings.appearance.interfaceScale}
                min={0.8}
                max={1.4}
                step={0.05}
                digits={2}
                unit="x"
                onChange={(v) => {
                    patch({ appearance: { interfaceScale: v } });
                    useAppStore.getState().setInterfaceScale(v);
                }}
            />
            <Slider
                label={t("settings.sensitivity")}
                value={settings.appearance.visualizationSensitivity}
                min={0.4}
                max={2}
                step={0.05}
                digits={2}
                unit="x"
                onChange={(v) => {
                    patch({ appearance: { visualizationSensitivity: v } });
                    useAppStore.getState().setVisualizationSensitivity(v);
                }}
            />
            <Toggle
                label={t("settings.accent")}
                description={t("settings.accent.about")}
                checked={settings.appearance.accentFollowsEffect}
                onChange={(v) => patch({ appearance: { accentFollowsEffect: v } })}
            />
            <Field label={t("settings.tour")} hint={t("settings.tour.about")}>
                <button
                    className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                    style={{ fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => useTour.getState().start()}
                >
                    {t("settings.tour.start")}
                </button>
            </Field>
        </Panel>
    );
}

/* ---------------------------------------------------------------- ai perf */

const PRESET_NAME: Record<PerfPreset, TextKey> = {
    lowLatency: "settings.preset.low",
    balanced: "settings.preset.balanced",
    highQuality: "settings.preset.high",
};

const PRESET_RVC: Record<PerfPreset, Partial<RvcSettings>> = {
    lowLatency: { chunkMs: 40, crossfadeMs: 18, bufferMs: 80, filterRadius: 3, precision: "fp16" },
    balanced: { chunkMs: 80, crossfadeMs: 18, bufferMs: 160, filterRadius: 3, precision: "fp16" },
    highQuality: { chunkMs: 160, crossfadeMs: 80, bufferMs: 320, filterRadius: 5, precision: "fp32" },
};

/** An NVIDIA card keeps up with 10 ms chunks; nothing slower does. */
function presetRvc(preset: PerfPreset, hardware: HardwareInfo | null): Partial<RvcSettings> {
    const fast = preset === "lowLatency" && hardware?.accelerators.includes("cuda");
    return fast ? { ...PRESET_RVC[preset], ...chunkSettings(10) } : PRESET_RVC[preset];
}

function AiTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    const [hardware, setHardware] = useState<HardwareInfo | null>(null);

    useEffect(() => {
        if (!isTauri()) return;
        void bridge.rvcHardware().then(setHardware).catch(() => undefined);
    }, []);

    const rvc = settings.ai.rvc;

    return (
        <Panel title={t("settings.ai")} description={t("settings.ai.about")}>
            <RvcPanel />
            <Segmented
                label={t("settings.preset")}
                value={settings.ai.perfPreset}
                onChange={(v) => updateRvcSettings(presetRvc(v, hardware), v)}
                options={(["lowLatency", "balanced", "highQuality"] as const).map((value) => ({ value, label: t(PRESET_NAME[value]) }))}
            />
            <Segmented
                label={t("settings.device")}
                value={rvc.device}
                onChange={(v) => updateRvcSettings({ device: v })}
                options={[
                    { value: "auto", label: t("common.auto") },
                    { value: "cuda", label: "CUDA" },
                    { value: "cpu", label: "CPU" },
                    { value: "directml", label: "DirectML", soon: true },
                ]}
            />
            {hardware && (
                <div
                    className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-3"
                    style={{ background: "var(--vm-strip)", fontSize: "var(--vm-fs-desc)" }}
                >
                    <div className="vomic-label mb-1">{t("settings.hardware")}</div>
                    <div className="text-ink-2">
                        {hardware.cpu} · {t("settings.hardware.cores", { count: hardware.cores })} · {hardware.gpu ?? t("settings.hardware.noGpu")}
                    </div>
                    <div className="text-ink-2">
                        {t("settings.hardware.recommended")} <strong>{hardware.recommendedDevice.toUpperCase()}</strong> · {t(PRESET_NAME[hardware.recommendedPreset])}
                    </div>
                    <button
                        className="mt-2 rounded-[var(--vm-radius-pill)] px-3 py-1 text-[var(--vm-accent-ink)] no-drag"
                        style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-micro)" }}
                        onClick={() =>
                            updateRvcSettings(
                                {
                                    ...presetRvc(hardware.recommendedPreset, hardware),
                                    device: hardware.recommendedDevice,
                                },
                                hardware.recommendedPreset,
                            )
                        }
                    >
                        {t("settings.hardware.apply")}
                    </button>
                </div>
            )}
            <Segmented
                label={t("ai.precision")}
                size="sm"
                value={rvc.precision}
                onChange={(v) => updateRvcSettings({ precision: v })}
                options={[
                    { value: "fp32", label: "FP32" },
                    { value: "fp16", label: "FP16" },
                ]}
            />
            <F0Choice />
            <div className="grid grid-cols-2 gap-6">
                <Slider label={t("settings.rvc.pitch")} value={rvc.transpose} min={-24} max={24} step={1} digits={0} unit="st" onChange={(v) => updateRvcSettings({ transpose: v })} />
                <Slider label={t("settings.rvc.index")} value={rvc.indexRate} min={0} max={1} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ indexRate: v })} />
                <Slider label={t("settings.rvc.protect")} value={rvc.protect} min={0} max={0.5} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ protect: v })} />
                <Slider label={t("settings.rvc.rms")} value={rvc.rmsMixRate} min={0} max={1} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ rmsMixRate: v })} />
                <Slider label={t("settings.rvc.filter")} value={rvc.filterRadius} min={0} max={7} step={1} digits={0} onChange={(v) => updateRvcSettings({ filterRadius: v })} />
                <Slider label={t("settings.rvc.chunk")} value={rvc.chunkMs} min={10} max={400} step={10} digits={0} unit="ms" onChange={(v) => updateRvcSettings(chunkSettings(v))} />
                <Slider label={t("ai.lookahead")} value={rvc.crossfadeMs} min={0} max={120} step={1} digits={0} unit="ms" onChange={(v) => updateRvcSettings({ crossfadeMs: v })} />
                <Slider label={t("settings.buffer")} soon value={rvc.bufferMs} min={40} max={400} step={10} digits={0} unit="ms" onChange={(v) => updateRvcSettings({ bufferMs: v })} />
            </div>
            <Toggle
                label={t("settings.gpuFirst")}
                description={t("settings.gpuFirst.about")}
                checked={rvc.gpuFirst}
                onChange={(v) => updateRvcSettings({ gpuFirst: v })}
            />
            <Toggle
                label={t("settings.autoload")}
                checked={settings.ai.autoLoadModel}
                onChange={(v) => patch({ ai: { autoLoadModel: v } })}
            />
        </Panel>
    );
}

/* ------------------------------------------------------------- recording */

function RecordingTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    const pushToast = useAppStore((s) => s.pushToast);

    const { format, bitDepth, sampleRate } = settings.recording;
    const choose = (part: Partial<Pick<typeof settings.recording, "format" | "bitDepth" | "sampleRate">>) => {
        const next = fitting({ format, bitDepth, sampleRate, ...part });
        patch({ recording: next });
        if (isTauri()) void bridge.setOutputFormat(next.format, next.bitDepth, next.sampleRate).catch(() => undefined);
    };

    const pickDir = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: t("settings.folder.native") });
            return;
        }
        const dir = await bridge.pickDirectory(t("settings.folder.title")).catch(() => null);
        if (dir) patch({ recording: { directory: dir } });
    };

    const openDir = async () => {
        if (!isTauri()) return;
        let dir = settings.recording.directory;
        if (!dir) {
            const paths = await bridge.appPaths().catch(() => null);
            dir = paths?.recordings ?? null;
        }
        if (dir) {
            void bridge.revealInFolder(dir).catch(() =>
                pushToast({ kind: "error", message: t("settings.folder.failed") }),
            );
        }
    };

    return (
        <Panel title={t("settings.recording")} description={t("settings.recording.about")}>
            <Segmented label={t("format.title")} value={format} onChange={(v) => choose({ format: v })} options={FORMATS} />
            {depthsFor(format).length > 0 && (
                <Segmented label={t("format.depth")} size="sm" value={bitDepth} onChange={(v) => choose({ bitDepth: v })} options={depthsFor(format)} />
            )}
            <Segmented label={t("format.rate")} size="sm" value={sampleRate} onChange={(v) => choose({ sampleRate: v })} options={ratesFor(format)} />
            {format === "mp3" && (
                <Slider
                    label={t("format.quality")}
                    value={settings.recording.quality}
                    min={0}
                    max={1}
                    step={0.05}
                    digits={0}
                    unit="%"
                    onChange={(v) => patch({ recording: { quality: v } })}
                />
            )}
            <Segmented
                label={t("settings.after")}
                value={settings.recording.afterStop}
                onChange={(afterStop) => {
                    patch({ recording: { afterStop } });
                    if (afterStop !== "microphone") useAppStore.getState().setStageTake(null);
                }}
                options={[
                    { value: "list", label: t("settings.after.list") },
                    { value: "microphone", label: t("settings.after.microphone") },
                    { value: "none", label: t("settings.after.none") },
                ]}
            />
            <Field label={t("settings.folder")} hint={settings.recording.directory ?? t("settings.folder.default")}>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                        style={{ fontSize: "var(--vm-fs-desc)" }}
                        onClick={() => void pickDir()}
                    >
                        {t("common.folder.choose")}
                    </button>
                    {isTauri() && (
                        <button
                            className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line)] px-3 py-1.5 text-ink-3 hover:text-ink no-drag"
                            style={{ fontSize: "var(--vm-fs-desc)" }}
                            onClick={() => void openDir()}
                        >
                            {t("common.folder.open")}
                        </button>
                    )}
                    {settings.recording.directory && (
                        <button
                            className="rounded-[var(--vm-radius-pill)] px-2.5 py-1.5 text-ink-3 hover:text-ink no-drag"
                            style={{ fontSize: "var(--vm-fs-micro)" }}
                            onClick={() => patch({ recording: { directory: null } })}
                        >
                            {t("common.reset")}
                        </button>
                    )}
                </div>
            </Field>
            <Field label={t("settings.template")} hint={t("settings.template.about")}>
                <input
                    value={settings.recording.filenameTemplate}
                    onChange={(e) => patch({ recording: { filenameTemplate: e.target.value } })}
                    className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] bg-transparent px-3 py-1.5 text-ink no-drag"
                    style={{ fontFamily: "var(--vm-font-mono)", fontSize: "var(--vm-fs-desc)" }}
                />
            </Field>
            <Toggle
                label={t("settings.processed")}
                description={t("settings.processed.about")}
                checked={settings.recording.recordProcessed}
                onChange={(v) => patch({ recording: { recordProcessed: v } })}
            />
            <Toggle
                label={t("settings.original")}
                description={t("settings.original.about")}
                checked={settings.recording.keepOriginal}
                onChange={(v) => patch({ recording: { keepOriginal: v } })}
            />
        </Panel>
    );
}

/* ------------------------------------------------------------- shortcuts */

function ShortcutsTab() {
    const shortcuts = useSettingsStore((s) => s.settings.shortcuts);
    const setShortcut = useSettingsStore((s) => s.setShortcut);
    const patch = useSettingsStore((s) => s.patch);
    return (
        <Panel title={t("settings.shortcuts")} description={t("settings.shortcuts.about")}>
            {shortcuts.map((s: ShortcutBinding) => (
                <Field key={s.id} label={t(`shortcut.${s.id}` as TextKey)} orientation="inline">
                    <ShortcutRecorder
                        label={t(`shortcut.${s.id}` as TextKey)}
                        value={s.accelerator}
                        onCapture={(accel) => setShortcut(s.id, accel)}
                        onClear={() => setShortcut(s.id, "")}
                    />
                </Field>
            ))}
            <div className="pt-2">
                <button
                    type="button"
                    className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 hover:text-ink no-drag"
                    style={{ fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => patch({ shortcuts: DEFAULT_SHORTCUTS })}
                >
                    {t("settings.shortcuts.reset")}
                </button>
            </div>
        </Panel>
    );
}

/* --------------------------------------------------------------- privacy */

function PrivacyTab() {
    const reset = useSettingsStore((s) => s.reset);
    const pushToast = useAppStore((s) => s.pushToast);
    const [confirmClear, setConfirmClear] = useState(false);

    return (
        <Panel title={t("settings.privacy")} description={t("settings.privacy.about")}>
            <Field label={t("privacy.mic")} hint={t("privacy.mic.about")}>
                <button
                    className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                    style={{ fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => {
                        void getAudioEngine().stop();
                        pushToast({ kind: "success", message: t("privacy.mic.done") });
                    }}
                >
                    {t("privacy.mic.button")}
                </button>
            </Field>
            <Field label={t("privacy.data")} hint={t("privacy.data.about")}>
                <button
                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 no-drag"
                    style={{ background: "var(--vm-rec)", color: "#fff", fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => setConfirmClear(true)}
                >
                    {t("privacy.data")}
                </button>
            </Field>

            <Modal
                open={confirmClear}
                onClose={() => setConfirmClear(false)}
                title={t("privacy.data.ask")}
                footer={
                    <>
                        <button className="vomic-iconbtn no-drag" onClick={() => setConfirmClear(false)} aria-label={t("common.cancel")}>
                            <span style={{ padding: "0 8px" }}>{t("common.cancel")}</span>
                        </button>
                        <button
                            className="rounded-[var(--vm-radius-control)] px-4 py-1.5 no-drag"
                            style={{ background: "var(--vm-rec)", color: "#fff" }}
                            onClick={() => {
                                storage.clearAll();
                                reset();
                                useAppStore.setState({
                                    effectIntensity: {},
                                    effectParams: {},
                                    effectModules: {},
                                });
                                useLibraryStore.setState({
                                    presets: [],
                                    favorites: [],
                                });
                                pushToast({ kind: "success", message: t("privacy.data.done") });
                                setConfirmClear(false);
                            }}
                        >
                            {t("privacy.data.button")}
                        </button>
                    </>
                }
            >
                <p className="text-ink-2" style={{ fontSize: "var(--vm-fs-desc)" }}>
                    {t("privacy.data.explain")}
                </p>
            </Modal>
        </Panel>
    );
}

/* ------------------------------------------------------------------ shell */

function Panel({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
    return (
        <div className="flex max-w-[640px] flex-col gap-3">
            <div className="flex flex-col gap-0.5">
                <h2 className="vomic-heading" style={{ fontSize: "var(--vm-fs-effect)" }}>{title}</h2>
                {description && <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>{description}</p>}
            </div>
            <div className="flex flex-col gap-3">{children}</div>
        </div>
    );
}
