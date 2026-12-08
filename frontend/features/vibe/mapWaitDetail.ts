import { fill, translate, type Locale } from "@/lib/i18n/translations";

/** What the first map layout still waits for, as GET /api/vibe/map reports it while it answers "computing". */
export interface MapWaitProgress {
    /** Present tracks whose analysis and sound vector the layout no longer waits for (a retry is not waited for). */
    settled: number;
    /** Present tracks. */
    total: number;
    /** Artists still owed their genres. */
    artistsOwed: number;
}

/** The note under "Charting your library": how far the library is, or the general note when that is unknown. */
export function mapWaitDetail(locale: Locale, progress: MapWaitProgress | null | undefined): string {
    const t = (label: string) => translate(locale, label);
    if (!progress || progress.total <= 0) return t("Building the map. Large libraries take a few minutes.");
    const number = new Intl.NumberFormat(locale);
    const parts: string[] = [];
    if (progress.settled < progress.total) {
        parts.push(fill(t("{done} of {total} tracks analysed."), {
            done: number.format(progress.settled),
            total: number.format(progress.total),
        }));
    }
    if (progress.artistsOwed > 0) {
        parts.push(fill(t("Waiting for genres of {count} artists."), { count: number.format(progress.artistsOwed) }));
    }
    if (parts.length === 0) return t("Everything is analysed; drawing the map now.");
    parts.push(t("The map appears once this is finished."));
    return parts.join(" ");
}
