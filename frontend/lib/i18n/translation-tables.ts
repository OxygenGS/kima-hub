/** Every full table, for tests and tooling only. Do not import from app code:
 * that would bundle the whole English catalog and every language again. */
import { english } from "./english-catalog";
import type { Locale, TranslationKey } from "./translations";
import { dutch } from "./locales/nl";
import { german } from "./locales/de";
import { french } from "./locales/fr";
import { spanish } from "./locales/es";

export { english, dutch, german, french, spanish };

export const translations: Record<Locale, Record<TranslationKey, string>> = {
    en: english,
    nl: dutch,
    de: german,
    fr: french,
    es: spanish,
};
