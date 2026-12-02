/** Both full tables, for tests and tooling only. Do not import from app code:
 * that would bundle the whole English catalog again. */
import { english } from "./english-catalog";
import { dutch, type Locale, type TranslationKey } from "./translations";

export { english, dutch };

export const translations: Record<Locale, Record<TranslationKey, string>> = {
    en: english,
    nl: dutch,
};
