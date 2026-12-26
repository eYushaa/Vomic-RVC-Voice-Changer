import { useEffect, useState, type ReactNode } from "react";
import { DEFAULT_SHORTCUTS, useSettingsStore, type ShortcutBinding } from "@/state/useSettingsStore";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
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

type Tab = "audio" | "appearance" | "ai" | "recording" | "shortcuts" | "server" | "privacy" | "extra";

const TABS: { key: Tab; label: string }[] = [
    { key: "audio", label: "Audio" },
    { key: "appearance", label: "Appearance" },
    { key: "ai", label: "AI & Performance" },
    { key: "recording", label: "Recording" },
    { key: "shortcuts", label: "Shortcuts" },
    { key: "server", label: "Server" },
    { key: "privacy", label: "Privacy" },
    ...(extras.settings ? [{ key: "extra" as const, label: extras.settings.label }] : []),
];

/** Full settings surface covering every field in the spec. */
export function SettingsView() {
    const [tab, setTab] = useState<Tab>("audio");
    return (
        <div className="flex h-full min-h-0 gap-[var(--vm-margin)] px-[var(--vm-margin)] pb-4 pt-2">
            <aside className="flex w-[180px] shrink-0 flex-col gap-1">
                <h1 className="vomic-heading mb-2" style={{ fontSize: "var(--vm-fs-heading)" }}>
                    Settings
                </h1>
                {TABS.map((t) => {
                    const on = tab === t.key;
                    return (
                        <button
                            key={t.key}
                            onClick={() => setTab(t.key)}
                            aria-current={on ? "true" : undefined}
                            className="rounded-[var(--vm-radius-control)] px-3 py-2 text-left no-drag transition-colors"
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

            <section className="min-h-0 flex-1 overflow-y-auto pr-2">
                {tab === "audio" && <AudioTab />}
                {tab === "appearance" && <AppearanceTab />}
                {tab === "ai" && <AiTab />}
                {tab === "recording" && <RecordingTab />}
                {tab === "shortcuts" && <ShortcutsTab />}
                {tab === "server" && (
                    <Panel title="Server" description="For other programs on this computer.">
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
            pushToast({ kind: "success", message: "Microphone active — speak to test." });
        } catch (err) {
            pushToast({ kind: "error", message: err instanceof Error ? err.message : "Device test failed." });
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
                        pushToast({ kind: "info", message: vm.unavailable.reason });
                    }
                });
        } else {
            useAppStore.getState().setVirtualMic(enabled ? "error" : "off");
        }
    };

    return (
        <Panel title="Audio" description="Device, gain and monitoring.">
            <Field label="Input device">
                <Select
                    value={settings.audio.inputDeviceId ?? ""}
                    onChange={(v) => void controller.selectInputDevice(v || null)}
                    placeholder="Default microphone"
                    options={devices.inputs.map((d) => ({ value: d.id, label: d.name }))}
                />
            </Field>
            <Field label="Output device">
                <Select
                    value={settings.audio.outputDeviceId ?? ""}
                    onChange={(v) => void controller.selectOutputDevice(v || null)}
                    placeholder="Default output"
                    options={devices.outputs.map((d) => ({ value: d.id, label: d.name }))}
                />
            </Field>
            <Field label="Device test" hint="Restarts capture with current audio settings so you can verify input.">
                <button
                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 text-[var(--vm-accent-ink)] no-drag"
                    style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => void testDevice()}
                >
                    Test microphone
                </button>
            </Field>
            <div className="flex items-center gap-3">
                <span className="vomic-label">Live input</span>
                <LevelMeter />
                <span className="vomic-tech" style={{ opacity: 0.6 }}>{formatLatency(latency)}</span>
            </div>
            <div className="grid grid-cols-2 gap-6">
                <Segmented
                    label="Sample rate"
                    value={settings.audio.sampleRate}
                    onChange={handleSampleRateChange}
                    options={[
                        { value: 44100, label: "44.1k" },
                        { value: 48000, label: "48k" },
                        { value: 96000, label: "96k" },
                    ]}
                />
                <Segmented
                    label="Buffer"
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
                label="Input gain"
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
                label="Output gain"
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
                label="Monitoring"
                description="Hear your processed voice through the output device."
                checked={settings.audio.monitoring}
                onChange={() => controller.toggleMonitoring()}
            />
            <Slider
                label="Monitoring volume"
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
                label="Virtual microphone"
                description="Route the processed signal to a virtual device other apps can use."
                checked={settings.audio.virtualMicEnabled}
                onChange={handleVirtualMicToggle}
            />
        </Panel>
    );
}

/* ------------------------------------------------------------- appearance */

function AppearanceTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    return (
        <Panel title="Appearance" description="Theme, motion and scale.">
            <Segmented
                label="Theme"
                value={settings.appearance.theme}
                onChange={(v) => {
                    patch({ appearance: { theme: v } });
                    useAppStore.getState().setTheme(v);
                }}
                options={[
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                    { value: "system", label: "System" },
                ]}
            />
            <Toggle
                label="Reduced motion"
                description="Minimise animation throughout the app."
                checked={settings.appearance.reducedMotion}
                onChange={(v) => {
                    patch({ appearance: { reducedMotion: v } });
                    useAppStore.getState().setReducedMotion(v);
                }}
            />
            <Slider
                label="Interface scale"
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
                label="Visualisation sensitivity"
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
                label="Accent follows effect"
                description="Tint the canvas and microphone with the active effect's colour."
                checked={settings.appearance.accentFollowsEffect}
                onChange={(v) => patch({ appearance: { accentFollowsEffect: v } })}
            />
            <Field label="Guided tour" hint="Shows how to use Vomic, step by step.">
                <button
                    className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                    style={{ fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => useTour.getState().start()}
                >
                    Start tour
                </button>
            </Field>
        </Panel>
    );
}

/* ---------------------------------------------------------------- ai perf */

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
        <Panel title="AI & Performance" description="RVC models, sidecar configuration and inference tuning.">
            <RvcPanel />
            <Segmented
                label="Performance preset"
                value={settings.ai.perfPreset}
                onChange={(v) => updateRvcSettings(presetRvc(v, hardware), v)}
                options={[
                    { value: "lowLatency", label: "Low latency" },
                    { value: "balanced", label: "Balanced" },
                    { value: "highQuality", label: "High quality" },
                ]}
            />
            <Segmented
                label="Inference device"
                value={rvc.device}
                onChange={(v) => updateRvcSettings({ device: v })}
                options={[
                    { value: "auto", label: "Auto" },
                    { value: "cuda", label: "CUDA" },
                    { value: "directml", label: "DirectML" },
                    { value: "cpu", label: "CPU" },
                ]}
            />
            {hardware && (
                <div
                    className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-3"
                    style={{ background: "var(--vm-strip)", fontSize: "var(--vm-fs-desc)" }}
                >
                    <div className="vomic-label mb-1">Hardware recommendation</div>
                    <div className="text-ink-2">
                        {hardware.cpu} · {hardware.cores} cores · {hardware.gpu ?? "no GPU detected"}
                    </div>
                    <div className="text-ink-2">
                        Recommended: <strong>{hardware.recommendedDevice.toUpperCase()}</strong> · {hardware.recommendedPreset}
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
                        Apply recommendation
                    </button>
                </div>
            )}
            <Segmented
                label="Precision"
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
                <Slider label="Pitch (Transpose)" value={rvc.transpose} min={-24} max={24} step={1} digits={0} unit="st" onChange={(v) => updateRvcSettings({ transpose: v })} />
                <Slider label="Index rate" value={rvc.indexRate} min={0} max={1} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ indexRate: v })} />
                <Slider label="Protect" value={rvc.protect} min={0} max={0.5} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ protect: v })} />
                <Slider label="RMS mix" value={rvc.rmsMixRate} min={0} max={1} step={0.01} digits={2} onChange={(v) => updateRvcSettings({ rmsMixRate: v })} />
                <Slider label="Filter radius" value={rvc.filterRadius} min={0} max={7} step={1} digits={0} onChange={(v) => updateRvcSettings({ filterRadius: v })} />
                <Slider label="Chunk" value={rvc.chunkMs} min={10} max={400} step={10} digits={0} unit="ms" onChange={(v) => updateRvcSettings(chunkSettings(v))} />
                <Slider label="Look-ahead" value={rvc.crossfadeMs} min={0} max={120} step={1} digits={0} unit="ms" onChange={(v) => updateRvcSettings({ crossfadeMs: v })} />
                <Slider label="Buffer" value={rvc.bufferMs} min={40} max={400} step={10} digits={0} unit="ms" onChange={(v) => updateRvcSettings({ bufferMs: v })} />
            </div>
            <Toggle
                label="AI voice first on the graphics card"
                description="Keeps the delay low while a game or another AI program uses the card. NVIDIA drivers can freeze with this in rare cases, mostly when video memory is nearly full. Switch it off if that happens."
                checked={rvc.gpuFirst}
                onChange={(v) => updateRvcSettings({ gpuFirst: v })}
            />
            <Toggle
                label="Auto-load last model"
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

    const applyOutputFormat = (
        format: typeof settings.recording.format,
        bitDepth: typeof settings.recording.bitDepth,
        sampleRate: number,
    ) => {
        patch({ recording: { format, bitDepth, sampleRate } });
        if (isTauri()) {
            void bridge.setOutputFormat(format, bitDepth, sampleRate).catch(() => undefined);
        }
    };

    const pickDir = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: "Folder picking uses the native backend." });
            return;
        }
        const dir = await bridge.pickDirectory().catch(() => null);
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
                pushToast({ kind: "error", message: "Could not open recordings folder." }),
            );
        }
    };

    return (
        <Panel title="Recording" description="Format, quality and destination.">
            <Segmented
                label="Format"
                value={settings.recording.format}
                onChange={(v) => applyOutputFormat(v, settings.recording.bitDepth, settings.recording.sampleRate)}
                options={[
                    { value: "wav", label: "WAV" },
                    { value: "flac", label: "FLAC" },
                    { value: "mp3", label: "MP3" },
                    { value: "ogg", label: "OGG" },
                ]}
            />
            {settings.recording.format !== "wav" && (
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    Lossless PCM WAV is always supported natively; compressed formats fall back to WAV if an external encoder is absent.
                </p>
            )}
            <Segmented
                label="Bit depth"
                size="sm"
                value={settings.recording.bitDepth}
                onChange={(v) =>
                    applyOutputFormat(
                        settings.recording.format,
                        v as 16 | 24 | 32,
                        settings.recording.sampleRate,
                    )
                }
                disabled={settings.recording.format !== "wav" && settings.recording.format !== "flac"}
                options={[
                    { value: 16, label: "16-bit" },
                    { value: 24, label: "24-bit" },
                    { value: 32, label: "32-bit" },
                ]}
            />
            <Segmented
                label="Sample rate"
                size="sm"
                value={settings.recording.sampleRate}
                onChange={(v) => applyOutputFormat(settings.recording.format, settings.recording.bitDepth, v)}
                options={[
                    { value: 44100, label: "44.1k" },
                    { value: 48000, label: "48k" },
                    { value: 96000, label: "96k" },
                ]}
            />
            <Slider
                label="Lossy quality"
                value={settings.recording.quality}
                min={0}
                max={1}
                step={0.01}
                digits={0}
                unit="%"
                disabled={settings.recording.format === "wav" || settings.recording.format === "flac"}
                onChange={(v) => patch({ recording: { quality: v } })}
            />
            <Field label="Destination folder" hint={settings.recording.directory ?? "Default (system recordings folder)"}>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                        style={{ fontSize: "var(--vm-fs-desc)" }}
                        onClick={() => void pickDir()}
                    >
                        Choose folder
                    </button>
                    {isTauri() && (
                        <button
                            className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line)] px-3 py-1.5 text-ink-3 hover:text-ink no-drag"
                            style={{ fontSize: "var(--vm-fs-desc)" }}
                            onClick={() => void openDir()}
                        >
                            Open folder
                        </button>
                    )}
                    {settings.recording.directory && (
                        <button
                            className="rounded-[var(--vm-radius-pill)] px-2.5 py-1.5 text-ink-3 hover:text-ink no-drag"
                            style={{ fontSize: "var(--vm-fs-micro)" }}
                            onClick={() => patch({ recording: { directory: null } })}
                        >
                            Reset
                        </button>
                    )}
                </div>
            </Field>
            <Field label="Filename template" hint="Tokens: {date} {time} {effect}">
                <input
                    value={settings.recording.filenameTemplate}
                    onChange={(e) => patch({ recording: { filenameTemplate: e.target.value } })}
                    className="rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] bg-transparent px-3 py-1.5 text-ink no-drag"
                    style={{ fontFamily: "var(--vm-font-mono)", fontSize: "var(--vm-fs-desc)" }}
                />
            </Field>
            <Toggle
                label="Record processed"
                description="Capture the effect-processed signal."
                checked={settings.recording.recordProcessed}
                onChange={(v) => patch({ recording: { recordProcessed: v } })}
            />
            <Toggle
                label="Also keep original"
                description="Additionally save the dry microphone signal."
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
        <Panel title="Shortcuts" description="Global and in-app key bindings.">
            {shortcuts.map((s: ShortcutBinding) => (
                <Field key={s.id} label={s.label} orientation="inline">
                    <ShortcutRecorder
                        label={s.label}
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
                    Reset to defaults
                </button>
            </div>
        </Panel>
    );
}

/* --------------------------------------------------------------- privacy */

function PrivacyTab() {
    const settings = useSettingsStore((s) => s.settings);
    const patch = useSettingsStore((s) => s.patch);
    const reset = useSettingsStore((s) => s.reset);
    const pushToast = useAppStore((s) => s.pushToast);
    const [confirmClear, setConfirmClear] = useState(false);

    return (
        <Panel title="Privacy" description="Data and microphone transparency.">
            <Toggle
                label="Anonymous usage data"
                description="Share non-identifying diagnostics. Off by default."
                checked={settings.privacy.dataCollection}
                onChange={(v) => patch({ privacy: { dataCollection: v } })}
            />
            <Field label="Clear microphone status" hint="Resets any cached device permission state.">
                <button
                    className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 no-drag"
                    style={{ fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => {
                        void getAudioEngine().stop();
                        pushToast({ kind: "success", message: "Microphone status cleared." });
                    }}
                >
                    Clear mic status
                </button>
            </Field>
            <Field label="Clear local data" hint="Removes saved settings, presets and cached state.">
                <button
                    className="rounded-[var(--vm-radius-pill)] px-3 py-1.5 no-drag"
                    style={{ background: "var(--vm-rec)", color: "#fff", fontSize: "var(--vm-fs-desc)" }}
                    onClick={() => setConfirmClear(true)}
                >
                    Clear local data
                </button>
            </Field>

            <Modal
                open={confirmClear}
                onClose={() => setConfirmClear(false)}
                title="Clear all local data?"
                footer={
                    <>
                        <button className="vomic-iconbtn no-drag" onClick={() => setConfirmClear(false)} aria-label="Cancel">
                            <span style={{ padding: "0 8px" }}>Cancel</span>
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
                                pushToast({ kind: "success", message: "Local data cleared." });
                                setConfirmClear(false);
                            }}
                        >
                            Clear data
                        </button>
                    </>
                }
            >
                <p className="text-ink-2" style={{ fontSize: "var(--vm-fs-desc)" }}>
                    This resets settings to defaults and removes locally stored presets. Recordings and models on
                    disk are not deleted.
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
