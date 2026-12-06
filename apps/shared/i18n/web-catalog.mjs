// Reads the web app's translation tables without a TypeScript toolchain. They are written one entry
// per line, `    "English sentence": "translation",`, and a test fails when a file stops looking like that.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB_I18N = path.resolve(here, "../../../frontend/lib/i18n");

/** The five languages, and where the web app keeps each. English is the reference. */
export const LANGUAGES = {
    en: path.join(WEB_I18N, "english-catalog.ts"),
    nl: path.join(WEB_I18N, "locales/nl.ts"),
    de: path.join(WEB_I18N, "locales/de.ts"),
    fr: path.join(WEB_I18N, "locales/fr.ts"),
    es: path.join(WEB_I18N, "locales/es.ts"),
};

const ENTRY = /^ {4}("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/;

/** Key → translation for one table. Throws on a line that looks like an entry but is not one. */
export function parseCatalog(source, name = "catalog") {
    const table = new Map();
    source.split("\n").forEach((line, index) => {
        const entry = ENTRY.exec(line);
        if (!entry) {
            if (/^\s+["'`]/.test(line)) {
                throw new Error(`${name} line ${index + 1} is not a one-line "key": "value", entry: ${line.trim().slice(0, 80)}`);
            }
            return;
        }
        const key = JSON.parse(entry[1]);
        if (table.has(key)) throw new Error(`${name} has the key ${entry[1]} twice`);
        table.set(key, JSON.parse(entry[2]));
    });
    return table;
}

export function readWebCatalogs() {
    return Object.fromEntries(
        Object.entries(LANGUAGES).map(([language, file]) => [language, parseCatalog(fs.readFileSync(file, "utf8"), path.basename(file))]),
    );
}
