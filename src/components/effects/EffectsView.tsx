import { useEffect } from "react";
import { t } from "@/i18n";
import { EffectList } from "./EffectList";
import { NoiseFilterCard } from "./NoiseFilterCard";
import { SideLayout } from "./SideLayout";
import { EffectInfo } from "./EffectInfo";
import { Microphone } from "@/components/microphone/Microphone";
import { AmbientField } from "@/components/microphone/AmbientField";
import { RecordingBars } from "@/components/microphone/RecordingBars";
import { RecordingRings } from "@/components/microphone/RecordingRings";
import { StageControls, StageTake } from "@/components/microphone/StageTake";
import { AiVoiceCard } from "@/components/rvc/AiVoiceCard";
import { getEffect } from "@/core/effects/catalog";
import { resolveEffectDefinition } from "@/core/effects/resolve";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useAudioController } from "@/core/audio/useAudioController";

/**
 * The default view: asymmetric strip collection on the left (~45%), the
 * microphone centrepiece on the right (~55%), with the contextual effect info
 * beneath the mic. In the "Sidebar" layout the left side is a panel instead.
 */
export function EffectsView() {
    const activeEffectId = useAppStore((s) => s.activeEffectId);
    // Subscribe to custom presets so selecting/editing one updates this view.
    const presets = useLibraryStore((s) => s.presets);
    const side = useSettingsStore((s) => s.settings.appearance.layout === "side");
    const controller = useAudioController();

    useEffect(() => {
        void controller.ensureStarted();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Scrolling the effects needs the room the open AI Voice card takes.
    const foldAiVoice = () => {
        const app = useAppStore.getState();
        if (app.aiVoiceOpen) app.setAiVoiceOpen(false);
    };

    void presets;
    const effect = resolveEffectDefinition(activeEffectId) ?? getEffect("natural")!;

    const stage = (
        <section className="relative flex h-full min-h-0 flex-col items-center">
            <div className="relative min-h-0 w-full flex-1">
                <div data-glide="picture" className="absolute inset-0">
                    <AmbientField />
                    <RecordingRings />
                    <RecordingBars />
                    <StageTake />
                    <Microphone />
                </div>
                <StageControls />
            </div>
            <div className="w-full max-w-[520px] pb-2">
                <EffectInfo effect={effect} />
            </div>
        </section>
    );
    if (side) return <SideLayout>{stage}</SideLayout>;

    return (
        <div className="grid h-full grid-cols-[45%_55%] gap-[var(--vm-margin)] px-[var(--vm-margin)] pb-4 pt-2">
            {/* left: AI voice first, as in the signal path, then the effects */}
            <section className="flex min-h-0 flex-col gap-4" aria-label={t("nav.effects")}>
                <AiVoiceCard />
                <NoiseFilterCard />
                <div
                    className="min-h-0 flex-1"
                    data-tour="effects"
                    onScrollCapture={foldAiVoice}
                    onWheel={(e) => e.deltaY !== 0 && foldAiVoice()}
                >
                    <EffectList onOpenSettings={(id) => useAppStore.getState().setActiveEffect(id)} />
                </div>
            </section>

            {/* right: mic + info */}
            {stage}
        </div>
    );
}
