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
