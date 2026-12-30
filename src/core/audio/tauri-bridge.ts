/**
 * ==========================================================================
 * BACKEND CONTRACT — the interface the Rust/Tauri workstream implements.
 * ==========================================================================
 *
 * Every function below maps to a `#[tauri::command]` in
 * `src-tauri/src/lib.rs` (or a thin wrapper module). Argument names are the
 * camelCase JS keys; Tauri deserialises them into the snake_case Rust params
 * declared in parentheses. Return shapes are given as TS types from
 * `src/core/audio/types.ts` and `src/core/effects/types.ts`.
 *
 * ------------------------------------------------------------------ COMMANDS
 *  list_devices()                        -> DeviceList
 *  start_audio(config)                   -> { ok: boolean }
 *      config: { inputId: string | null; outputId: string | null;
 *                sampleRate: number; bufferFrames: number;
 *                gain: { input: number; output: number } }
 *  stop_audio()                          -> void
 *  set_effect(effectId, chainJson, intensity) -> void
 *      effectId: string; chainJson: string (JSON of ChainModule[]); intensity: number
 *  set_mute(muted)                       -> void
 *  set_monitoring(enabled, volume)       -> void
 *  set_gain(input, output)               -> void
 *  set_noise_filter(enabled, amount)     -> void
 *  start_recording(opts)                 -> RecordingMeta
 *      opts: RecordingOptions
 *  pause_recording()                     -> void
 *  resume_recording()                    -> void
 *  stop_recording()                      -> RecordingMeta
 *  list_recordings()                     -> RecordingMeta[]
 *  delete_recording(id)                  -> void
 *  trim_recording(id, start, end)        -> RecordingMeta
 *      start/end in milliseconds
 *  export_recording(id, format, bitDepth, sampleRate) -> string (new path)
 *  set_output_format(format, bitDepth, sampleRate)    -> void
 *  rvc_find_index(path)                  -> string | null (index next to a checkpoint)
 *  rvc_import_model(path, indexPath, name, icon) -> RvcModel
 *  rvc_update_model(id, indexPath, name, icon)   -> RvcModel
 *  rvc_list_models()                     -> RvcModel[]
 *  rvc_load_model(id)                    -> void   (progress via `vomic://model`)
 *  rvc_unload_model(id)                  -> void
 *  rvc_update_settings(settings)         -> void   (settings: RvcSettings)
 *  rvc_set_enabled(enabled)              -> void
 *  rvc_perf_stats()                      -> PerfStats
 *  rvc_setup_plan()                      -> SetupPlan
 *  rvc_setup_start()                     -> void   (progress: vomic://setup)
 *  rvc_setup_cancel()                    -> void
 *  open_url(url)                         -> void
 *  rvc_hardware()                        -> HardwareInfo
 *  discover_catalog()                    -> DiscoverItem[]
 *  install_pack(id)                      -> void   (progress via `vomic://perf`? no — see below)
 *      NOTE: install progress is pushed on `vomic://model` when the pack carries
 *      AI models; effect-only packs resolve when the command returns.
 *  uninstall_pack(id)                    -> void
 *  check_pack_update(id)                 -> { updateAvailable: boolean; version: string | null }
 *  get_settings()                        -> string (JSON of the settings object)
 *  put_settings(json)                    -> void
 *  pick_directory()                      -> string | null
 *  reveal_in_folder(path)                -> void
 *  global_shortcuts_set(list)            -> void
 *      list: { id: string; accelerator: string }[]
 *  server_status()                       -> ServerStatus
 *  api_publish(current, effects)         -> void   (state for other programs)
 *  api_reply(id, error)                  -> void   (answer to `vomic://api`)
 *  window_minimize() | window_maximize() | window_close() -> void
 *
 * -------------------------------------------------------------------- EVENTS
 *  vomic://analysis   payload: AudioAnalysisSnapshot
 *  vomic://recording  payload: RecordingEvent
 *  vomic://perf       payload: PerfStats
 *  vomic://model      payload: ModelLoadProgress
 *  vomic://devices    payload: DeviceList
 *  vomic://api        payload: ApiRequest
 * ==========================================================================
 */

import type {
    ApiRequest,
    AudioAnalysisSnapshot,
    DeviceList,
    EngineStatusSnapshot,
    HardwareInfo,
    ModelLoadProgress,
    RecordingEvent,
    RecordingMeta,
    RecordingOptions,
    RvcSidecarStatus,
    ServerStatus,
    SetupPlan,
    SetupProgress,
    ShortcutEvent,
    PerfStats,
} from "./types";
import { VOMIC_EVENTS } from "./types";
import type { ChainModule, RvcModel, RvcSettings, VoiceLook } from "@/core/effects/types";

