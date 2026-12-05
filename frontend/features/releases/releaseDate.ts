/**
 * Release dates are calendar days, sent as UTC midnight (Lidarr's
 * "2026-12-12T00:00:00Z"). Read in local time they slip a day back west of
 * UTC, so the day is taken from the UTC fields and compared with the
 * listener's local calendar day.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days from the local "today" of `now` to the release day; null for an unreadable date. */
export function daysUntilRelease(dateStr: string, now: Date = new Date()): number | null {
    const date = new Date(dateStr);
    if (!Number.isFinite(date.getTime())) return null;
    const release = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((release - today) / DAY_MS);
}

/** The release day formatted on its own calendar day, whatever the viewer's time zone. */
export function formatReleaseDay(dateStr: string, intlLocale: string, now: Date = new Date()): string {
    const date = new Date(dateStr);
    if (!Number.isFinite(date.getTime())) return "";
    return date.toLocaleDateString(intlLocale, {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: date.getUTCFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
}
