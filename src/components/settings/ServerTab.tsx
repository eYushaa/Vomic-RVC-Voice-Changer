import { useEffect, useState, type ReactNode } from "react";
import { fromEngine, t } from "@/i18n";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import type { ServerStatus } from "@/core/audio/types";
import { Field, Toggle } from "@/components/ui";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";

const PORTS = [1024, 65535];

function newKey(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The local server for other programs: on/off, address, key, port. */
export function ServerTab() {
    const server = useSettingsStore((s) => s.settings.server);
    const patch = useSettingsStore((s) => s.patch);
    const pushToast = useAppStore((s) => s.pushToast);
    const [status, setStatus] = useState<ServerStatus | null>(null);
    const [port, setPort] = useState(String(server.port));

    useEffect(() => {
        if (!isTauri()) return;
        const ask = () => void bridge.serverStatus().then(setStatus, () => undefined);
        ask();
        const id = window.setInterval(ask, 1000);
        return () => window.clearInterval(id);
    }, []);

    const address = `http://127.0.0.1:${server.port}`;
    const copy = (text: string, what: "address" | "key") =>
        void navigator.clipboard.writeText(text).then(
            () => pushToast({ kind: "success", message: t(`server.${what}.copied`) }),
            () => pushToast({ kind: "error", message: t(`server.${what}.failed`) }),
        );
    const commitPort = () => {
        const next = Number(port);
        if (Number.isInteger(next) && next >= PORTS[0] && next <= PORTS[1]) patch({ server: { port: next } });
        else setPort(String(server.port));
    };

    return (
        <>
            <Toggle
                label={t("server.local")}
                checked={server.enabled}
                onChange={(enabled) => patch({ server: { enabled, key: server.key || newKey() } })}
            />
            {server.enabled && status?.problem && (
                <p role="alert" style={{ color: "var(--vm-rec)", fontSize: "var(--vm-fs-desc)" }}>{fromEngine(status.problem)}</p>
            )}
            <Field label={t("server.port")} orientation="inline">
                <input
                    inputMode="numeric"
                    aria-label={t("server.port")}
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    onBlur={commitPort}
                    onKeyDown={(e) => e.key === "Enter" && commitPort()}
                    className="vomic-tech w-24 rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] px-3 py-1.5 text-ink no-drag"
                    style={{ background: "var(--vm-strip)" }}
                />
            </Field>
            {server.enabled && (
                <>
                    <Field label={t("server.address")} orientation="inline">
                        <div className="flex items-center gap-2">
                            <span className="vomic-tech select-text">{address}</span>
                            <Small onClick={() => copy(address, "address")} label={t("server.address.copy")}>{t("common.copy")}</Small>
                        </div>
                    </Field>
                    <Field label={t("server.key")} orientation="inline">
                        <div className="flex items-center gap-2">
                            <span className="vomic-tech">{`${server.key.slice(0, 6)}…`}</span>
                            <Small onClick={() => copy(server.key, "key")} label={t("server.key.copy")}>{t("common.copy")}</Small>
                            <Small onClick={() => patch({ server: { key: newKey() } })}>{t("server.key.new")}</Small>
                        </div>
                    </Field>
                    <div>
                        <Small onClick={() => void bridge.openUrl(`${address}/`).catch(() => undefined)}>{t("server.guide")}</Small>
                    </div>
                </>
            )}
        </>
    );
}

function Small({ onClick, label, children }: { onClick: () => void; label?: string; children: ReactNode }) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onClick}
            className="rounded-[var(--vm-radius-pill)] border border-[var(--vm-line-strong)] px-3 py-1.5 text-ink-2 hover:text-ink no-drag"
            style={{ fontSize: "var(--vm-fs-desc)" }}
        >
            {children}
        </button>
    );
}
