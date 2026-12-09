// What to listen to next: radio, mixes, Flow, similar tracks, the home screen, and a track's lyrics.
//
// These answers come from different corners of the server and name a track's cover differently
// (`coverArt` in some, `coverUrl` in others). Each schema says which one its answer carries; both hold
// the same kind of reference, fetched through `GET /api/library/cover-art`.

import { z } from "zod";
import { count, isoDateTime } from "./common";

const artwork = z.string().nullable();

const artistName = z.object({
    id: z.string(),
    name: z.string(),
});

/** A track as radio and Flow describe it: enough to queue and show it. `duration` is whole seconds. */
const queuedTrack = {
    id: z.string(),
    title: z.string(),
    duration: z.number().int(),
    artist: artistName,
    album: z.object({ id: z.string(), title: z.string(), coverArt: artwork }),
};

/**
 * `GET /api/library/radio?type=<kind>&value=<what>&limit=<n>`: tracks in a random order, at most 100.
 * Kinds: `all`, `discovery`, `favorites`, `workout`, `decade` (value: the first year, 1990), `genre`
 * (value: a genre name), `mood` (value: happy, melancholy, chill, intense, dance, high-energy,
 * acoustic, instrumental) and `artist` (value: an artist id). The list is empty when nothing fits.
 */
export const radioTracks = z.object({
    tracks: z.array(z.object({ ...queuedTrack, trackNo: z.number().int() })),
});

/** `GET /api/library/genres`: the genres a radio station can be started from, largest first. */
export const genreList = z.object({
    genres: z.array(z.object({ genre: z.string(), count })),
});

/** `GET /api/library/decades`: the decades with enough tracks for a station. `decade` is its first year. */
export const decadeList = z.object({
    decades: z.array(z.object({ decade: z.number().int(), count })),
});

const mix = {
    /** Names the mix until the mixes are made anew (daily, or on request). Not a lasting id. */
    id: z.string(),
    /** What kind of mix it is; new kinds appear over time. Shown nowhere, safe to ignore. */
    type: z.string(),
    name: z.string(),
    description: z.string(),
    trackIds: z.array(z.string()),
    /** Up to four cover references to build a tile from. */
    coverUrls: z.array(z.string()),
    trackCount: count,
};

/** `GET /api/mixes`: the answer is the array itself. Made for the account, renewed once a day. */
export const mixList = z.array(z.object(mix));

/** A track inside a mix. Its cover is `album.coverUrl`. */
const mixTrack = z.object({
    id: z.string(),
    albumId: z.string(),
    title: z.string(),
    displayTitle: z.string().nullable(),
    trackNo: z.number().int(),
    displayTrackNo: z.number().int().nullable(),
    discNumber: z.number().int().nullable(),
    duration: z.number().int(),
    corrupt: z.boolean(),
    missingSince: isoDateTime.nullable(),
    loudness: z.number().nullable(),
    album: z.object({
        id: z.string(),
        artistId: z.string(),
        title: z.string(),
        displayTitle: z.string().nullable(),
        coverUrl: artwork,
        artist: artistName,
    }),
});

/** `GET /api/mixes/:id`: one mix with its tracks, in the mix's order. 404 once the mixes were made anew. */
export const mixDetail = z.object({ ...mix, tracks: z.array(mixTrack) });

/** `GET /api/mixes/mood/buckets/presets`: the answer is the array itself. `id` is the mood to ask a mix for. */
export const moodPresets = z.array(
    z.object({
        id: z.string(),
        name: z.string(),
        /** How many tracks of the library carry this mood. A mix needs at least eight. */
        trackCount: count,
    }),
);

/** `GET /api/mixes/mood/buckets/:mood`: a fresh mix for one mood; asking again gives another. */
export const moodMix = z.object({
    id: z.string(),
    mood: z.string(),
    name: z.string(),
    description: z.string(),
    trackIds: z.array(z.string()),
    coverUrls: z.array(z.string()),
    trackCount: count,
    tracks: z.array(mixTrack),
});

/**
 * `POST /api/vibe/flow`: an endless listening session, a batch at a time. Send `seedTrackId` to start
 * from a track (left out: the server picks one from what was played last), `limit` (1 to 30) and
 * `excludeTrackIds` (what is already queued, at most 250) to get the next batch.
 */
export const flowTracks = z.object({
    seedTrackId: z.string().nullable(),
    tracks: z.array(
        z.object({
            ...queuedTrack,
            /** Why the track is here ("seed", "similar", "favorite", …); new reasons appear over time. */
            reason: z.string(),
            /** What the account said about this track in Flow: "more", "less", or null for nothing. */
            feedback: z.string().nullable(),
        }),
    ),
});

/**
 * `PUT /api/vibe/flow/feedback` with `{ trackId, choice: "more" | "less" }`, and
 * `DELETE /api/vibe/flow/feedback/:trackId`, which answers with `feedback: null`. A track marked "less"
 * is left out of every later Flow. This is not a like.
 */
export const flowFeedback = z.object({
    trackId: z.string(),
    feedback: z.string().nullable(),
});

