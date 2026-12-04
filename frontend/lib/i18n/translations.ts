/**
 * UI translation catalog. Keep English keys stable while expanding coverage.
 * Machine-readable identifiers, API payloads and user content are never translated.
 */

// Type-only: the full English catalog is never bundled (see english-catalog.ts).
import type { english } from "./english-catalog";
import type { Locale } from "./locales";

export type TranslationKey = keyof typeof english;

/** English labels that differ from their key. Everything else renders the key itself. */
export const ENGLISH_OVERRIDES: Partial<Record<TranslationKey, string>> = {
    "Downloads (action)": "Downloads",
    "Searching playlists": "Searching playlists…",
    "Change playlist cover": "Upload or change playlist cover",
    "Remove playlist cover": "Remove custom playlist cover",
    "Playlist cover removed": "Custom playlist cover removed",
    "Failed to update playlist cover": "Could not update playlist cover",
    "Failed to remove playlist cover": "Could not remove playlist cover",
    "Playlist cover must be JPEG, PNG or WebP under 3 MB": "Choose a JPEG, PNG or WebP image of 3 MB or less",
    "Unavailable or pending tracks were skipped": "Unavailable or pending tracks were not copied",
    "Playlist copy suffix": " (copy)",
    "Copy includes playable local tracks only. It is private and does not change the original playlist.": "Only playable local tracks are copied. The new playlist is private, and the original stays unchanged. Pending downloads are skipped.",
    "Unavailable skipped": "Unavailable tracks skipped",
    "Pending skipped": "Pending downloads skipped",
    "Playlist copy is limited to 2,000 tracks": "A playlist copy can contain at most 2,000 tracks.",
    "play (count)": "play",
    "Couldn't load your mood mix.": "Couldn’t load your mood mix.",
};

export type { Locale } from "./locales";

type Table = Record<TranslationKey, string>;

/**
 * Tables available synchronously. Only the English rewrites ship in the main
 * bundle; every other language is a separate chunk fetched when someone picks
 * it, so English users download no translations at all.
 */
const loaded: Partial<Record<Locale, Partial<Table>>> = { en: ENGLISH_OVERRIDES };

const loaders: Partial<Record<Locale, () => Promise<Table>>> = {
    nl: () => import("./locales/nl").then((m) => m.dutch),
    de: () => import("./locales/de").then((m) => m.german),
    fr: () => import("./locales/fr").then((m) => m.french),
    es: () => import("./locales/es").then((m) => m.spanish),
};

const pending = new Map<Locale, Promise<void>>();

export function isTranslationLoaded(locale: Locale): boolean {
    return loaded[locale] !== undefined;
}

/** A loaded table, for handing the server-rendered language to the client. */
export function loadedTable(locale: Locale): Partial<Table> | undefined {
    return locale === "en" ? undefined : loaded[locale];
}

/** Make a table available to translate(). For loaders and tests. */
export function registerTranslations(locale: Locale, table: Partial<Table>): void {
    if (locale === "en") return;
    loaded[locale] = table;
}

/** Fetch a language's table once; resolves immediately when it is already present. */
export function loadTranslations(locale: Locale): Promise<void> {
    if (isTranslationLoaded(locale)) return Promise.resolve();
    const existing = pending.get(locale);
    if (existing) return existing;
    const loader = loaders[locale];
    if (!loader) return Promise.resolve();
    const promise = loader()
        .then((table) => registerTranslations(locale, table))
        .finally(() => pending.delete(locale));
    pending.set(locale, promise);
    return promise;
}

/** Put values into a translated template: fill(t("Allow {user} to request albums"), { user }). */
export function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match);
}

/**
 * Preserve unknown labels verbatim. The UI sometimes receives category names
 * from external providers; those are user content, not translation keys.
 * A language whose table has not loaded yet falls back to English.
 */
export function translate(locale: Locale, key: string): string {
    const table = loaded[locale] ?? ENGLISH_OVERRIDES;
    if (Object.prototype.hasOwnProperty.call(table, key)) {
        const value = table[key as TranslationKey];
        if (typeof value === "string") return value;
    }
    if (Object.prototype.hasOwnProperty.call(ENGLISH_OVERRIDES, key)) {
        return ENGLISH_OVERRIDES[key as TranslationKey] ?? key;
    }
    return key;
}
