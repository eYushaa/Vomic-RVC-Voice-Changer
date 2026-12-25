import type { EffectDefinition } from "@/core/effects/types";
import type { CategoryFilter } from "@/state/useAppStore";

/**
 * Pure selection-width logic, extracted so it can be unit-tested without a DOM.
 *
 * The selected strip always expands to (nearly) the full track; every other
 * strip keeps its resting `effect.width`. This is the single rule that produces
 * the signature asymmetric silhouette with one expanded row.
 */
export const SELECTED_FRACTION = 0.97;

export function stripWidthFraction(effect: EffectDefinition, isActive: boolean): number {
    return isActive ? SELECTED_FRACTION : effect.width;
}

/** The active strip's fraction is always the largest in the list. */
export function isWidest(effect: EffectDefinition, effects: EffectDefinition[], activeId: string | null): boolean {
    const active = effects.find((e) => e.id === activeId);
    if (!active) return false;
    const maxResting = effects
        .filter((e) => e.id !== activeId)
        .reduce((m, e) => Math.max(m, e.width), 0);
    return stripWidthFraction(effect, effect.id === activeId) >= maxResting;
}

/** Apply the category filter, search query and favourites to a list. */
export function filterEffects(
    effects: EffectDefinition[],
    filter: CategoryFilter,
    query: string,
    favorites: string[] = [],
    installedPacks: string[] = [],
): EffectDefinition[] {
    const q = query.trim().toLowerCase();
    return effects.filter((e) => {
        if (filter === "favorites") {
            if (!favorites.includes(e.id)) return false;
        } else if (filter === "downloaded") {
            if (!installedPacks.includes(e.id)) return false;
        } else if (filter !== "all" && e.category !== filter) {
            return false;
        }
        if (q) {
            const haystack = `${e.name} ${e.description} ${e.blurb ?? ""} ${e.category}`.toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    });
}
