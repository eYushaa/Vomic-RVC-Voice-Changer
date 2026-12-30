import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { Segmented } from "@/components/ui";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import type { F0Method } from "@/core/effects/types";
import { useSettingsStore } from "@/state/useSettingsStore";
import { chunkSettings, updateRvcSettings } from "./useRvc";

/** `needs`: the Python package; without it the method is not on offer. */
const METHODS: { value: F0Method; label: string; title: string; needs?: string }[] = [
    { value: "rmvpe", label: "RMVPE", get title() { return t("ai.f0.rmvpe"); } },
    { value: "fcpe", label: "FCPE", get title() { return t("ai.f0.fcpe"); }, needs: "torchfcpe" },
    { value: "harvest", label: "Harvest", get title() { return t("ai.f0.harvest"); }, needs: "pyworld" },
    { value: "crepe", label: "CREPE", get title() { return t("ai.f0.crepe"); }, needs: "torchcrepe" },
];

/** How the pitch (F0) of the speaker is measured. */
export function F0Choice() {
    const f0Method = useSettingsStore((s) => s.settings.ai.rvc.f0Method);
    const chunkMs = useSettingsStore((s) => s.settings.ai.rvc.chunkMs);
    // Until the answer is there, the two that are rarely installed are not on offer.
    const [installed, setInstalled] = useState<string[]>(["rmvpe", "fcpe"]);

    useEffect(() => {
        if (!isTauri()) return;
        let alive = true;
        // Starts Python and takes seconds, but only once while the app runs.
        void bridge
            .rvcSidecarStatus(true)
            .then(({ capabilities }) => alive && capabilities?.f0Methods && setInstalled(capabilities.f0Methods))
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);

    const choose = (method: F0Method) => {
        // Harvest and CREPE cannot keep up with short chunks.
        const slow = method === "harvest" || method === "crepe";
        updateRvcSettings({ ...(slow && chunkMs < 80 ? chunkSettings(80) : {}), f0Method: method });
    };
    return (
        <Segmented
            label={t("ai.f0")}
            size="sm"
            value={f0Method}
            onChange={choose}
            options={METHODS.map(({ needs, ...option }) => {
                const missing = needs !== undefined && !installed.includes(option.value);
                return missing ? { ...option, disabled: true, title: t("ai.f0.needs", { name: needs }) } : option;
            })}
        />
    );
}
