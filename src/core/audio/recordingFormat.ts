/** What a recording can be written as. */

import { t } from "@/i18n";
import type { RecordingMeta } from "./types";

type Format = RecordingMeta["format"];
type BitDepth = RecordingMeta["bitDepth"];

export const FORMATS: { value: Format; label: string; soon?: boolean }[] = [
    { value: "wav", label: "WAV" },
    { value: "flac", label: "FLAC" },
    { value: "mp3", label: "MP3" },
    { value: "ogg", label: "OGG", soon: true },
];

const DEPTHS: Record<Format, BitDepth[]> = { wav: [16, 24, 32], flac: [16, 24], mp3: [], ogg: [] };
const RATES: Record<Format, number[]> = {
    wav: [44100, 48000, 96000],
    flac: [44100, 48000, 96000],
    mp3: [44100, 48000],
    ogg: [44100, 48000],
};

/** Bit depths to choose from; none where the format has no such thing. */
export const depthsFor = (format: Format) => DEPTHS[format].map((value) => ({ value, label: String(value) }));
export const ratesFor = (format: Format) => RATES[format].map((value) => ({ value, label: `${value / 1000}k` }));

/** `choice` with what the format does not know replaced by what comes nearest. */
export function fitting<T extends { format: Format; bitDepth: BitDepth; sampleRate: number }>(choice: T): T {
    const depths = DEPTHS[choice.format];
    const rates = RATES[choice.format];
    return {
        ...choice,
        bitDepth: depths.length === 0 || depths.includes(choice.bitDepth) ? choice.bitDepth : 24,
        sampleRate: rates.includes(choice.sampleRate) ? choice.sampleRate : 48000,
    };
}

/** "FLAC 24-bit", "MP3". */
export const formatName = ({ format, bitDepth }: Pick<RecordingMeta, "format" | "bitDepth">) =>
    DEPTHS[format].length > 0 ? t("format.bits", { format: format.toUpperCase(), bits: bitDepth }) : format.toUpperCase();
