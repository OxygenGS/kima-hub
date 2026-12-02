/**
 * The home page's genre shelf: the most common artist genres across owned
 * library tracks. Cached in Redis because it scans every library track; the
 * cache is dropped when a library scan completes and otherwise expires after
 * GENRES_CACHE_TTL_SECONDS, which also bounds staleness after enrichment
 * rewrites artist genres.
 */

import { prisma } from "../utils/db";
import { redisClient } from "../utils/redis";
import { logger } from "../utils/logger";

export interface LibraryGenre {
    genre: string;
    count: number;
}

export const GENRES_CACHE_KEY = "library:genres:v1";
const GENRES_CACHE_TTL_SECONDS = 10 * 60;
const MIN_TRACKS = 15;

/**
 * Counts owned tracks per lower-cased artist genre. A track belongs to exactly
 * one album and an album to exactly one artist, so counting each artist's
 * library tracks once and summing them per distinct genre gives the same number
 * as COUNT(DISTINCT track) over the artist x genre x track join, without
 * fanning every track out across its artist's genres.
 */
async function computeLibraryGenres(): Promise<LibraryGenre[]> {
    const rows = await prisma.$queryRaw<{ genre: string; track_count: bigint }[]>`
        WITH artist_tracks AS (
            SELECT a."artistId" AS artist_id, count(*) AS n
            FROM "Album" a
            JOIN "Track" t ON t."albumId" = a.id
            WHERE a.location = 'LIBRARY'
            GROUP BY a."artistId"
        ),
        artist_genres AS (
            SELECT DISTINCT ar.id AS artist_id, LOWER(g.genre) AS genre
            FROM "Artist" ar
            JOIN artist_tracks at ON at.artist_id = ar.id
            CROSS JOIN LATERAL jsonb_array_elements_text(ar.genres::jsonb) AS g(genre)
            WHERE ar.genres IS NOT NULL
        )
        SELECT ag.genre AS genre, SUM(at.n)::bigint AS track_count
        FROM artist_genres ag
        JOIN artist_tracks at ON at.artist_id = ag.artist_id
        GROUP BY ag.genre
        HAVING SUM(at.n) >= ${MIN_TRACKS}
        ORDER BY track_count DESC, ag.genre ASC
        LIMIT 20
    `;

    // A "genre" that is really an artist's name is a tagging accident, not a shelf.
    const artists = await prisma.artist.findMany({
        select: { name: true, normalizedName: true },
    });
    const artistNames = new Set(
        artists.flatMap((a) =>
            [a.name.toLowerCase(), a.normalizedName?.toLowerCase()].filter(Boolean),
        ),
    );

    return rows
        .map((row) => ({ genre: row.genre, count: Number(row.track_count) }))
        .filter((g) => !artistNames.has(g.genre.toLowerCase()));
}

export async function getLibraryGenres(): Promise<LibraryGenre[]> {
    try {
        const cached = await redisClient.get(GENRES_CACHE_KEY);
        if (cached) return JSON.parse(cached) as LibraryGenre[];
    } catch (error) {
        logger.debug("[Genres] cache read failed, computing:", error);
    }

    const genres = await computeLibraryGenres();
    try {
        await redisClient.setex(GENRES_CACHE_KEY, GENRES_CACHE_TTL_SECONDS, JSON.stringify(genres));
    } catch (error) {
        logger.debug("[Genres] cache write failed:", error);
    }
    return genres;
}

/** Drop the cached shelf; the next home page visit recomputes it. Never throws. */
export async function invalidateLibraryGenres(): Promise<void> {
    try {
        await redisClient.del(GENRES_CACHE_KEY);
    } catch (error) {
        logger.warn("[Genres] could not clear the genre cache:", error);
    }
}
