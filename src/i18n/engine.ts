import type { Vars } from "./index";

const PREFIX = "engine.";
const KIND = /^(?:(?:audio|device|dsp|io|database|rvc|pack|config|serde|permission) error|unsupported): /;

let patterns: { key: string; names: string[]; pattern: RegExp }[] | null = null;

function patternsOf(english: Record<string, string>) {
    patterns ??= Object.entries(english)
        .filter(([key]) => key.startsWith(PREFIX))
        .map(([key, text]) => ({
            key,
            names: [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
            pattern: new RegExp(
                `^${text.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+?)")}$`,
                "s",
            ),
        }));
    return patterns;
}

/**
 * The engine reports in English. The texts under "engine." in `en.json` are
 * what it says, word for word; a message that fits one of them is shown in the
 * language of the app, and any other as it came.
 */
export function engineText(
    message: string,
    english: Record<string, string>,
    textFor: (key: string, vars?: Vars) => string | undefined,
): string {
    const plain = message.replace(KIND, "");
    for (const { key, names, pattern } of patternsOf(english)) {
        const found = pattern.exec(plain);
        if (!found) continue;
        // What is filled in may be words of the engine too: "the speech model".
        const vars = Object.fromEntries(names.map((name, i) => [name, engineText(found[i + 1], english, textFor)]));
        return textFor(key, vars) ?? message;
    }
    return message;
}
