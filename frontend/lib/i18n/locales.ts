/**
 * The interface languages Kima offers. Adding a language means: add it here,
 * add its table under ./locales and a loader in translations.ts. Everything
 * else (pickers, Intl formatting, browser detection) reads this list.
 */
export const LOCALES = ["en", "nl", "de", "fr", "es"] as const;

export type Locale = (typeof LOCALES)[number];

interface LocaleInfo {
    /** The language's own name, shown untranslated in every language picker. */
    nativeName: string;
    /** BCP 47 tag for Intl number/date formatting. */
    intl: string;
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
    en: { nativeName: "English", intl: "en-US" },
    nl: { nativeName: "Nederlands", intl: "nl-NL" },
    de: { nativeName: "Deutsch", intl: "de-DE" },
    fr: { nativeName: "Français", intl: "fr-FR" },
    es: { nativeName: "Español", intl: "es-ES" },
};

export function isLocale(value: unknown): value is Locale {
    return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Intl tag for a UI language. `english` lets a caller keep its own English variant (e.g. en-GB 24h times). */
export function intlLocale(locale: Locale, english = LOCALE_INFO.en.intl): string {
    return locale === "en" ? english : LOCALE_INFO[locale].intl;
}

export function nativeLanguageName(locale: Locale): string {
    return LOCALE_INFO[locale].nativeName;
}

/** Name of the cookie (and browser storage key) that holds an explicit language choice. */
export const LOCALE_COOKIE = "kima-hub-language";

/** The first supported interface language among preferred language tags ("de-AT", "fr", "es_MX"); English otherwise. */
export function pickSupportedLocale(languages: readonly string[] | undefined | null): Locale {
    for (const tag of languages ?? []) {
        const primary = tag.trim().toLowerCase().split(/[-_]/)[0];
        if (isLocale(primary)) return primary;
    }
    return "en";
}

/** Best supported language from an HTTP Accept-Language header, honouring q-values. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
    if (!header) return "en";
    const ranked = header
        .split(",")
        .map((part, index) => {
            const [tag, ...params] = part.trim().split(";");
            const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
            const quality = q ? Number(q.slice(2)) : 1;
            return { tag: tag.trim(), quality: Number.isFinite(quality) ? quality : 0, index };
        })
        .filter((entry) => entry.tag && entry.tag !== "*" && entry.quality > 0)
        .sort((a, b) => b.quality - a.quality || a.index - b.index)
        .map((entry) => entry.tag);
    return pickSupportedLocale(ranked);
}
