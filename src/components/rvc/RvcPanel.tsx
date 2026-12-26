import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { EffIcon } from "@/components/icons";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import type { RvcModel } from "@/core/effects/types";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useAppStore } from "@/state/useAppStore";
import { needsSetup, useSetupStore } from "@/state/useSetupStore";
import { AiSetup } from "./AiSetup";
import { LoadProgress } from "./LoadProgress";
import { VoiceDialog } from "./VoiceDialog";
import { describeError, useRvc } from "./useRvc";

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
            pushToast({ kind: "info", message: "RVC sidecar runs inside the desktop app." });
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
                        ? "RVC sidecar connected (PyTorch inference ready)."
                        : mode === "passthrough"
                          ? "Sidecar connected in passthrough mode (PyTorch stack missing)."
                          : "RVC sidecar responded.",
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
            pushToast({ kind: "info", message: "Interpreter selection requires the desktop app." });
            return;
        }
        const picked = await openDialog({
            title: "Select Python interpreter for RVC sidecar",
            multiple: false,
            directory: false,
            filters: [{ name: "Python", extensions: ["exe", "*"] }],
        }).catch(() => null);
        if (typeof picked === "string" && picked.trim().length > 0) {
            if (isLauncherShim(picked)) {
                pushToast({
                    kind: "error",
                    message:
                        "That python.exe is a Windows Store / Python Manager launcher. Pick a real interpreter, e.g. AppData\\Local\\Programs\\Python\\Python312\\python.exe.",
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
        ? "Desktop app required"
        : !status
          ? statusFailed
              ? "Status unavailable"
              : "Looking for Python…"
          : !status.ready
            ? "Unavailable"
            : caps?.mode === "real"
              ? `Ready · Real RVC${caps.cuda ? ` (CUDA${caps.gpuName ? `: ${caps.gpuName}` : ""})` : caps.directml ? " (DirectML)" : " (CPU)"}`
              : caps?.mode === "passthrough"
                ? "Passthrough (PyTorch not installed)"
                : "Python found · checking PyTorch…";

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
                    <span className="vomic-label">RVC Voice Engine</span>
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
                        {pinging ? "Testing..." : "Test sidecar"}
                    </button>
                    <button
                        type="button"
                        disabled={!isTauri()}
                        onClick={() => setEditing(null)}
                        className="rounded-[var(--vm-radius-pill)] px-3 py-1 text-[var(--vm-accent-ink)] no-drag disabled:opacity-50"
                        style={{ background: "var(--vm-accent)", fontSize: "var(--vm-fs-micro)" }}
                    >
                        Add voice
                    </button>
                </div>
            </div>

            {setup && <AiSetup />}
            {status && !status.ready && status.reason && !setup && (
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    {status.reason}
                </p>
            )}
            {caps?.mode === "passthrough" && caps.reason && (
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    {caps.reason}
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vm-line)] pt-2">
                <div className="min-w-0 flex-1">
                    <div className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                        Python interpreter
                    </div>
                    <div
                        className="truncate text-ink-2"
                        style={{ fontFamily: "var(--vm-font-mono)", fontSize: "var(--vm-fs-micro)" }}
                        title={status?.pythonPath || pythonPath || "Auto-detect"}
                    >
                        {status?.pythonPath || pythonPath || (status ? "No Python found" : "Searching…")}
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
                        Choose python...
                    </button>
                    {pythonPath && (
                        <button
                            type="button"
                            onClick={() => void handleResetPython()}
                            className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line)] px-2.5 py-1 text-ink-3 no-drag"
                            style={{ fontSize: "var(--vm-fs-micro)" }}
                        >
                            Auto
                        </button>
                    )}
                </div>
            </div>

            {progress && <LoadProgress progress={progress} />}

            {models.length === 0 ? (
                <div className="text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                    No voices yet
                </div>
            ) : (
                <div className="flex max-h-[180px] flex-col gap-1.5 overflow-y-auto pr-1">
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
                                                Loaded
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
                                        {isBusy ? "..." : isLoaded ? "Unload" : "Load"}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        aria-label={`Edit ${m.name}`}
                                        onClick={() => setEditing(m)}
                                        className="rounded-[var(--vm-radius-pill)] px-2 py-1 text-ink-2 hover:text-ink no-drag disabled:opacity-50"
                                        style={{ fontSize: "var(--vm-fs-micro)" }}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        aria-label={`Delete ${m.name}`}
                                        onClick={() => void remove(m)}
                                        className="rounded-[var(--vm-radius-pill)] px-2 py-1 text-ink-3 hover:text-[var(--vm-rec)] no-drag disabled:opacity-50"
                                        style={{ fontSize: "var(--vm-fs-micro)" }}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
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
