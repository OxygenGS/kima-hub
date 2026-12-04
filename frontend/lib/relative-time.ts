import { intlLocale, type Locale } from "@/lib/i18n/locales";

/** "Just now" / "12m ago" / "3h ago", then the local date. Shared by the activity surfaces. */
export function timeAgo(dateStr: string, locale: Locale = "en"): string {
    const date = new Date(dateStr);
    const diff = Date.now() - date.getTime();

    if (locale === "en" || locale === "nl") {
        if (diff < 60000) return locale === "nl" ? "Zojuist" : "Just now";
        if (diff < 3600000) return locale === "nl" ? `${Math.floor(diff / 60000)} min geleden` : `${Math.floor(diff / 60000)}m ago`;
        if (diff < 86400000) return locale === "nl" ? `${Math.floor(diff / 3600000)} uur geleden` : `${Math.floor(diff / 3600000)}h ago`;
        return locale === "nl" ? date.toLocaleDateString("nl-NL") : date.toLocaleDateString();
    }

    // Other languages use the platform's own phrasing ("vor 12 Min.", "il y a 3 h", "hace 12 min").
    const tag = intlLocale(locale);
    if (diff < 60000) {
        const now = new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(0, "second");
        return now.charAt(0).toLocaleUpperCase(tag) + now.slice(1);
    }
    const relative = new Intl.RelativeTimeFormat(tag, { style: "short" });
    if (diff < 3600000) return relative.format(-Math.floor(diff / 60000), "minute");
    if (diff < 86400000) return relative.format(-Math.floor(diff / 3600000), "hour");
    return date.toLocaleDateString(tag);
}
