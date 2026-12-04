import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, LOCALE_COOKIE, type Locale } from "./locales";

/**
 * The language to render a request in: the saved choice (cookie), or else the
 * browser's Accept-Language. LanguageProvider loads that table before it
 * renders, on the server and again before hydration, from the same cacheable
 * chunk the client uses for a later switch; the HTML never carries the table.
 */
export async function serverLanguage(): Promise<Locale> {
    const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(saved) ? saved : localeFromAcceptLanguage((await headers()).get("accept-language"));
}
