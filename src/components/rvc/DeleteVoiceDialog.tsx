import { useState } from "react";
import { t } from "@/i18n";
import { Modal } from "@/components/ui";
import type { RvcModel } from "@/core/effects/types";

/** Asks before a voice is deleted. Only Vomic's copy goes, not the file it was added from. */
export function DeleteVoiceDialog({ voice, onClose, onDelete }: {
    voice: RvcModel;
    onClose: () => void;
    /** Settles with false when it failed; the dialog then stays. */
    onDelete: (voice: RvcModel) => Promise<boolean>;
}) {
    const [deleting, setDeleting] = useState(false);
    const close = () => {
        if (!deleting) onClose();
    };
    const confirm = async () => {
        setDeleting(true);
        const deleted = await onDelete(voice);
        setDeleting(false);
        if (deleted) onClose();
    };
    return (
        <Modal
            open
            onClose={close}
            title={t("ai.voice.deleteTitle")}
            width={380}
            footer={
                <>
                    <button type="button" className="px-3 py-1.5 text-ink-2 hover:text-ink no-drag" disabled={deleting} onClick={close}>
                        {t("common.cancel")}
                    </button>
                    <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void confirm()}
                        className="rounded-[var(--vm-radius-control)] px-4 py-1.5 text-white no-drag disabled:opacity-50"
                        style={{ background: "var(--vm-rec)" }}
                    >
                        {deleting ? t("common.deleting") : t("common.delete")}
                    </button>
                </>
            }
        >
            <p className="break-words text-ink" style={{ fontWeight: 600 }}>{voice.name}</p>
            <p className="mt-1 text-ink-2" style={{ fontSize: "var(--vm-fs-desc)" }}>
                {t("ai.voice.deleteHint")}
            </p>
        </Modal>
    );
}
