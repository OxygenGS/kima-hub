import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, LOCALE_COOKIE, type Locale } from "./locales";
import { loadTranslations, loadedTable, type TranslationKey } from "./translations";

export interface ServerLanguage {
    locale: Locale;
    table?: Partial<Record<TranslationKey, string>>;
}

/**
 * The language to render a request in: the saved choice (cookie), or else the
 * browser's Accept-Language. Its table is returned so the client can hydrate
 * the same text without waiting for a separate download.
 */
export async function serverLanguage(): Promise<ServerLanguage> {
    const cookieStore = await cookies();
    const saved = cookieStore.get(LOCALE_COOKIE)?.value;
    const locale = isLocale(saved) ? saved : localeFromAcceptLanguage((await headers()).get("accept-language"));
    if (locale === "en") return { locale };
    try {
        await loadTranslations(locale);
    } catch {
        return { locale: "en" };
    }
    const table = loadedTable(locale);
    return table ? { locale, table } : { locale: "en" };
}
