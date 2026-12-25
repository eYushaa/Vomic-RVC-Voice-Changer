import "@testing-library/jest-dom/vitest";

/**
 * jsdom lacks a few browser APIs the app touches. Provide minimal, harmless
 * shims so component tests can mount without exploding.
 */

if (typeof window !== "undefined") {
    if (!window.matchMedia) {
        window.matchMedia = ((query: string) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => false,
        })) as unknown as typeof window.matchMedia;
    }

    if (!window.ResizeObserver) {
        window.ResizeObserver = class {
            observe() { }
            unobserve() { }
            disconnect() { }
        } as unknown as typeof ResizeObserver;
    }

    if (!window.requestAnimationFrame) {
        window.requestAnimationFrame = ((cb: FrameRequestCallback) =>
            setTimeout(() => cb(performance.now()), 16) as unknown as number) as typeof window.requestAnimationFrame;
        window.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof window.cancelAnimationFrame;
    }
}
