/**
 * Metadata Override Utilities
 *
 * Helper functions for working with user metadata overrides.
 * Implements the pattern: display = userOverride ?? canonical, where a blank
 * override (null, "" or only whitespace) counts as "no override".
 */

/**
 * The override when it holds text, otherwise the canonical value. Web routes and
 * Subsonic both use this, so a blank override never shows as an empty name in one
 * client and as the canonical name in another.
 */
export function overrideOr<T>(override: string | null | undefined, canonical: T): string | T {
    return typeof override === "string" && override.trim() !== "" ? override : canonical;
}

/** A text override as stored: trimmed, and null (no override) when blank. */
export function normalizeOverrideText(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
}

/**
 * A genre override as stored: trimmed, non-empty, de-duplicated (case-insensitive)
 * strings. An empty list means "no override". Returns undefined for input that is
 * neither a list of strings nor null.
 */
export function normalizeOverrideGenres(value: unknown): string[] | undefined {
    if (value === null) return [];
    if (!Array.isArray(value) || value.some((g) => typeof g !== "string")) return undefined;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of value as string[]) {
        const genre = raw.trim();
        const key = genre.toLowerCase();
        if (genre === "" || seen.has(key)) continue;
        seen.add(key);
        out.push(genre);
    }
    return out;
}

function parseGenreList(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
}

/**
 * The genres an entity shows and is matched on: the user's list when it has one
 * (it is the complete list, so removing an enriched genre hides it), otherwise the
 * enriched genres. Used for display, mixes, discovery and genre filtering.
 */
export function getMergedGenres(entity: {
    genres?: unknown;
    userGenres?: unknown;
}): string[] {
    const user = parseGenreList(entity.userGenres).filter(
        (g): g is string => typeof g === "string" && g.trim() !== "",
    );
    if (user.length > 0) return [...new Set(user)];
    return [...new Set(parseGenreList(entity.genres))] as string[];
}

/** The enriched genres alone, so an editor can show what clearing an edit reverts to. */
export function getCanonicalGenres(entity: { genres?: unknown }): string[] {
    return parseGenreList(entity.genres).filter((g): g is string => typeof g === "string");
}

/** True when any of the given override fields holds a value (blank text and [] do not count). */
export function hasAnyOverride(fields: Record<string, unknown>): boolean {
    return Object.values(fields).some((value) =>
        Array.isArray(value)
            ? value.length > 0
            : typeof value === "string"
              ? value.trim() !== ""
              : value !== null && value !== undefined,
    );
}

/**
 * Get display summary for an artist
 * User override takes precedence over canonical summary
 */
export function getArtistDisplaySummary(artist: {
    userSummary?: string | null;
    summary?: string | null;
}): string | null {
    return overrideOr(artist.userSummary, artist.summary ?? null);
}
