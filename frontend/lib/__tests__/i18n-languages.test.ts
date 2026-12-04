import { afterEach, describe, expect, it } from "vitest";
import { english, translations } from "../i18n/translation-tables";
import {
    isTranslationLoaded,
    loadTranslations,
    registerTranslations,
    translate,
} from "../i18n/translations";
import { LOCALES, intlLocale, isLocale, nativeLanguageName } from "../i18n/locales";
import { discoverClearWarning, ENGLISH_DISCOVER_CLEAR_WARNING } from "../i18n/discover-warning";
import { ordinal, whenLabel, monthLabel, monthLong } from "@/features/stats/format";
import { timeAgo } from "../relative-time";

const englishKeys = Object.keys(english).sort();
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe.each(["de", "fr", "es"] as const)("%s catalog", (locale) => {
    const table = translations[locale];
    registerTranslations(locale, table);

    it("covers exactly every English key with a non-empty value", () => {
        expect(Object.keys(table).sort()).toEqual(englishKeys);
        for (const [key, value] of Object.entries(table)) {
            expect(value.trim().length, key).toBeGreaterThan(0);
        }
    });

    it("keeps placeholders and surrounding whitespace that the code concatenates", () => {
        for (const [key, source] of Object.entries(english)) {
            const value = table[key as keyof typeof table];
            expect(placeholders(value), key).toEqual(placeholders(source));
            expect(/^\s/.test(value), key).toBe(/^\s/.test(source));
            expect(/\s$/.test(value), key).toBe(/\s$/.test(source));
        }
    });

    it("leaves product names untranslated", () => {
        expect(table["Flow"]).toBe("Flow");
        expect(translate(locale, "CI Music Metadata")).toBe("CI Music Metadata");
    });
});

describe("language registry", () => {
    it("lists every language with a native name and Intl tag", () => {
        expect(LOCALES).toEqual(["en", "nl", "de", "fr", "es"]);
        expect(LOCALES.map(nativeLanguageName)).toEqual(["English", "Nederlands", "Deutsch", "Français", "Español"]);
        expect(intlLocale("de")).toBe("de-DE");
        expect(intlLocale("en", "en-GB")).toBe("en-GB");
        expect(intlLocale("fr", "en-GB")).toBe("fr-FR");
    });

    it("rejects unknown stored values", () => {
        expect(isLocale("es")).toBe(true);
        expect(isLocale("it")).toBe(false);
        expect(isLocale(null)).toBe(false);
    });
});

describe("lazy loading", () => {
    afterEach(() => {
        registerTranslations("de", translations.de);
    });

    it("loads a language on demand and translates with it", async () => {
        await loadTranslations("fr");
        expect(isTranslationLoaded("fr")).toBe(true);
        expect(translate("fr", "Settings")).toBe(translations.fr["Settings"]);
        await loadTranslations("es");
        expect(translate("es", "Settings")).toBe(translations.es["Settings"]);
    });

    it("falls back to English, including English rewrites, for missing entries", () => {
        registerTranslations("de", {});
        expect(translate("de", "Settings")).toBe("Settings");
        expect(translate("de", "play (count)")).toBe("play");
        expect(translate("de", "Artist name from API")).toBe("Artist name from API");
    });
});

describe("locale-aware formatting", () => {
    it("formats stats ordinals, weekdays and months per language", () => {
        expect(ordinal(3, "de")).toBe("3.");
        expect(ordinal(1, "fr")).toBe("1er");
        expect(ordinal(2, "fr")).toBe("2e");
        expect(ordinal(4, "es")).toBe("4.º");
        expect(whenLabel(4, 21, "de")).toBe("Donnerstag 21:00");
        expect(whenLabel(4, 9, "fr")).toBe("jeudi 09:00");
        expect(whenLabel(4, 21, "es")).toBe("jueves 21:00");
        expect(whenLabel(4, 21, "en")).toBe("thursday 9pm");
        expect(monthLong("2025-09", "es")).toBe("septiembre 2025");
        expect(monthLong("2025-09", "de")).toBe("September 2025");
        expect(monthLabel("2025-03", "fr")).toBe("mars 25");
    });

    it("phrases relative times in the chosen language", () => {
        const minutesAgo = new Date(Date.now() - 12 * 60000).toISOString();
        expect(timeAgo(minutesAgo, "de")).toBe("vor 12 Min.");
        expect(timeAgo(minutesAgo, "es")).toBe("hace 12 min");
        expect(timeAgo(new Date().toISOString(), "fr")).toBe("Maintenant");
        expect(timeAgo(minutesAgo, "en")).toBe("12m ago");
    });

    it("translates the audited Discover clear warning, but never stale copy", () => {
        expect(discoverClearWarning("de")).toContain("nicht rückgängig");
        expect(discoverClearWarning("fr")).toContain("irréversible");
        expect(discoverClearWarning("es")).toMatch(/^¿/);
        expect(discoverClearWarning("es", "changed upstream")).toBe("changed upstream");
        expect(discoverClearWarning("en")).toBe(ENGLISH_DISCOVER_CLEAR_WARNING);
    });
});