/**
 * `GET /api/vibe/similar/:trackId?limit=<n>`: tracks that sound like this one, nearest first. Its cover
 * is `album.coverUrl`. A track that has not been analysed yet answers 404 instead.
 */
export const similarTracks = z.object({
    sourceTrackId: z.string(),
    tracks: z.array(
        z.object({
            id: z.string(),
            title: z.string(),
            duration: z.number().int(),
            /** 0 to 1; 1 is the same sound. */
            similarity: z.number(),
            artist: artistName,
            album: z.object({ id: z.string(), title: z.string(), coverUrl: artwork }),
        }),
    ),
});

/**
 * `POST /api/vibe/search` with `{ query, limit }`: tracks whose sound fits a description in words ("slow
 * piano at night"), best first. `query` is 2 to 500 characters; `limit` is 1 to 100, 20 when left out.
 * There is always an answer of up to `limit` tracks, also for words that fit nothing well: `similarity`
 * compares the tracks of one answer with each other and says nothing between two queries. Only tracks
 * the analyser has heard can be found. A track's cover is `album.coverUrl`.
 *
 * The words are turned into a sound by the analyser, which may take seconds and may not be running: then
 * the answer is 504 with an `error` (see `vibe.search.unavailable`). `capabilities.vibe` in the bootstrap
 * says whether this search is worth offering.
 */
export const vibeSearch = z.object({
    /** The query as the server used it: trimmed. */
    query: z.string(),
    tracks: z.array(
        z.object({
            id: z.string(),
            title: z.string(),
            duration: z.number().int(),
            trackNo: z.number().int(),
            /** 0 to 1; higher fits better. */
            similarity: z.number(),
            artist: artistName,
            album: z.object({ id: z.string(), title: z.string(), coverUrl: artwork }),
        }),
    ),
});

/**
 * A track as a journey describes it. Unlike search and similar tracks it is flat: the album and the
 * artist are plain fields, not objects. `duration` is whole seconds; `albumCoverUrl` is a cover
 * reference for `GET /api/library/cover-art`, or null.
 */
const journeyTrack = z.object({
    id: z.string(),
    title: z.string(),
    duration: z.number().int(),
    albumId: z.string(),
    albumTitle: z.string(),
    albumCoverUrl: artwork,
    artistId: z.string(),
    artistName: z.string(),
});

/**
 * `POST /api/vibe/path` with `{ startTrackId, endTrackId, length, mode }`: a journey from one track to
 * another through tracks that lead from the sound of the first to the sound of the second. `path` holds
 * the tracks in between, in order, without the two ends: play `startTrack`, then `path`, then `endTrack`.
 *
 * `length` is how many tracks to put in between: optional, and held to 5 to 50 (a smaller or larger
 * number is not refused but pulled into that range). Left out, the server chooses by how far apart the
 * two tracks are. A small library gives fewer than asked. `mode` is "smooth" (the default) or
 * "discovery", which takes less obvious steps and so differs from one request to the next.
 *
 * 400 with an `error` to show when the two tracks are the same, are too alike for a journey, or one of
 * them has not been analysed yet (see `vibe.path.not-analysed`).
 */
export const vibePath = z.object({
    startTrack: journeyTrack,
    endTrack: journeyTrack,
    path: z.array(journeyTrack),
    metadata: z.object({
        /** The tracks in `path` plus the two ends. */
        totalTracks: count,
        /** 0 to 2: how far apart the two ends sound. */
        embeddingDistance: z.number(),
        averageStepSize: z.number(),
        mode: z.string(),
    }),
});

/**
 * `GET /api/library/tracks/:id/lyrics`. `syncedLyrics` is LRC text: lines of `[mm:ss.xx] words`. Both
 * are null when the track has none (`source` is then "none"). The first request for a track may take
 * several seconds, because the server looks the lyrics up elsewhere.
 */
export const trackLyrics = z.object({
    plainLyrics: z.string().nullable(),
    syncedLyrics: z.string().nullable(),
    /** "embedded", "lrclib" or "none" today; treat a value you do not know as lyrics from somewhere. */
    source: z.string(),
});

/**
 * `GET /api/library/recently-listened?limit=<n>`: what the account listened to last, newest first.
 * An entry is an artist, an audiobook or a podcast (`type`); an app that plays only music shows the
 * artists and skips the rest, and skips a type it does not know.
 */
export const recentlyListened = z.object({
    items: z.array(
        z.object({
            id: z.string(),
            type: z.string(),
            name: z.string(),
            coverArt: artwork,
            lastPlayedAt: isoDateTime,
        }),
    ),
});

/** `GET /api/library/recently-added?limit=<n>`: artists whose albums came into the library last. */
export const recentlyAdded = z.object({
    artists: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            coverArt: artwork,
            albumCount: count,
        }),
    ),
});

/** `PUT /api/settings/language` with `{ language }`: "en", "nl", "de", "fr", "es", or null for no choice. */
export const languageSaved = z.object({
    language: z.string().nullable(),
});
