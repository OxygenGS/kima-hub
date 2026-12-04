import { intlLocale, type Locale } from "@/lib/i18n/locales";

export function formatDate(dateString: string, locale: Locale = "en"): string {
    const date = new Date(dateString);
    return date.toLocaleDateString(intlLocale(locale), {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}
