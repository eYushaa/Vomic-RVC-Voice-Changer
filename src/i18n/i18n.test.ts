import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import english from "./languages/en.json";
import { fromEngine, languages, setLanguage, soundName, systemLanguage, t, textFor, useLanguage, type TextKey } from "./index";

const filesIn = (folder: string, kind: RegExp): string[] =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((name) => kind.test(name) && !/target|node_modules|__pycache__/.test(name))
        .map((name) => path.join(folder, name));
const read = (file: string) => readFileSync(file, "utf8");
const blanks = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

afterEach(() => setLanguage("en"));

describe("the languages", () => {
    const folder = "src/i18n/languages";
    const others = readdirSync(folder).filter((name) => name !== "en.json");

    it("are those of the README", () => {
        expect(languages[0]).toEqual({ value: "en", label: "English" });
        expect(languages.map((l) => l.value).sort()).toEqual(["ar", "de", "en", "fa", "fr", "he", "ja", "ru", "tr", "zh"]);
    });

    it.each(others)("%s has every text, with the same blanks to fill in", (name) => {
        const texts: Record<string, string> = JSON.parse(read(path.join(folder, name)));
        expect(Object.keys(texts)).toEqual(Object.keys(english));
        for (const [key, text] of Object.entries(english)) {
            expect(texts[key].trim(), key).not.toBe("");
            expect(blanks(texts[key]), key).toEqual(blanks(text));
        }
    });

    it("turns the page around for those written from right to left", () => {
        setLanguage("he");
        expect([document.documentElement.lang, document.documentElement.dir]).toEqual(["he", "rtl"]);
        setLanguage("de");
        expect([document.documentElement.lang, document.documentElement.dir]).toEqual(["de", "ltr"]);
        expect(t("common.cancel")).toBe("Abbrechen");
        expect(t("recordings.rename", { name: "Take 1" })).toContain("Take 1");
    });

    it("follows the computer until one is chosen", () => {
        expect(systemLanguage(["nl-NL", "tr-TR", "en-US"])).toBe("tr");
        expect(systemLanguage(["nl"])).toBe("en");
        setLanguage("nl");
        expect(useLanguage.getState().language).toBe(systemLanguage());
    });

    it("shows what others named as they named it", () => {
        expect(textFor("effect.from-a-pack.name")).toBeUndefined();
        expect(soundName("My own knob")).toBe("My own knob");
    });
});

describe("messages of the engine", () => {
    it("are shown in the language of the app, with what they name", () => {
        setLanguage("tr");
        expect(fromEngine("rvc error: model not found: C:\\a.pth")).toBe(t("engine.model.missing" as TextKey, { path: "C:\\a.pth" }));
        const model = t("engine.speechModel" as TextKey);
        expect(fromEngine("the download of the speech model broke off")).toBe(t("engine.setup.broken" as TextKey, { what: model }));
        expect(fromEngine("something new")).toBe("something new");
    });

    it("are still what the engine says", () => {
        const source = [...filesIn("src-tauri/src", /\.rs$/), ...filesIn("python", /\.py$/)]
            .map(read)
            .join("\n")
            .replace(/\\\r?\n\s*/g, "")
            .replace(/"\s*\r?\n\s*f?"/g, "")
            .replace(/\\"/g, '"');
        for (const [key, text] of Object.entries(english)) {
            if (!key.startsWith("engine.")) continue;
            for (const part of text.split(/\{\w+\}/)) expect(source.includes(part.trim()), `${key}: ${part}`).toBe(true);
        }
    });
});

/** Names and units: the same in every language. */
const NAMES = /^(Vomic|GitHub|Discord|RVC|FP16|FP32|CUDA|CPU|DirectML|RMVPE|FCPE|Harvest|CREPE|Python|WAV|FLAC|MP3|OGG|ms|Hz|kHz|dB|px|st|Default Microphone|Default Output|A single clean echo tap\.)$/;
const SHOWN = /^(label|title|description|placeholder|aria-label|aria-description|alt|message)$/;

it("no text is written in the code", () => {
    const found: string[] = [];
    // The settings store names the shortcuts for the settings file; the screen takes "shortcut.*".
    for (const file of filesIn("src", /\.tsx?$/).filter((f) => !/\.test\.|[\\/](test|private)[\\/]|useSettingsStore/.test(f))) {
        const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const check = (node: ts.Node, text: string) => {
            const words = text.replace(/\s+/g, " ").trim();
            if (/\p{L}{2}/u.test(words) && !NAMES.test(words)) found.push(`${file}:${tree.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${words}`);
        };
        const visit = (node: ts.Node) => {
            if (ts.isJsxText(node)) check(node, node.text);
            // In `x === "word" ? … : …` the word is not shown.
            else if ((ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) && !(ts.isBinaryExpression(node.parent) && /^[!=]==$/.test(node.parent.operatorToken.getText()))) {
                let above: ts.Node = node.parent;
                while (ts.isConditionalExpression(above) || ts.isJsxExpression(above) || ts.isBinaryExpression(above) || ts.isParenthesizedExpression(above)) above = above.parent;
                const name = ts.isJsxAttribute(above) || ts.isPropertyAssignment(above) ? above.name.getText().replace(/["']/g, "") : "";
                if (SHOWN.test(name)) {
                    if (ts.isTemplateExpression(node)) check(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" "));
                    else check(node, node.text);
                }
            }
            ts.forEachChild(node, visit);
        };
        visit(tree);
    }
    expect(found).toEqual([]);
});