/** True when the bundle is running inside the Tauri webview. */
export const isTauri = (): boolean =>
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Config passed to `start_audio`. */
export interface AudioStartConfig {
    inputId: string | null;
    outputId: string | null;
    sampleRate: number;
    bufferFrames: number;
    gain: { input: number; output: number };
}

export type UnlistenFn = () => void;

/* --------------------------------------------------------- lazy imports */

/**
 * These dynamic imports keep `@tauri-apps/api` out of the browser bundle's
 * critical path and let the fallback engine work under plain `vite dev`.
 */
async function core() {
    return import("@tauri-apps/api/core");
}
async function event() {
    return import("@tauri-apps/api/event");
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    const { invoke } = await core();
    return invoke<T>(command, args);
}

/* ------------------------------------------------------------- commands */

export const bridge = {
    listDevices: (): Promise<DeviceList> => call("list_devices"),

    startAudio: (config: AudioStartConfig): Promise<{ ok: boolean }> =>
        call("start_audio", { config }),

    stopAudio: (): Promise<void> => call("stop_audio"),

    /** Push the active effect chain to the DSP engine. */
    setEffect: (effectId: string, chain: ChainModule[], intensity: number): Promise<void> =>
        call("set_effect", { effectId, chainJson: JSON.stringify(chain), intensity }),

    /** Live-update a single parameter on the active chain without rebuilding it. */
    setEffectParam: (module: string, param: string, value: number): Promise<void> =>
        call("set_effect_param", { module, param, value }),

    /** Live-update global intensity on the active chain without rebuilding it. */
    setEffectIntensity: (intensity: number): Promise<void> =>
        call("set_effect_intensity", { intensity }),

    /** Live-enable or bypass a single module on the active chain. */
    setEffectModuleEnabled: (module: string, enabled: boolean): Promise<void> =>
        call("set_effect_module_enabled", { module, enabled }),

    setMute: (muted: boolean): Promise<void> => call("set_mute", { muted }),

    setMonitoring: (enabled: boolean, volume: number): Promise<void> =>
        call("set_monitoring", { enabled, volume }),

    setGain: (input: number, output: number): Promise<void> =>
        call("set_gain", { input, output }),

    /** Keep only the voice of what the microphone hears; amount 0..1. */
    setNoiseFilter: (enabled: boolean, amount: number): Promise<void> =>
        call("set_noise_filter", { enabled, amount }),

    engineStatus: (): Promise<EngineStatusSnapshot> => call("engine_status"),

    startRecording: (opts: RecordingOptions): Promise<RecordingMeta> =>
        call("start_recording", { opts }),

    pauseRecording: (): Promise<void> => call("pause_recording"),
    resumeRecording: (): Promise<void> => call("resume_recording"),
    stopRecording: (): Promise<RecordingMeta> => call("stop_recording"),

    listRecordings: (): Promise<RecordingMeta[]> => call("list_recordings"),
    deleteRecording: (id: string): Promise<void> => call("delete_recording", { id }),
    trimRecording: (id: string, start: number, end: number): Promise<RecordingMeta> =>
        call("trim_recording", { id, start, end }),
    exportRecording: (
        id: string,
        format: RecordingMeta["format"],
        bitDepth: number,
        sampleRate: number,
        dest?: string | null,
    ): Promise<string> => call("export_recording", { id, format, bitDepth, sampleRate, dest: dest ?? null }),
    /** Raw file bytes of a recording, for in-app playback. */
    readRecordingAudio: (id: string): Promise<ArrayBuffer> => call("read_recording_audio", { id }),
    setOutputFormat: (
        format: RecordingMeta["format"],
        bitDepth: number,
        sampleRate: number,
    ): Promise<void> => call("set_output_format", { format, bitDepth, sampleRate }),

    /** The `.index` lying next to a checkpoint, if it belongs to it. */
    rvcFindIndex: (path: string): Promise<string | null> => call("rvc_find_index", { path }),
    rvcImportModel: (path: string, look: VoiceLook): Promise<RvcModel> =>
        call("rvc_import_model", { path, ...look }),
    rvcUpdateModel: (id: string, look: VoiceLook): Promise<RvcModel> =>
        call("rvc_update_model", { id, ...look }),
    rvcListModels: (): Promise<RvcModel[]> => call("rvc_list_models"),
    rvcLoadModel: (id: string): Promise<void> => call("rvc_load_model", { id }),
    rvcUnloadModel: (id: string): Promise<void> => call("rvc_unload_model", { id }),
    rvcDeleteModel: (id: string): Promise<void> => call("rvc_delete_model", { id }),
    rvcUpdateSettings: (settings: RvcSettings): Promise<void> =>
        call("rvc_update_settings", { settings }),
    rvcPerfStats: (): Promise<PerfStats> => call("rvc_perf_stats"),
    rvcHardware: (): Promise<HardwareInfo> => call("rvc_hardware"),
    /** Instant. With `probe` it also checks PyTorch/CUDA, which takes seconds. */
    rvcSidecarStatus: (probe = false): Promise<RvcSidecarStatus> => call("rvc_sidecar_status", { probe }),
    rvcSetEnabled: (enabled: boolean): Promise<void> => call("rvc_set_enabled", { enabled }),
    rvcPing: (): Promise<RvcSidecarStatus> => call("rvc_ping"),
    rvcSetupPlan: (): Promise<SetupPlan> => call("rvc_setup_plan"),
    /** Installs Python and PyTorch for the AI voice; settles when done. */
    rvcSetupStart: (): Promise<void> => call("rvc_setup_start"),
    rvcSetupCancel: (): Promise<void> => call("rvc_setup_cancel"),

    discoverCatalog: (): Promise<unknown[]> => call("discover_catalog"),
    installPack: (id: string): Promise<void> => call("install_pack", { id }),
    uninstallPack: (id: string): Promise<void> => call("uninstall_pack", { id }),
    checkPackUpdate: (id: string): Promise<{ updateAvailable: boolean; version: string | null }> =>
        call("check_pack_update", { id }),

    getSettings: (): Promise<string> => call("get_settings"),
    putSettings: (json: string): Promise<void> => call("put_settings", { json }),

    pickDirectory: (title: string): Promise<string | null> => call("pick_directory", { title }),
    /** The menu next to the clock. `voice`: whether the AI voice is on, or `null` when there is none to switch. */
    setTray: (texts: { open: string; voice: string; settings: string; quit: string }, voice: boolean | null): Promise<void> =>
        call("set_tray", { texts, voice }),
    revealInFolder: (path: string): Promise<void> => call("reveal_in_folder", { path }),
    openUrl: (url: string): Promise<void> => call("open_url", { url }),
    appPaths: (): Promise<Record<string, string>> => call("app_paths"),

    globalShortcutsSet: (list: { id: string; accelerator: string }[]): Promise<void> =>
        call("global_shortcuts_set", { list }),

    serverStatus: (): Promise<ServerStatus> => call("server_status"),
    /** How things stand, for programs that ask the local server. */
    apiPublish: (current: unknown, effects: unknown): Promise<void> => call("api_publish", { current, effects }),
    /** Answer a `vomic://api` request; `error` is null when it is done. */
    apiReply: (id: number, error: string | null): Promise<void> => call("api_reply", { id, error }),

    windowMinimize: (): Promise<void> => call("window_minimize"),
    windowMaximize: (): Promise<void> => call("window_maximize"),
    windowClose: (): Promise<void> => call("window_close"),
};

/* ------------------------------------------------------------- events */

/**
 * Subscribe to a backend-pushed event. Returns a no-op unsubscribe when not
 * running under Tauri, so callers never need to branch.
 */
export async function subscribe<K extends keyof VomicEventMap>(
    name: K,
    handler: (payload: VomicEventMap[K]) => void,
): Promise<UnlistenFn> {
    if (!isTauri()) return () => { };
    const { listen } = await event();
    return listen(name, (e) => handler(e.payload as VomicEventMap[K]));
}

/** Typed map of event name → payload, used by `subscribe`. */
export interface VomicEventMap {
    [VOMIC_EVENTS.analysis]: AudioAnalysisSnapshot;
    [VOMIC_EVENTS.recording]: RecordingEvent;
    [VOMIC_EVENTS.perf]: PerfStats;
    [VOMIC_EVENTS.model]: ModelLoadProgress;
    [VOMIC_EVENTS.devices]: DeviceList;
    [VOMIC_EVENTS.shortcut]: ShortcutEvent;
    [VOMIC_EVENTS.setup]: SetupProgress;
    [VOMIC_EVENTS.api]: ApiRequest;
    [VOMIC_EVENTS.tray]: "voice" | "settings";
}
