/**
 * Numbers as a person would say them. Time derived from track length is
 * introduced with "about"; time from a real playback position never is.
 * Nothing rounds to a lie: 0.4 hours is "24 minutes", not "0 hours".
 */

import { intlLocale, type Locale } from "@/lib/i18n/locales";
import { formatStatsCount, formatStatsOneDecimal } from "./locale-format";

/** Just the figure, for when a label already says what it is. */
export function hoursValue(seconds: number, locale: Locale = "en"): string {
    const h = seconds / 3600;
    if (h < 10 && h > 0) return formatStatsOneDecimal(h, locale);
    return formatStatsCount(Math.round(h), locale);
}

export function bytes(n: number, locale: Locale = "en"): string {
    if (n <= 0) return "0";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    const v = n / 1024 ** i;
    return `${v < 10 && i > 0 ? formatStatsOneDecimal(v, locale) : formatStatsCount(Math.round(v), locale)} ${units[i]}`;
}

export function uptime(seconds: number): string {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "1st", "2nd", "45th"; 11-13 take "th", so the last two digits decide first. */
export function ordinal(n: number, locale: Locale = "en"): string {
    if (locale === "nl") return `${n}e`;
    if (locale === "de") return `${n}.`;
    if (locale === "fr") return n === 1 ? "1er" : `${n}e`;
    if (locale === "es") return `${n}.º`;
    const lastTwo = n % 100;
    if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
    switch (n % 10) {
        case 1: return `${n}st`;
        case 2: return `${n}nd`;
        case 3: return `${n}rd`;
        default: return `${n}th`;
    }
}

/** "9pm" — one hour of the day, said the way a person says it. */
export function hourLabel(hour: number, locale: Locale = "en"): string {
    if (locale !== "en") return `${String(hour).padStart(2, "0")}:00`;
    return `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? "am" : "pm"}`;
}

/** "thursday 9pm" — a weekday and an hour. */
const DUTCH_WEEKDAYS = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];

/** Respect the UI choice, not the operating system's language or backend IDs. */
export function whenLabel(weekday: number, hour: number, locale: Locale = "en"): string {
    const day = locale === "en" ? WEEKDAYS[weekday] : locale === "nl" ? DUTCH_WEEKDAYS[weekday] : intlWeekday(weekday, locale);
    return `${day} ${hourLabel(hour, locale)}`;
}

/** 2023-01-01 was a Sunday, so day N of that week is weekday N. Noon UTC keeps every time zone on the same date. */
function intlWeekday(weekday: number, locale: Locale): string {
    return new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", timeZone: "UTC" })
        .format(new Date(Date.UTC(2023, 0, 1 + weekday, 12)));
}

/** Month name from Intl for languages without a hand-written list. Stats are lower case except German nouns. */
function intlMonth(month: number, locale: Locale, width: "short" | "long"): string {
    const name = new Intl.DateTimeFormat(intlLocale(locale), { month: width, timeZone: "UTC" })
        .format(new Date(Date.UTC(2023, month - 1, 15, 12)));
    return locale === "de" ? name : name.toLowerCase();
}

export function monthLabel(iso: string, locale: Locale = "en"): string {
    const [y, m] = iso.split("-");
    const english = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const dutch = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
    if (locale !== "en" && locale !== "nl") return `${intlMonth(Number(m), locale, "short")} ${y.slice(2)}`;
    const names = locale === "nl" ? dutch : english;
    return `${names[Number(m) - 1]} ${y.slice(2)}`;
}

export function monthYear(iso: string | null, locale?: Locale): string {
    if (!iso) return "";
    const d = new Date(iso);
    const text = d.toLocaleDateString(locale ? intlLocale(locale) : undefined, { month: "long", year: "numeric" });
    return locale === "de" ? text : text.toLowerCase();
}

export function percent(part: number, whole: number): number {
    if (whole <= 0) return 0;
    return Math.round((part / whole) * 100);
}

/** "september 2025" — where "sep 25" would read as a day of the month. */
export function monthLong(iso: string, locale: Locale = "en"): string {
    const [y, m] = iso.split("-");
    const english = ["january", "february", "march", "april", "may", "june",
        "july", "august", "september", "october", "november", "december"];
    const dutch = ["januari", "februari", "maart", "april", "mei", "juni",
        "juli", "augustus", "september", "oktober", "november", "december"];
    if (locale !== "en" && locale !== "nl") return `${intlMonth(Number(m), locale, "long")} ${y}`;
    const names = locale === "nl" ? dutch : english;
    return `${names[Number(m) - 1]} ${y}`;
}
