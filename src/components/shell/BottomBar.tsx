import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { t } from "@/i18n";
import {
    IconMic,
    IconMicOff,
    IconRecord,
    IconPause,
    IconPlay,
    IconStop,
    IconHeadphones,
    IconHeadphonesOff,
    IconSignal,
    IconCheck,
} from "@/components/icons";
import { LevelMeter, WaveformScope } from "./Meters";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useMoves } from "@/design/moves";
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
    const playing = useLibraryStore((s) => s.playingId !== null);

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
        devices.inputs.find((d) => d.id === inputDeviceId)?.name ?? t("common.default.microphone");
    const outputName =
        devices.outputs.find((d) => d.id === outputDeviceId)?.name ?? t("common.default.output");

    return (
        <footer
            className="relative z-[var(--vm-z-content)] flex h-[var(--vm-bottom-h)] shrink-0 items-center justify-between gap-6 max-[1100px]:gap-3 px-[var(--vm-margin)]"
            aria-label={t("bar.controls")}
        >
            {/* -------------------------------- input ------------------------------ */}
            <section className="flex min-w-0 flex-1 items-center gap-3" aria-label={t("bar.input")}>
                <Tooltip label={muted ? t("bar.unmute") : t("bar.mute")}>
                    <button
                        className="vomic-iconbtn no-drag"
                        aria-pressed={muted}
                        aria-label={muted ? t("bar.unmute") : t("bar.mute")}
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
                        label={t("bar.microphone")}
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
            <section className="flex items-center gap-4" aria-label={t("bar.recording")}>
                {/* No room for it in a narrow window; the meter on the left stays. */}
                <div className="max-[1100px]:hidden">
                    <WaveformScope />
                </div>

                <div className="flex items-center gap-1.5">
                    <Tooltip label={isPaused ? t("bar.resume") : t("common.pause")}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label={isPaused ? t("bar.record.resume") : t("bar.record.pause")}
                            disabled={!isRecording}
                            onClick={controller.pauseRecord}
                        >
                            {isPaused ? <IconPlay width={18} height={18} /> : <IconPause width={18} height={18} />}
                        </button>
                    </Tooltip>

                    <span data-tour="record">
                        <RecordButton recording={isRecording} onToggle={controller.recordButton} />
                    </span>

                    <Tooltip label={t("bar.stop")}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-label={t("bar.record.stop")}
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

                <Tooltip label={playing ? t("common.pause") : t("bar.last.play")}>
                    <button
                        className="vomic-iconbtn no-drag"
                        aria-label={playing ? t("bar.last.pause") : t("bar.last.play")}
                        onClick={controller.playLastRecording}
                    >
                        {playing ? <IconPause key="pause" className="vomic-pop" width={16} height={16} /> : <IconPlay key="play" className="vomic-pop" width={16} height={16} />}
                    </button>
                </Tooltip>
            </section>

            {/* ------------------------------- output ----------------------------- */}
            <section className="flex min-w-0 flex-1 items-center justify-end gap-4 max-[1320px]:flex-[1.7] max-[1320px]:gap-2.5 max-[1100px]:flex-[2.4]" aria-label={t("bar.output")}>
                <div className="flex min-w-0 flex-col items-end gap-0.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                        <span className="vomic-tech" style={{ opacity: 0.7 }}>
                            {formatLatency(smoothedLatency)}
                        </span>
                        <IconSignal width={13} height={13} />
                    </div>
                    <VirtualMicBadge status={virtualMic} />
                </div>

                <div className="flex shrink-0 items-center gap-2" data-tour="monitoring">
                    <Tooltip label={monitoring ? t("bar.monitoring.off") : t("bar.monitoring.on")}>
                        <button
                            className="vomic-iconbtn no-drag"
                            aria-pressed={monitoring}
                            aria-label={t("bar.monitoring.toggle")}
                            style={{ color: monitoring ? "var(--vm-ink)" : undefined }}
                            onClick={controller.toggleMonitoring}
                        >
                            {monitoring ? <IconHeadphones width={18} height={18} /> : <IconHeadphonesOff width={18} height={18} />}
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
                        aria-label={t("bar.monitoring.volume")}
                        onChange={(e) => controller.setMonitoringVolume(Number(e.target.value))}
                    />
                </div>

                <div className="ms-2 flex min-w-[124px] max-[1100px]:ms-0 flex-col items-end" data-tour="output">
                    <DeviceMenu
                        label={t("bar.output")}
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
    const saving = useAppStore((s) => s.savingTake);
    const lively = useMoves("recording");
    const [blows, setBlows] = useState(0);
    const before = useRef(recording);
    useEffect(() => {
        if (before.current !== recording) setBlows((n) => n + 1);
        before.current = recording;
    }, [recording]);
    return (
        <button
            type="button"
            className="vomic-press relative flex items-center justify-center no-drag"
            aria-label={recording ? t("bar.record.stop") : t("bar.record.start")}
            aria-pressed={recording}
            onClick={() => void onToggle()}
            style={{ width: size, height: size }}
        >
            {/* A blow on starting and on stopping. */}
            {blows > 0 && [0, 1, 2].map((i) => <span key={`${blows}-${i}`} aria-hidden="true" className="vomic-shock" style={{ animationDelay: `${i * 90}ms` }} />)}
            {/* An arc runs around it while recording, and while the take is being written. */}
            {(recording || saving) && (
                <svg aria-hidden="true" viewBox="0 0 46 46" className="vomic-orbit absolute -inset-[3px]" fill="none">
                    <circle cx="23" cy="23" r="22" stroke={saving ? "var(--vm-ink)" : "var(--vm-rec)"} strokeWidth="2" strokeLinecap="round" strokeDasharray="34 105" />
                </svg>
            )}
            {/* Awareness halo pulses while recording. */}
            {recording && lively && (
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
                transition={lively ? { type: "spring", stiffness: 420, damping: 14 } : { duration: 0 }}
            />
        </button>
    );
}

function VirtualMicBadge({ status }: { status: "off" | "starting" | "live" | "error" }) {
    const label =
        status === "live" ? t("bar.virtual.live") : status === "starting" ? t("bar.virtual.starting") : status === "error" ? t("bar.virtual.error") : t("bar.virtual.off");
    const color =
        status === "live" ? "var(--vm-accent)" : status === "error" ? "var(--vm-rec)" : "var(--vm-ink-3)";
    return (
        <span className="flex max-w-full items-center gap-1 whitespace-nowrap" style={{ color, fontSize: "var(--vm-fs-micro)" }} aria-live="polite">
            {status === "live" ? <IconCheck className="shrink-0" width={11} height={11} /> : <span className="block shrink-0 rounded-full" style={{ width: 5, height: 5, background: color }} />}
            <span className="min-w-0 truncate">{label}</span>
        </span>
    );
}

void IconRecord;
