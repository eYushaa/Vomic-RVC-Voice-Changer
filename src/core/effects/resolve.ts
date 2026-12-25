import type { ChainModule, CustomPreset, EffectDefinition } from "./types";
import { allEffects, getEffect } from "./catalog";
import { useLibraryStore } from "@/state/useLibraryStore";

/** Map a user-created preset onto an EffectDefinition shape for the effects view. */
export function presetToEffect(preset: CustomPreset, index: number): EffectDefinition {
    return {
        id: preset.id,
        name: preset.name,
        description: preset.description,
        blurb: preset.description,
        category: "custom",
        accent: preset.accent,
        width: preset.width,
        icon: preset.icon,
        index,
        chain: preset.chain,
        intensity: preset.intensity,
    };
}

/**
 * Look up an effect by id across both the built-in catalog and Voice Lab
 * custom presets, without mutating either source.
 */
export function resolveEffectDefinition(id: string | null): EffectDefinition | null {
    if (!id) return null;
    const builtin = getEffect(id);
    if (builtin) return builtin;
    const presets = useLibraryStore.getState().presets;
    const idx = presets.findIndex((p) => p.id === id);
    return idx >= 0 ? presetToEffect(presets[idx], allEffects.length + idx + 1) : null;
}

/**
 * Clone an effect's DSP chain with per-effect parameter and module-enable
 * overrides folded in, leaving the catalog definition untouched.
 */
export function resolveEffectChain(
    effect: EffectDefinition,
    paramOverrides?: Record<string, number>,
    moduleOverrides?: Record<string, boolean>,
): ChainModule[] {
    return effect.chain.map((module) => ({
        ...module,
        enabled: moduleOverrides?.[module.id] ?? module.enabled,
        params: module.params.map((p) => ({
            ...p,
            value: paramOverrides?.[`${module.id}.${p.id}`] ?? p.value,
        })),
    }));
}
