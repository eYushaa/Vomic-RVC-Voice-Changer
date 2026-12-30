import type { Transition, Variants } from "motion/react";

/** 1 where text runs to the right, -1 where it runs to the left. In CSS: `--vm-way`. */
export const way = (): number => (document.documentElement.dir === "rtl" ? -1 : 1);

/**
 * Centralised motion vocabulary.
 *
 * Every animated surface pulls from here so the whole instrument moves with one
 * personality: springs that swing past their goal and settle.
 * Durations come from CSS timing tokens for the DOM-driven parts and from
 * these springs for the layout-driven parts (the strips).
 */

export const spring = {
    /** Selection and resizing: shoots out and swings back. */
    select: {
        type: "spring",
        stiffness: 340,
        damping: 19,
        mass: 0.9,
    } satisfies Transition,

    /** Hover nudges — 150-220ms feel, nearly critically damped. */
    hover: {
        type: "spring",
        stiffness: 520,
        damping: 22,
        mass: 0.6,
    } satisfies Transition,

    /** Coordinated neighbour motion. Softer so it reads as a ripple. */
    neighbor: {
        type: "spring",
        stiffness: 260,
        damping: 32,
        mass: 0.9,
    } satisfies Transition,

    /** Entry animations for lists and panels. */
    enter: {
        type: "spring",
        stiffness: 300,
        damping: 20,
        mass: 0.8,
    } satisfies Transition,
} as const;

export const durations = {
    quick: 0.11,
    hover: 0.18,
    select: 0.44,
    color: 0.38,
    slow: 0.72,
    splash: 0.98,
} as const;

/* ---- Reusable variants --------------------------------------------------- */

export const fadeRise: Variants = {
    hidden: { opacity: 0, y: 26, scale: 0.97 },
    show: { opacity: 1, y: 0, scale: 1, transition: spring.enter },
    exit: { opacity: 0, y: -6, transition: { duration: durations.hover } },
};

export const staggerParent = (stagger = 0.028, delayChildren = 0): Variants => ({
    hidden: {},
    show: {
        transition: { staggerChildren: stagger, delayChildren },
    },
});

/** Horizontal entrance used for the effect strips on first paint. */
export const stripEntrance = (index: number): Variants => ({
    hidden: { opacity: 0, scaleX: 0.5, x: -70 * way() },
    show: {
        opacity: 1,
        scaleX: 1,
        x: 0,
        transition: {
            ...spring.enter,
            delay: 0.05 + Math.min(index, 14) * 0.032,
        },
    },
});

/** Switching pages: `custom` is the side the next one comes from, -1 or 1; 0 without motion. */
export const viewTransition: Variants = {
    hidden: (side: number) => (side === 0 ? {} : { opacity: 0, x: 90 * side * way() }),
    show: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 280, damping: 25, opacity: { duration: 0.18 } } },
    exit: (side: number) => (side === 0 ? { transition: { duration: 0 } } : { opacity: 0, x: -50 * side * way(), transition: { duration: 0.09, ease: "easeIn" } }),
};

export const overlayTransition: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { duration: durations.hover } },
    exit: { opacity: 0, transition: { duration: durations.hover } },
};
