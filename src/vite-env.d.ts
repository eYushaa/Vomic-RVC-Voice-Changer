/// <reference types="vite/client" />

/**
 * Typings for Vite's `import.meta.env`, augmented with the Vomic-specific
 * variables consumed by the audio engine and the startup sequence.
 */
interface ImportMetaEnv {
    /** Semver injected from package.json at build time (optional). */
    readonly VITE_APP_VERSION?: string;
    /** Host advertised to Tauri's dev server when running on device. */
    readonly TAURI_DEV_HOST?: string;
    readonly DEV: boolean;
    readonly PROD: boolean;
    readonly MODE: string;
    readonly BASE_URL: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
