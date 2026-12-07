// Searching the library.

import { z } from "zod";

const artwork = z.string().nullable();

/**
 * `GET /api/search?q=<text>&type=all|artists|albums|tracks&limit=<1..100>`. Best match first in each
 * list. The answer also carries `audiobooks`, `podcasts` and `episodes`, which are not under contract yet.
 */
export const searchResults = z.object({
    artists: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            mbid: z.string().nullable(),
            /** A picture reference, for `GET /api/library/cover-art`. */
            heroUrl: artwork,
        }),
    ),
    albums: z.array(
        z.object({
            id: z.string(),
            title: z.string(),
            artistId: z.string(),
            year: z.number().int().nullable(),
            coverArt: artwork,
            artist: z.object({ id: z.string(), name: z.string() }),
        }),
    ),
    tracks: z.array(
        z.object({
            id: z.string(),
            title: z.string(),
            displayTitle: z.string().nullable(),
            albumId: z.string(),
            /** Whole seconds. */
            duration: z.number().int(),
            trackNo: z.number().int(),
            displayTrackNo: z.number().int().nullable(),
            discNumber: z.number().int().nullable(),
            discSubtitle: z.string().nullable(),
            album: z.object({
                id: z.string(),
                title: z.string(),
                displayTitle: z.string().nullable(),
                artistId: z.string(),
                coverArt: artwork,
                artist: z.object({ id: z.string(), name: z.string() }),
            }),
        }),
    ),
});
