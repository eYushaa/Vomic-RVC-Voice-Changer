import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { soundName, t, textFor } from "@/i18n";
import type { EffectDefinition } from "@/core/effects/types";
import { resolveEffectChain } from "@/core/effects/resolve";
import { Slider, Segmented } from "@/components/ui";
import { readableInk, themeAccent } from "@/design/colors";
import { useResolvedTheme } from "@/hooks/useTheme";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { glide } from "@/design/glide";
import { spring } from "@/design/motion";
import { useMoves } from "@/design/moves";
import { IconChevron } from "@/components/icons";

export interface EffectInfoProps {
    effect: EffectDefinition;
}

/**
 * The contextual panel beneath the microphone: large spaced name, muted
 * description, a live intensity slider and an "Advanced" disclosure that
 * updates every module and parameter in real time without mutating the catalog.
 */
export function EffectInfo({ effect }: EffectInfoProps) {
    const resolvedTheme = useResolvedTheme();
    const accent = themeAccent(effect.accent, resolvedTheme);
    const ink = readableInk(accent);

    const storedIntensity = useAppStore((s) => s.effectIntensity[effect.id]);
    const paramOverrides = useAppStore((s) => s.effectParams[effect.id]);
    const moduleOverrides = useAppStore((s) => s.effectModules[effect.id]);
    const setEffectIntensity = useAppStore((s) => s.setEffectIntensity);
    const setEffectParam = useAppStore((s) => s.setEffectParam);
    const setEffectModuleEnabled = useAppStore((s) => s.setEffectModuleEnabled);
    const resetEffectOverrides = useAppStore((s) => s.resetEffectOverrides);
    const pushToast = useAppStore((s) => s.pushToast);
    const intensity = storedIntensity ?? effect.intensity;

    const [advanced, setAdvanced] = useState(false);
    const lively = useMoves("pages");

    const hasOverrides =
        storedIntensity !== undefined ||
        (paramOverrides !== undefined && Object.keys(paramOverrides).length > 0) ||
        (moduleOverrides !== undefined && Object.keys(moduleOverrides).length > 0);

    const handleIntensityChange = (value: number) => {
        setEffectIntensity(effect.id, value);
        if (isTauri()) {
            void bridge
                .setEffectIntensity(value)
                .catch(() => pushToast({ kind: "error", message: t("effects.failed.intensity") }));
        }
    };

    const handleParamChange = (moduleId: string, paramId: string, value: number) => {
        setEffectParam(effect.id, moduleId, paramId, value);
        if (isTauri()) {
            void bridge.setEffectParam(moduleId, paramId, value).catch(() => undefined);
        }
    };

    const handleModuleToggle = (moduleId: string, nextEnabled: boolean) => {
        setEffectModuleEnabled(effect.id, moduleId, nextEnabled);
        if (isTauri()) {
            void bridge.setEffectModuleEnabled(moduleId, nextEnabled).catch(() => undefined);
        }
    };

    const handleReset = () => {
        resetEffectOverrides(effect.id);
        if (isTauri()) {
            const cleanChain = resolveEffectChain(effect);
            void bridge
                .setEffect(effect.id, cleanChain, effect.intensity)
                .catch(() => pushToast({ kind: "error", message: t("effects.failed.reset") }));
        }
    };

    return (
        <div className="relative flex flex-col gap-3">
            <div data-glide="" className="flex flex-col gap-0.5">
                <h2
                    className="vomic-display"
                    style={{ color: "var(--vm-ink)", fontWeight: 600 }}
                >
                    {effect.name}
                </h2>
                <p className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)", maxWidth: "52ch" }}>
                    {effect.description}
                </p>
            </div>

            {effect.chain.length > 0 && (
                <>
                <div data-glide="" className="max-w-[360px]">
                    <Slider
                        label={t("effects.intensity")}
                        value={intensity}
                        min={0}
                        max={1}
                        step={0.01}
                        digits={0}
                        unit="%"
                        onChange={handleIntensityChange}
                        aria-label={t("effects.intensity.of", { name: effect.name })}
                    />
                </div>

                <div data-glide="" className="flex items-center gap-3">
                    <button
                        type="button"
                        className="flex w-fit items-center gap-1.5 text-ink-3 hover:text-ink-2 no-drag"
                        style={{ fontSize: "var(--vm-fs-micro)", letterSpacing: "var(--vm-track-label)", transitionDuration: "var(--vm-dur-quick)" }}
                        onClick={() => glide(() => setAdvanced((a) => !a))}
                        aria-expanded={advanced}
                    >
                        <motion.span animate={{ rotate: advanced ? 0 : -90 }} transition={spring.hover}>
                            <IconChevron width={12} height={12} />
                        </motion.span>
                        {t("effects.advanced")}
                    </button>

                    {hasOverrides && (
                        <button
                            type="button"
                            aria-label={t("effects.reset.label")}
                            onClick={handleReset}
                            className="text-ink-3 hover:text-ink no-drag"
                            style={{
                                fontSize: "var(--vm-fs-micro)",
                                letterSpacing: "var(--vm-track-label)",
                                transitionDuration: "var(--vm-dur-quick)",
                            }}
                        >
                            {t("effects.reset")}
                        </button>
                    )}
                </div>

                {/* Its room is there at once and the rest glides; it only fades. */}
                <AnimatePresence initial={false} mode="popLayout">
                    {advanced && (
                        <motion.div
                            data-glide=""
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1, transition: { duration: lively ? 0.26 : 0, delay: lively ? 0.1 : 0 } }}
                            exit={{ opacity: 0, transition: { duration: lively ? 0.1 : 0 } }}
                        >
                            <div className="flex max-h-[min(300px,38vh)] flex-col gap-4 overflow-y-auto pe-2 pt-1">
                                {effect.chain.map((module) => {
                                    const modEnabled = moduleOverrides?.[module.id] ?? module.enabled;
                                    return (
                                        <div
                                            key={module.id}
                                            className="flex flex-col gap-2"
                                            style={{ opacity: modEnabled ? 1 : 0.48 }}
                                        >
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={modEnabled}
                                                aria-label={t("effects.toggle", { name: soundName(module.label) })}
                                                onClick={() => handleModuleToggle(module.id, !modEnabled)}
                                                className="flex w-fit items-center gap-2 no-drag"
                                            >
                                                <span
                                                    className="block rounded-full transition-colors"
                                                    style={{
                                                        width: 6,
                                                        height: 6,
                                                        background: modEnabled ? accent : "var(--vm-ink-3)",
                                                    }}
                                                />
                                                <span
                                                    className="vomic-label"
                                                    style={{ color: "var(--vm-ink-2)", letterSpacing: "var(--vm-track-label)" }}
                                                >
                                                    {soundName(module.label)}
                                                </span>
                                            </button>
                                            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                                                {module.params.map((p) => {
                                                    const currentVal = paramOverrides?.[`${module.id}.${p.id}`] ?? p.value;
                                                    return p.options ? (
                                                        <Segmented
                                                            key={p.id}
                                                            label={soundName(p.label)}
                                                            size="sm"
                                                            value={currentVal}
                                                            disabled={!modEnabled}
                                                            options={p.options}
                                                            onChange={(v) => handleParamChange(module.id, p.id, v)}
                                                        />
                                                    ) : (
                                                        <Slider
                                                            key={p.id}
                                                            label={soundName(p.label)}
                                                            unit={p.unit}
                                                            value={currentVal}
                                                            min={p.min}
                                                            max={p.max}
                                                            step={p.step}
                                                            digits={p.step < 0.1 ? 2 : 1}
                                                            disabled={!modEnabled}
                                                            onChange={(v) => handleParamChange(module.id, p.id, v)}
                                                            aria-label={`${soundName(module.label)} ${soundName(p.label)}`}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
                </>
            )}

            {/* Accent chip showing the resolved ink pairing for this theme. */}
            <div data-glide="" className="mt-1 flex items-center gap-2">
                <span
                    className="inline-flex items-center rounded-[var(--vm-radius-pill)] px-2 py-0.5"
                    style={{ background: accent, color: ink, fontSize: "var(--vm-fs-micro)" }}
                >
                    {textFor(`effects.${effect.category}`) ?? effect.category}
                </span>
                <span className="vomic-tech" style={{ opacity: 0.6 }}>
                    w {effect.width.toFixed(2)}
                </span>
            </div>
        </div>
    );
}
