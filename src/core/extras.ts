import type { ComponentType } from "react";

/** What `src/private/` may add. That folder is not in the public source. */
export interface Extras {
    /** Drawn above everything, on every view. */
    Overlay?: ComponentType;
    /** One more settings tab. */
    settings?: { label: string; View: ComponentType };
}

const found = import.meta.glob<{ default: Extras }>("../private/index.ts", { eager: true });

export const extras: Extras = Object.values(found)[0]?.default ?? {};
