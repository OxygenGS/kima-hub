import { firstArtwork } from "@/lib/effectiveArtwork";
import { effectiveGenres, overrideOr } from "@/lib/metadataEdit";
/**
 * Hook for computing display values from override/canonical fields
 * Pattern: displayValue = userOverride ?? canonicalValue (a blank override counts as unset)
 */

interface ArtistDisplayData {
    name: string;
    summary: string | null;
    heroUrl: string | null;
    genres: string[];
    hasUserOverrides: boolean;
    // Original values for tooltip/reset display
    originalName?: string;
    originalSummary?: string | null;
}

interface AlbumDisplayData {
    title: string;
    year: number | null;
    coverUrl: string | null;
    genres: string[];
    hasUserOverrides: boolean;
    // Original values for tooltip/reset display
    originalTitle?: string;
    originalYear?: number | null;
}

interface ArtistMetadata {
    name?: string;
    displayName?: string | null;
    summary?: string | null;
    bio?: string | null;
    userSummary?: string | null;
    heroUrl?: string | null;
    userHeroUrl?: string | null;
    image?: string | null;
    genres?: string[];
    /** The enriched genres alone; `genres` may already be the edited list. */
    canonicalGenres?: string[];
    tags?: string[];
    userGenres?: string[] | null;
    hasUserOverrides?: boolean;
}

interface AlbumMetadata {
    title?: string;
    displayTitle?: string | null;
    year?: number | null;
    displayYear?: number | null;
    coverUrl?: string | null;
    userCoverUrl?: string | null;
    genres?: string[];
    userGenres?: string[] | null;
    hasUserOverrides?: boolean;
}

/** The artist's enriched genres, without the user's edit. */
export function artistCanonicalGenres(artist: ArtistMetadata): string[] {
    return artist.canonicalGenres ?? artist.genres ?? artist.tags ?? [];
}

/**
 * Compute display data for an artist. An edited genre list is the complete list,
 * so it replaces the enriched genres rather than adding to them.
 */
export function getArtistDisplayData(artist: ArtistMetadata | null): ArtistDisplayData {
    if (!artist) {
        return {
            name: "Unknown Artist",
            summary: null,
            heroUrl: null,
            genres: [],
            hasUserOverrides: false,
        };
    }

    const hasName = overrideOr(artist.displayName, null) !== null;
    const hasSummary = overrideOr(artist.userSummary, null) !== null;
    return {
        name: overrideOr(artist.displayName, artist.name ?? "Unknown Artist"),
        summary: overrideOr(artist.userSummary, artist.summary ?? artist.bio ?? null),
        heroUrl: firstArtwork(artist.userHeroUrl, artist.heroUrl, artist.image),
        genres: effectiveGenres(artist.userGenres, artistCanonicalGenres(artist)),
        hasUserOverrides: artist.hasUserOverrides ?? false,
        originalName: hasName ? artist.name : undefined,
        originalSummary: hasSummary
            ? (artist.summary ?? artist.bio ?? undefined)
            : undefined,
    };
}

/**
 * Compute display data for an album. An edited genre list replaces the enriched genres.
 */
export function getAlbumDisplayData(album: AlbumMetadata | null): AlbumDisplayData {
    if (!album) {
        return {
            title: "Unknown Album",
            year: null,
            coverUrl: null,
            genres: [],
            hasUserOverrides: false,
        };
    }

    return {
        title: overrideOr(album.displayTitle, album.title ?? "Unknown Album"),
        year: album.displayYear ?? album.year ?? null,
        coverUrl: firstArtwork(album.userCoverUrl, album.coverUrl),
        genres: effectiveGenres(album.userGenres, album.genres),
        hasUserOverrides: album.hasUserOverrides ?? false,
        originalTitle: overrideOr(album.displayTitle, null) !== null ? album.title : undefined,
        originalYear:
            album.displayYear !== undefined && album.displayYear !== null
                ? album.year
                : undefined,
    };
}
