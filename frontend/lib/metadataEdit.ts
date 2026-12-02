/**
 * What the metadata editor sends. The form shows the displayed values, but only the
 * fields the user actually changed are sent, so editing the genres never turns the
 * name, bio or year into frozen copies that hide later enrichment. A field set back
 * to (or cleared to) its canonical value is sent as "no override".
 */

/** The override when it holds text, otherwise the canonical value (blank counts as unset). */
export function overrideOr<T>(override: string | null | undefined, canonical: T): string | T {
    return typeof override === "string" && override.trim() !== "" ? override : canonical;
}

/** The user's genre list when it has entries (it is the complete list), otherwise the canonical one. */
export function effectiveGenres(userGenres: unknown, canonicalGenres: unknown): string[] {
    const user = Array.isArray(userGenres)
        ? userGenres.filter((g): g is string => typeof g === "string" && g.trim() !== "")
        : [];
    if (user.length > 0) return [...new Set(user)];
    return Array.isArray(canonicalGenres)
        ? [...new Set(canonicalGenres.filter((g): g is string => typeof g === "string"))]
        : [];
}

/** Trimmed, non-empty, de-duplicated (case-insensitive) genres in the order given. */
export function cleanGenres(genres: readonly string[] | null | undefined): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of genres ?? []) {
        const genre = raw.trim();
        const key = genre.toLowerCase();
        if (genre === "" || seen.has(key)) continue;
        seen.add(key);
        out.push(genre);
    }
    return out;
}

function sameGenres(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    const keys = new Set(a.map((g) => g.toLowerCase()));
    return b.every((g) => keys.has(g.toLowerCase()));
}

/** A field's state: what the form holds, the enriched value and the stored override. */
export interface FieldState<T> {
    form: T;
    canonical: T | null | undefined;
    override: T | null | undefined;
}

/** The value to send for a text field, or undefined when nothing changes. */
export function textPatch(field: FieldState<string | null | undefined>): string | null | undefined {
    const intended = (field.form ?? "").trim();
    const target = intended === "" || intended === (field.canonical ?? "").trim() ? null : intended;
    const current = typeof field.override === "string" && field.override.trim() !== "" ? field.override.trim() : null;
    return target === current ? undefined : target;
}

/** The value to send for a year, or undefined when nothing changes. */
export function yearPatch(field: FieldState<number | null | undefined>): number | null | undefined {
    const intended = typeof field.form === "number" && Number.isFinite(field.form) ? field.form : null;
    const target = intended === null || intended === (field.canonical ?? null) ? null : intended;
    const current = field.override ?? null;
    return target === current ? undefined : target;
}

/**
 * The genre list to send, or undefined when nothing changes. A non-empty list is
 * the complete list; [] (an emptied field, or exactly the canonical genres) clears
 * the override.
 */
export function genresPatch(field: FieldState<readonly string[] | null | undefined>): string[] | undefined {
    const intended = cleanGenres(field.form);
    const canonical = cleanGenres(field.canonical);
    const target = intended.length === 0 || sameGenres(intended, canonical) ? [] : intended;
    const current = cleanGenres(field.override);
    return target.join("\n") === current.join("\n") ? undefined : target;
}

export interface MetadataFormValues {
    name?: string;
    title?: string;
    bio?: string;
    year?: number | null;
    genres?: string[];
}

export interface MetadataBaseline {
    canonical: { name?: string | null; title?: string | null; bio?: string | null; year?: number | null; genres?: string[] | null };
    override: { name?: string | null; title?: string | null; bio?: string | null; year?: number | null; genres?: string[] | null };
}

/** The override fields to send for an edit: only those that change. */
export function buildMetadataPatch(
    type: "artist" | "album" | "track",
    form: MetadataFormValues,
    baseline: MetadataBaseline,
): Record<string, string | number | string[] | null> {
    const patch: Record<string, string | number | string[] | null> = {};
    const { canonical, override } = baseline;
    if (type === "artist") {
        const name = textPatch({ form: form.name, canonical: canonical.name, override: override.name });
        if (name !== undefined) patch.name = name;
        const bio = textPatch({ form: form.bio, canonical: canonical.bio, override: override.bio });
        if (bio !== undefined) patch.bio = bio;
    } else {
        const title = textPatch({ form: form.title, canonical: canonical.title, override: override.title });
        if (title !== undefined) patch.title = title;
    }
    if (type === "album") {
        const year = yearPatch({ form: form.year, canonical: canonical.year, override: override.year });
        if (year !== undefined) patch.year = year;
    }
    if (type !== "track") {
        const genres = genresPatch({ form: form.genres, canonical: canonical.genres, override: override.genres });
        if (genres !== undefined) patch.genres = genres;
    }
    return patch;
}
