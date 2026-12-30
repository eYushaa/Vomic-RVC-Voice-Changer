/**
 * The words of the app. None of them is written in the code: each has a key,
 * and `languages/<code>.json` says what it is called there.
 *
 * A new language is one more file, a copy of `en.json` with its values
 * translated. Vomic finds it by itself, and it shows up in Settings under the
 * name given in "language.name". A key it does not have is shown in English.
 * `{name}` stands for something filled in later and stays as it is.
 */

import { create } from "zustand";
import english from "./languages/en.json";
import { engineText } from "./engine";

export type TextKey = keyof typeof english;
type Texts = Record<string, string>;
export type Vars = Record<string, string | number>;

const code = (path: string) => path.replace(/^.*\/|\.json$/g, "");
const LANGUAGES: Record<string, Texts> = {};
for (const files of [
    import.meta.glob<Texts>("./languages/*.json", { eager: true, import: "default" }),
    // The texts of `src/private/`, which is not in the public source.
    import.meta.glob<Texts>("../private/languages/*.json", { eager: true, import: "default" }),
]) {
    for (const [path, texts] of Object.entries(files)) LANGUAGES[code(path)] = { ...LANGUAGES[code(path)], ...texts };
}

/** Every language there is, under its own name: English first, then by code. */
export const languages = Object.keys(LANGUAGES)
    .sort((a, b) => Number(b === "en") - Number(a === "en") || a.localeCompare(b))
    .map((value) => ({ value, label: LANGUAGES[value]["language.name"] }));

/** What "System" stands for: the first language of this computer that Vomic speaks. */
export function systemLanguage(wanted: readonly string[] = navigator.languages ?? [navigator.language]): string {
    return wanted.map((tag) => tag.toLowerCase().split("-")[0]).find((tag) => tag in LANGUAGES) ?? "en";
}

/** The language on the screen. App draws everything anew when it changes. */
export const useLanguage = create<{ language: string }>(() => ({ language: systemLanguage() }));

/** `choice`: a code, or "system". */
export function setLanguage(choice: string): void {
    const language = choice in LANGUAGES ? choice : systemLanguage();
    if (language !== useLanguage.getState().language) useLanguage.setState({ language });
    document.documentElement.lang = language;
    document.documentElement.dir = t("language.direction");
}

const fill = (text: string, vars?: Vars) =>
    vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole)) : text;

/** The text for a key that may not exist, such as that of a module from an effect pack. */
export function textFor(key: string, vars?: Vars): string | undefined {
    const text = LANGUAGES[useLanguage.getState().language]?.[key] ?? LANGUAGES.en[key];
    return text === undefined ? undefined : fill(text, vars);
}

/**
 * The text for a key in the language on the screen. Ask for it while drawing,
 * not when a file is loaded: a constant of a module keeps its first language.
 */
export function t(key: TextKey, vars?: Vars): string {
    return textFor(key, vars) ?? key;
}

/** What the sound engine and the AI service say. They speak English. */
export const fromEngine = (message: string): string => engineText(message, LANGUAGES.en, textFor);

/** A module or a control of an effect. Their labels are keys, or plain words in what others made. */
export function soundName(label: string): string {
    const key = label.replace(/[^a-zA-Z0-9]+(.)?/g, (_, next?: string) => next?.toUpperCase() ?? "");
    return textFor(`sound.${key.charAt(0).toLowerCase()}${key.slice(1)}`) ?? label;
}
