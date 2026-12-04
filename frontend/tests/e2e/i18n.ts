/**
 * The app loads each language's table on demand; tests translate expected
 * labels synchronously, so register every table up front.
 */
import { translations } from "../../lib/i18n/translation-tables";
import { registerTranslations } from "../../lib/i18n/translations";
import { LOCALES } from "../../lib/i18n/locales";

for (const locale of LOCALES) registerTranslations(locale, translations[locale]);

export { translate } from "../../lib/i18n/translations";
