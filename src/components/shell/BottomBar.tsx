import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
    IconMic,
    IconMicOff,
    IconRecord,
    IconPause,
    IconPlay,
    IconStop,
    IconHeadphones,
    IconSignal,
    IconCheck,
} from "@/components/icons";
import { LevelMeter, WaveformScope } from "./Meters";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useAudioController } from "@/core/audio/useAudioController";
import { useAnimatedNumber } from "@/hooks/useAnimatedNumber";
import { formatDuration, formatLatency } from "@/lib/format";
import { Tooltip, DeviceMenu } from "@/components/ui";
import type { AudioDevice } from "@/core/audio/types";

/**
 * The bottom control bar: input block (left), recording cluster (centre) and
 * output block (right). Everything is wired to the audio controller — no dead
 * controls — and recording/mute states are mirrored into live regions.
 */
export function BottomBar() {
    const controller = useAudioController();
    const [devices, setDevices] = useState<{ inputs: AudioDevice[]; outputs: AudioDevice[] }>({
        inputs: [],
        outputs: [],
    });

    const muted = useAppStore((s) => s.muted);
    const toggleMute = useAppStore((s) => s.toggleMute);
    const monitoring = useAppStore((s) => s.monitoring);
    const monitoringVolume = useAppStore((s) => s.monitoringVolume);
    const inputDeviceId = useAppStore((s) => s.inputDeviceId);
    const outputDeviceId = useAppStore((s) => s.outputDeviceId);
    const deviceSwitching = useAppStore((s) => s.deviceSwitching);
    const latencyMs = useAppStore((s) => s.latencyMs);
    const virtualMic = useAppStore((s) => s.virtualMic);
    const isRecording = useAppStore((s) => s.isRecording);
    const isPaused = useAppStore((s) => s.isPaused);
    const elapsedMs = useAppStore((s) => s.elapsedMs);

    const smoothedLatency = useAnimatedNumber(latencyMs, 380);

    useEffect(() => {
        let alive = true;
        void controller.refreshDevices().then((list) => {
            if (alive && list) setDevices({ inputs: list.inputs, outputs: list.outputs });
        });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const inputName =
        devices.inputs.find((d) => d.id === inputDeviceId)?.name ?? "Default microphone";
    const outputName =
        devices.outputs.find((d) => d.id === outputDeviceId)?.name ?? "Default output";

    return (
        <footer
            className="relative z-[var(--vm-z-content)] flex h-[var(--vm-bottom-h)] shrink-0 items-center justify-between gap-6 max-[1100px]:gap-3 px-[var(--vm-margin)]"
            aria-label="Audio controls"
        >
            {/* -------------------------------- input ------------------------------ */}
            <section className="flex min-w-0 flex-1 items-center gap-3" aria-label="Input">
                <Tooltip label={muted ? "Unmute microphone" : "Mute microphone"}>
                    <button
                        className="vomic-iconbtn no-drag"
                        aria-pressed={muted}
                        aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                        onClick={() => {
                            toggleMute();
                            void controller.ensureStarted();
                        }}
                    >
                        {muted ? <IconMicOff width={20} height={20} /> : <IconMic width={20} height={20} />}
                    </button>
                </Tooltip>
                <div className="flex min-w-0 flex-col gap-1.5" data-tour="microphone">
                    <DeviceMenu
                        label="Microphone"
                        devices={devices.inputs}
                        value={inputDeviceId}
                        placeholder={inputName}
                        switching={deviceSwitching}
                        side="up"
                        onSelect={(id) => void controller.selectInputDevice(id)}
                    />
                    <LevelMeter />
                </div>
            </section>

            {/* ----------------------------- recording ---------------------------- */}
            <section className="flex items-center gap-4" aria-label="Recording">
                {/* No room for it in a narrow window; the meter on the left stays. */}
                <div className="max-[1100px]:hidden">
                    <WaveformScope />
                </div>

                <div className="flex items-center gap-1.5">
                    <Tooltip label={isPaused ? "Resume" : "Pause"}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label={isPaused ? "Resume recording" : "Pause recording"}
                            disabled={!isRecording}
                            onClick={controller.pauseRecord}
                        >
                            {isPaused ? <IconPlay width={18} height={18} /> : <IconPause width={18} height={18} />}
                        </button>
                    </Tooltip>

                    <span data-tour="record">
                        <RecordButton recording={isRecording} onToggle={controller.recordButton} />
                    </span>

                    <Tooltip label="Stop">
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label="Stop recording"
                            disabled={!isRecording}
                            onClick={() => void controller.recordButton()}
                        >
                            <IconStop width={16} height={16} />
                        </button>
                    </Tooltip>
                </div>

                <div className="flex min-w-[108px] flex-col items-center">
                    <span className="vomic-tech tabular" style={{ fontSize: "var(--vm-fs-timer)" }} aria-live="polite">
                        {formatDuration(elapsedMs)}
                    </span>
                </div>

                <Tooltip label="Play last recording">
                    <button
                        className="vomic-iconbtn no-drag"
                        aria-label="Play last recording"
                        onClick={controller.playLastRecording}
                    >
                        <IconPlay width={16} height={16} />
                    </button>
                </Tooltip>
            </section>

            {/* ------------------------------- output ----------------------------- */}
            <section className="flex min-w-0 flex-1 items-center justify-end gap-4 max-[1320px]:flex-[1.3] max-[1320px]:gap-2.5 max-[1100px]:flex-[1.6]" aria-label="Output">
                <div className="flex shrink-0 flex-col items-end gap-0.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                        <span className="vomic-tech" style={{ opacity: 0.7 }}>
                            {formatLatency(smoothedLatency)}
                        </span>
                        <IconSignal width={13} height={13} />
                    </div>
                    <VirtualMicBadge status={virtualMic} />
                </div>

                <div className="flex shrink-0 items-center gap-2" data-tour="monitoring">
                    <Tooltip label={monitoring ? "Disable monitoring" : "Enable monitoring"}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-pressed={monitoring}
                            aria-label="Toggle monitoring"
                            style={{ color: monitoring ? "var(--vm-accent)" : undefined }}
                            onClick={controller.toggleMonitoring}
                        >
                            <IconHeadphones width={18} height={18} />
                        </button>
                    </Tooltip>
                    <input
                        type="range"
                        className="vomic-range no-drag"
                        style={{ width: 78, flexShrink: 0 }}
                        min={0}
                        max={1}
                        step={0.01}
                        value={monitoringVolume}
                        aria-label="Monitoring volume"
                        onChange={(e) => controller.setMonitoringVolume(Number(e.target.value))}
                    />
                </div>

                <div className="ml-2 flex min-w-0 flex-col items-end" data-tour="output">
                    <DeviceMenu
                        label="Output"
                        devices={devices.outputs}
                        value={outputDeviceId}
                        placeholder={outputName}
                        switching={deviceSwitching}
                        align="end"
                        side="up"
                        onSelect={(id) => void controller.selectOutputDevice(id)}
                    />
                </div>
            </section>
        </footer>
    );
}

function RecordButton({ recording, onToggle }: { recording: boolean; onToggle: () => void }) {
    const size = 46;
    return (
        <button
            type="button"
            className="relative flex items-center justify-center no-drag"
            aria-label={recording ? "Stop recording" : "Start recording"}
            aria-pressed={recording}
            onClick={() => void onToggle()}
            style={{ width: size, height: size }}
        >
            {/* Awareness halo pulses while recording. */}
            {recording && (
                <motion.span
                    className="absolute inset-0 rounded-full"
                    style={{ background: "var(--vm-rec)", opacity: 0.16 }}
                    animate={{ scale: [1, 1.35, 1], opacity: [0.22, 0.04, 0.22] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
                />
            )}
            <span
                className="absolute inset-0 rounded-full"
                style={{ border: "1.5px solid var(--vm-line-strong)" }}
            />
            <motion.span
                className="rounded-full"
                style={{ background: "var(--vm-rec)" }}
                animate={{
                    width: recording ? 16 : 22,
                    height: recording ? 16 : 22,
                    borderRadius: recording ? 4 : 999,
                }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
            />
        </button>
    );
}

function VirtualMicBadge({ status }: { status: "off" | "starting" | "live" | "error" }) {
    const label =
        status === "live" ? "Virtual mic live" : status === "starting" ? "Starting" : status === "error" ? "Virtual mic error" : "Virtual mic off";
    const color =
        status === "live" ? "var(--vm-accent)" : status === "error" ? "var(--vm-rec)" : "var(--vm-ink-3)";
    return (
        <span className="flex items-center gap-1 whitespace-nowrap" style={{ color, fontSize: "var(--vm-fs-micro)" }} aria-live="polite">
            {status === "live" ? <IconCheck width={11} height={11} /> : <span className="block rounded-full" style={{ width: 5, height: 5, background: color }} />}
            {label}
        </span>
    );
}

void useSettingsStore;
void IconRecord;
