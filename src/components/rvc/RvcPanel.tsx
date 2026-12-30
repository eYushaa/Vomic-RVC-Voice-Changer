import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { fromEngine, t } from "@/i18n";
import { EffIcon } from "@/components/icons";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import type { RvcModel } from "@/core/effects/types";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useAppStore } from "@/state/useAppStore";
import { needsSetup, useSetupStore } from "@/state/useSetupStore";
import { AiSetup } from "./AiSetup";
import { DeleteVoiceDialog } from "./DeleteVoiceDialog";
import { LoadProgress } from "./LoadProgress";
import { VoiceDialog } from "./VoiceDialog";
import { describeError } from "@/lib/errors";
import { useRvc } from "./useRvc";

/** Windows Store / Python install-manager `python.exe` launchers live under `WindowsApps`. */
function isLauncherShim(path: string): boolean {
    return path.replace(/\//g, "\\").toLowerCase().includes("\\windowsapps\\");
}

/** RVC models, sidecar state and Python interpreter, for Settings. */
export function RvcPanel() {
    const pythonPath = useSettingsStore((s) => s.settings.ai.pythonPath);
    const patch = useSettingsStore((s) => s.patch);
    const pushToast = useAppStore((s) => s.pushToast);
    const {
        models, status, setStatus, statusFailed, busyId, progress, inferenceMs,
        refresh, load, unload, remove, saveVoice,
    } = useRvc();
    const [pinging, setPinging] = useState(false);
    // The voice being changed, null to add one, undefined while the dialog is closed.
    const [editing, setEditing] = useState<RvcModel | null>();
    const [deleting, setDeleting] = useState<RvcModel>();
    const setup = useSetupStore(needsSetup);

    // The path shows at once; PyTorch and CUDA are checked behind it.
    const unchecked = status !== null && status.ready && !status.capabilities;
    useEffect(() => {
        if (!unchecked) return;
        let active = true;
        void bridge
            .rvcSidecarStatus(true)
            .then((next) => active && setStatus(next))
            .catch(() => undefined);
        return () => {
            active = false;
        };
        // Once per interpreter: a check without a result must not repeat forever.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unchecked, status?.pythonPath]);

    const handlePing = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: t("rvc.desktop") });
            return;
        }
        setPinging(true);
        try {
            await useSettingsStore.getState().save();
            const rep = await bridge.rvcPing();
            setStatus(rep);
            const mode = rep.capabilities?.mode;
            pushToast({
                kind: "success",
                message:
                    mode === "real"
                        ? t("rvc.test.real")
                        : mode === "passthrough"
                          ? t("rvc.test.passthrough")
                          : t("rvc.test.answered"),
            });
        } catch (err) {
            pushToast({
                kind: "error",
                message: describeError(err),
            });
            void refresh();
        } finally {
            setPinging(false);
        }
    };

    const handleBrowsePython = async () => {
        if (!isTauri()) {
            pushToast({ kind: "info", message: t("rvc.python.desktop") });
            return;
        }
        const picked = await openDialog({
            title: t("rvc.python.select"),
            multiple: false,
            directory: false,
            filters: [{ name: "Python", extensions: ["exe", "*"] }],
        }).catch(() => null);
        if (typeof picked === "string" && picked.trim().length > 0) {
            if (isLauncherShim(picked)) {
                pushToast({
                    kind: "error",
                    message:
                        t("rvc.python.launcher"),
                });
                return;
            }
            patch({ ai: { pythonPath: picked } });
            await useSettingsStore.getState().save();
            await refresh();
        }
    };

    const handleResetPython = async () => {
        patch({ ai: { pythonPath: null } });
        await useSettingsStore.getState().save();
        await refresh();
    };

    const caps = status?.capabilities;
    const statusLabel = !isTauri()
        ? t("rvc.status.desktop")
        : !status
          ? statusFailed
              ? t("rvc.status.unknown")
              : t("rvc.status.looking")
          : !status.ready
            ? t("rvc.status.unavailable")
            : caps?.mode === "real"
              ? t("rvc.status.ready", { device: caps.cuda ? `CUDA${caps.gpuName ? `: ${caps.gpuName}` : ""}` : caps.directml ? "DirectML" : "CPU" })
              : caps?.mode === "passthrough"
                ? t("rvc.status.passthrough")
                : t("rvc.status.checking");

    const statusTone =
        status?.ready && caps?.mode === "real"
            ? "#2E9E6B"
            : status?.ready
              ? "#C88A2E"
              : "var(--vm-ink-3)";

    return (
        <div
            className="flex flex-col gap-3 rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-3"
            style={{ background: "var(--vm-strip)" }}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <span
                        className="inline-block rounded-full"
                        style={{ width: 8, height: 8, background: statusTone }}
                    />
                    <span className="vomic-label">{t("rvc.title")}</span>
                    <span className="text-ink-2" style={{ fontSize: "var(--vm-fs-micro)" }}>
                        {statusLabel}
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    {inferenceMs != null && Number.isFinite(inferenceMs) && (
                        <span className="vomic-tech" style={{ fontSize: "var(--vm-fs-micro)" }}>
                            {inferenceMs.toFixed(1)} ms
                        </span>
                    )}
                    <button
                        type="button"
                        disabled={pinging || !isTauri()}
                        onClick={() => void handlePing()}
                        className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-2.5 py-1 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                        style={{ fontSize: "var(--vm-fs-micro)" }}
                    >
                        {pinging ? t("rvc.testing") : t("rvc.test")}
                    </button>
                    <button
                        type="button"
                        disabled={!isTauri()}
                        onClick={() => setEditing(null)}
                        className="rounded-[var(--vm-radius-pill)] px-3 py-1 text-[var(--vm-accent-ink)] no-drag disabled:opacity-50"
                        style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-micro)" }}
                    >
                        {t("ai.voice.addTitle")}
                    </button>
                </div>
            </div>

            {setup && <AiSetup />}
            {status && !status.ready && status.reason && !setup && (
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    {fromEngine(status.reason)}
                </p>
            )}
            {caps?.mode === "passthrough" && caps.reason && (
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    {fromEngine(caps.reason)}
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vm-line)] pt-2">
                <div className="min-w-0 flex-1">
                    <div className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                        {t("rvc.python")}
                    </div>
                    <div
                        className="truncate text-ink-2"
                        style={{ fontFamily: "var(--vm-font-mono)", fontSize: "var(--vm-fs-micro)" }}
                        title={status?.pythonPath || pythonPath || t("rvc.python.auto")}
                    >
                        {status?.pythonPath || pythonPath || (status ? t("rvc.python.none") : t("rvc.python.searching"))}
                    </div>
                </div>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => void handleBrowsePython()}
                        disabled={!isTauri()}
                        className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-2.5 py-1 text-ink-2 no-drag disabled:opacity-50"
                        style={{ fontSize: "var(--vm-fs-micro)" }}
                    >
                        {t("rvc.python.choose")}
                    </button>
                    {pythonPath && (
                        <button
                            type="button"
                            onClick={() => void handleResetPython()}
                            className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line)] px-2.5 py-1 text-ink-3 no-drag"
                            style={{ fontSize: "var(--vm-fs-micro)" }}
                        >
                            {t("common.auto")}
                        </button>
                    )}
                </div>
            </div>

            {progress && <LoadProgress progress={progress} />}

            {models.length === 0 ? (
                <div className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    {t("ai.voice.none")}
                </div>
            ) : (
                <div className="flex max-h-[180px] flex-col gap-1.5 overflow-y-auto pe-1">
                    {models.map((m) => {
                        const isLoaded = m.loaded;
                        const isBusy = busyId === m.id;
                        return (
                            <div
                                key={m.id}
                                className="flex items-center justify-between gap-2 rounded-[var(--vm-radius-small)] border border-[var(--vm-line)] px-2.5 py-1.5"
                                style={{ background: "var(--vm-canvas)" }}
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <EffIcon name={m.icon} width={14} height={14} className="shrink-0 text-ink-2" />
                                        <span className="truncate font-medium text-ink" style={{ fontSize: "var(--vm-fs-desc)" }}>
                                            {m.name}
                                        </span>
                                        {isLoaded && (
                                            <span
                                                className="rounded-[var(--vm-radius-pill)] px-1.5 py-0.5"
                                                style={{ fontSize: "var(--vm-fs-micro)", background: "var(--vm-accent)", color: "var(--vm-accent-ink)" }}
                                            >
                                                {t("ai.voice.loaded")}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                                        {m.format} · {(m.sampleRate / 1000).toFixed(0)}k{m.indexPath ? " · .index" : ""}
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void (m.loaded ? unload(m) : load(m))}
                                        className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-2.5 py-1 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                                        style={{ fontSize: "var(--vm-fs-micro)" }}
                                    >
                                        {isBusy ? "..." : isLoaded ? t("ai.voice.unload") : t("ai.voice.load")}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        aria-label={t("ai.voice.edit", { name: m.name })}
                                        onClick={() => setEditing(m)}
                                        className="rounded-[var(--vm-radius-pill)] px-2 py-1 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                                        style={{ fontSize: "var(--vm-fs-micro)" }}
                                    >
                                        {t("common.edit")}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        aria-label={t("ai.voice.delete", { name: m.name })}
                                        onClick={() => setDeleting(m)}
                                        className="rounded-[var(--vm-radius-pill)] px-2 py-1 text-ink-3 hover:text-[var(--vm-rec)] no-drag disabled:opacity-50"
                                        style={{ fontSize: "var(--vm-fs-micro)" }}
                                    >
                                        {t("common.delete")}
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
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
        </div>
    );
}
