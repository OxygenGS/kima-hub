/**
 * The app fetches each language's table on demand. Unit tests render
 * synchronously, so make every table available up front.
 */
import { translations } from "./lib/i18n/translation-tables";
import { registerTranslations } from "./lib/i18n/translations";
import { LOCALES } from "./lib/i18n/locales";

for (const locale of LOCALES) registerTranslations(locale, translations[locale]);
