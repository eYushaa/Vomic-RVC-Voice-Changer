import { useEffect, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { EffIcon, IconClose, effectIcons } from "@/components/icons";
import { Field, Modal } from "@/components/ui";
import { bridge } from "@/core/audio/tauri-bridge";
import type { EffectIconName, RvcModel, VoiceLook } from "@/core/effects/types";

const ICONS = Object.keys(effectIcons) as EffectIconName[];
const line = "rounded-[var(--vm-radius-control)] border border-[var(--vm-line-strong)] px-3 no-drag";

/** File name of a path; Vomic's own copies carry the voice's id in front. */
function fileName(path: string): string {
    const name = path.split(/[\\/]/).pop() ?? path;
    const own = name.replace(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-?/, "");
    return own === ".index" ? "Added" : own;
}

async function pickFile(title: string, name: string, extensions: string[]): Promise<string | null> {
    const picked = await openDialog({ title, multiple: false, directory: false, filters: [{ name, extensions }] }).catch(() => null);
    return typeof picked === "string" && picked ? picked : null;
}

function FileRow({ label, path, onChoose, onClear }: {
    label: string;
    path: string | null;
    onChoose: () => void;
    onClear?: () => void;
}) {
    return (
        <Field label={label}>
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    aria-label={`Choose ${label.toLowerCase()}`}
                    title={path ? fileName(path) : undefined}
                    onClick={onChoose}
                    className={`${line} flex h-9 min-w-0 flex-1 items-center justify-between gap-3 text-left`}
                >
                    <span className={`truncate ${path ? "text-ink" : "text-ink-3"}`} style={{ fontSize: "var(--vm-fs-desc)" }}>
                        {path ? fileName(path) : "None"}
                    </span>
                    <span className="shrink-0 text-ink-2" style={{ fontSize: "var(--vm-fs-micro)" }}>
                        Choose
                    </span>
                </button>
                {path && onClear && (
                    <button type="button" className="vomic-iconbtn no-drag" aria-label={`Remove ${label.toLowerCase()}`} onClick={onClear}>
                        <IconClose width={14} height={14} />
                    </button>
                )}
            </div>
        </Field>
    );
}

export interface VoiceDialogProps {
    /** The voice to change, or null to add one. */
    voice: RvcModel | null;
    onClose: () => void;
    /** Settles with false when it failed; the dialog then stays as it is. */
    onSave: (look: VoiceLook, modelPath: string | null) => Promise<boolean>;
}

/** Files, name and icon of an AI voice: to add one, or to change it later. */
export function VoiceDialog({ voice, onClose, onSave }: VoiceDialogProps) {
    const [modelPath, setModelPath] = useState<string | null>(null);
    const [indexPath, setIndexPath] = useState(voice?.indexPath ?? null);
    const [name, setName] = useState(voice?.name ?? "");
    const [icon, setIcon] = useState<EffectIconName>(voice?.icon ?? "circuit");
    const [saving, setSaving] = useState(false);
    // What was typed or chosen by hand is not replaced by what a file suggests.
    const typed = useRef(false);
    const chosen = useRef(false);
    const wanted = useRef<string | null>(null);
    useEffect(() => () => void (wanted.current = null), []);

    const ready = !saving && name.trim() !== "" && (voice !== null || modelPath !== null);

    const chooseModel = async () => {
        const path = await pickFile("Choose model", "RVC model", ["pth", "pt", "bin"]);
        if (!path) return;
        wanted.current = path;
        setModelPath(path);
        if (!typed.current) setName(fileName(path).replace(/\.[^.]+$/, "").slice(0, 60));
        if (chosen.current) return;
        setIndexPath(null);
        const found = await bridge.rvcFindIndex(path).catch(() => null);
        if (wanted.current === path && !chosen.current) setIndexPath(found);
    };
    const chooseIndex = async () => {
        const path = await pickFile("Choose index", "RVC index", ["index"]);
        if (!path) return;
        chosen.current = true;
        setIndexPath(path);
    };
    const close = () => {
        if (!saving) onClose();
    };
    const save = async () => {
        if (!ready) return;
        setSaving(true);
        const saved = await onSave({ name: name.trim(), icon, indexPath }, modelPath);
        setSaving(false);
        if (saved) onClose();
    };

    return (
        <Modal
            open
            onClose={close}
            title={voice ? "Edit voice" : "Add voice"}
            footer={
                <>
                    <button type="button" className="px-3 py-1.5 text-ink-2 hover:text-ink no-drag" disabled={saving} onClick={close}>
                        Cancel
                    </button>
                    <button
                        type="submit"
                        form="voice-form"
                        disabled={!ready}
                        className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-[var(--vm-accent-ink)] no-drag disabled:opacity-50"
                        style={{ background: "var(--vm-accent)" }}
                    >
                        {voice ? (saving ? "Saving…" : "Save") : saving ? "Adding…" : "Add"}
                    </button>
                </>
            }
        >
            <form
                id="voice-form"
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                }}
            >
                {!voice && <FileRow label="Model" path={modelPath} onChoose={() => void chooseModel()} />}
                <FileRow
                    label="Index"
                    path={indexPath}
                    onChoose={() => void chooseIndex()}
                    onClear={() => {
                        chosen.current = true;
                        setIndexPath(null);
                    }}
                />
                <Field label="Name">
                    <input
                        aria-label="Name"
                        value={name}
                        maxLength={60}
                        spellCheck={false}
                        onChange={(e) => {
                            typed.current = true;
                            setName(e.target.value);
                        }}
                        className={`${line} h-9 bg-transparent text-ink outline-none focus:border-[var(--vm-accent)]`}
                        style={{ fontSize: "var(--vm-fs-desc)" }}
                    />
                </Field>
                <Field label="Icon">
                    <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Icon">
                        {ICONS.map((key) => {
                            const selected = key === icon;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    aria-label={key}
                                    onClick={() => setIcon(key)}
                                    className="flex h-10 items-center justify-center rounded-[var(--vm-radius-control)] border no-drag transition-colors"
                                    style={{
                                        borderColor: selected ? "var(--vm-accent)" : "var(--vm-line)",
                                        background: selected ? "var(--vm-accent)" : "transparent",
                                        color: selected ? "var(--vm-accent-ink)" : "var(--vm-ink-2)",
                                    }}
                                >
                                    <EffIcon name={key} width={18} height={18} />
                                </button>
                            );
                        })}
                    </div>
                </Field>
            </form>
        </Modal>
    );
}
