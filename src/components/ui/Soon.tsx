import { t } from "@/i18n";
import { IconLock } from "@/components/icons";

/** Marks a choice that is there but does nothing yet. */
export function Soon() {
    return (
        <span
            className="inline-flex items-center gap-1 whitespace-nowrap text-ink-3"
            style={{ fontSize: "var(--vm-fs-micro)" }}
        >
            <IconLock width={11} height={11} /> {t("common.soon")}
        </span>
    );
}
