import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { useSettingsStore } from "@/state/useSettingsStore";

export interface NoiseFilterState {
    on: boolean;
    /** 0 = nothing is removed, 1 = as much as possible. */
    amount: number;
}

/** The microphone's noise filter: one setting, shown in more than one place. */
export function useNoiseFilter(): NoiseFilterState {
    const on = useSettingsStore((s) => s.settings.audio.noiseFilter);
    const amount = useSettingsStore((s) => s.settings.audio.noiseFilterAmount);
    return { on, amount };
}

/** Store it and apply it to the running microphone. */
export function setNoiseFilter({ on, amount }: Partial<NoiseFilterState>): void {
    const store = useSettingsStore.getState();
    const { noiseFilter, noiseFilterAmount } = store.settings.audio;
    const next = { noiseFilter: on ?? noiseFilter, noiseFilterAmount: amount ?? noiseFilterAmount };
    store.patch({ audio: next });
    if (isTauri()) void bridge.setNoiseFilter(next.noiseFilter, next.noiseFilterAmount).catch(() => undefined);
}

/** What the filter's choice button offers. "Light" leaves noise 12 dB quieter. */
export const NOISE_CHOICES = [
    { value: "off", label: "Off", title: "The microphone as it is" },
    { value: "light", label: "Light", title: "Noise becomes much quieter, the voice stays untouched" },
    { value: "full", label: "Full", title: "Only the voice is left" },
] as const;
export type NoiseChoice = (typeof NOISE_CHOICES)[number]["value"];

const LIGHT = 0.3;

export function noiseChoice({ on, amount }: NoiseFilterState): NoiseChoice {
    if (!on) return "off";
    return amount < 0.65 ? "light" : "full";
}

export function chooseNoise(choice: NoiseChoice): void {
    setNoiseFilter(choice === "off" ? { on: false } : { on: true, amount: choice === "light" ? LIGHT : 1 });
}
