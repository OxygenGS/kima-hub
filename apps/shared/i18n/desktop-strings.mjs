// Builds the desktop shell's strings, for all five languages, from three sources:
//   desktop-strings.json "shared"   names of app strings the Android app has too (app-strings.json)
//   desktop-strings.json "web"      name → a sentence the web app already has, translated there
//   desktop-strings.json "strings"  strings only the desktop shell needs, translated here
// so a sentence is translated once and reads the same wherever it appears.
//
//   node apps/shared/i18n/desktop-strings.mjs <file>            write the JSON the shell bundles
//   node apps/shared/i18n/desktop-strings.mjs <file> --check    fail when it is out of date

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGUAGES, readWebCatalogs } from "./web-catalog.mjs";
import { APP_STRINGS_FILE } from "./android-strings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DESKTOP_STRINGS_FILE = path.join(here, "desktop-strings.json");

const NAME = /^[a-z][a-z0-9_]*$/;
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((found) => found[1]).sort().join(",");

/** language → name → text. Throws with every problem at once. */
export function desktopStrings(desktop, appStrings, catalogs) {
    const languages = Object.keys(LANGUAGES);
    const problems = [];
    const sources = {};
    const add = (name, byLanguage) => {
        if (!NAME.test(name)) problems.push(`"${name}" is not a valid string name`);
        if (name in sources) problems.push(`"${name}" is defined twice`);
        sources[name] = byLanguage;
    };

    for (const name of desktop.shared ?? []) {
        const found = appStrings.strings?.[name];
        if (!found) problems.push(`${name}: not in app-strings.json`);
        else add(name, found);
    }
    for (const [name, key] of Object.entries(desktop.web ?? {})) {
        add(name, Object.fromEntries(languages.map((language) => [language, catalogs[language].get(key)])));
    }
    for (const [name, byLanguage] of Object.entries(desktop.strings ?? {})) add(name, byLanguage);

    for (const [name, byLanguage] of Object.entries(sources)) {
        for (const language of languages) {
            const text = byLanguage[language];
            if (typeof text !== "string" || text.trim() === "") problems.push(`${name}: no ${language} text`);
            else if (typeof byLanguage.en === "string" && placeholders(text) !== placeholders(byLanguage.en)) {
                problems.push(`${name}: the ${language} text does not have the placeholders of the English one`);
            }
        }
    }
    if (problems.length > 0) throw new Error(`The desktop strings need attention:\n  ${problems.join("\n  ")}`);

    const names = Object.keys(sources).sort();
    return Object.fromEntries(languages.map((language) => [language, Object.fromEntries(names.map((name) => [name, sources[name][language]]))]));
}

export function fromSources() {
    return desktopStrings(
        JSON.parse(fs.readFileSync(DESKTOP_STRINGS_FILE, "utf8")),
        JSON.parse(fs.readFileSync(APP_STRINGS_FILE, "utf8")),
        readWebCatalogs(),
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const file = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
    if (!file) {
        console.error("Usage: node apps/shared/i18n/desktop-strings.mjs <file> [--check]");
        process.exit(2);
    }
    const content = `${JSON.stringify(fromSources(), null, 2)}\n`;
    if (process.argv.includes("--check")) {
        if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content) {
            console.error(`Out of date: ${file}. Regenerate without --check.`);
            process.exit(1);
        }
    } else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
        console.log(`Wrote ${file}`);
    }
}
