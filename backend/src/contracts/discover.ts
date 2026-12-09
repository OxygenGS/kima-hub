// Discover Weekly and Release Radar: music from outside the library, suggested to the account. Both are
// read-only for an account that may not request albums (`permissions.requestAlbums` in the bootstrap).

import { z } from "zod";
import { count, isoDateTime } from "./common";

const suggestion = {
    title: z.string(),
    /** Names, not objects: a suggested album need not be in the library. */
    artist: z.string(),
    album: z.string(),
    /** The album's MusicBrainz release-group id. It is NOT a library album id: do not ask the library for it. */
    albumId: z.string(),
    /** 0 to 1: how close the album is to what the account listens to. Null when the server did not keep it. */
    similarity: z.number().nullable(),
    /** "high", "medium", "explore" or "wildcard" today; treat a value you do not know as no label. */
    tier: z.string().nullable(),
};

/**
 * `GET /api/discover/current`: the account's newest Discover Weekly. `weekStart` and `weekEnd` bound
 * the week it was made for. `stale` is true when that week is before the current one: the list is last
 * week's (or older) and a new one has not been made yet. An account that never had one gets empty
 * lists, with status 200.
 *
 * `tracks` holds two kinds of entry, told apart by `available`:
 * - `available: true`: a track that is in the library now. `id` is a library track id and can be played
 *   like any other; `coverUrl` is a cover reference for `GET /api/library/cover-art`, or null.
 * - `available: false` with `isPending: true`: an album that was chosen but has not arrived yet. `id`
 *   (`pending-…`) is NOT a track id, `duration` is 0 and `title` is a placeholder. Show it, do not play it.
 *
 * `unavailable` are albums the server suggested but could not get. Their `id` (`unavailable-…`) is not a
 * track id either. `previewUrl` is a short sample at an outside address when one was found.
 */
export const discoverCurrent = z.object({
    weekStart: isoDateTime,
    weekEnd: isoDateTime,
    stale: z.boolean(),
    tracks: z.array(
        z.object({
            id: z.string(),
            ...suggestion,
            /** The account asked to keep this album. */
            isLiked: z.boolean(),
            likedAt: isoDateTime.nullable(),
            coverUrl: z.string().nullish(),
            available: z.boolean(),
            /** Present, and true, only on an album that has not arrived yet. */
            isPending: z.boolean().optional(),
            /** Whole seconds; 0 for an entry that is not available. */
            duration: z.number(),
        }),
    ),
    unavailable: z.array(
        z.object({
            id: z.string(),
            ...suggestion,
            previewUrl: z.string().nullable(),
            available: z.literal(false),
        }),
    ),
    totalCount: count,
    unavailableCount: count,
});

const release = z.object({
    /** Names the release in this answer only: Lidarr's number today, so a number or text. */
    id: z.union([z.number(), z.string()]),
    title: z.string(),
    artistName: z.string(),
    /** MusicBrainz ids: the release group, and the artist when Lidarr gave one. */
    albumMbid: z.string(),
    artistMbid: z.string().optional(),
    /** A moment in time; only its day matters. */
    releaseDate: z.string(),
    /** A full outside address, or null. */
    coverUrl: z.string().nullable(),
    /** "lidarr" today. */
    source: z.string(),
    /** "upcoming", "released" (out, not in the library) or "available" (in the library). */
    status: z.string(),
    inLibrary: z.boolean(),
    /** Out and not in the library. Whether this account may ask for it is `permissions.requestAlbums`. */
    canDownload: z.boolean(),
});

/**
 * `GET /api/releases/radar?daysBack=<n>&daysAhead=<n>` (30 and 90 unless said otherwise): albums by the
 * artists Lidarr follows. `upcoming` is sorted soonest first, `recent` newest first.
 *
 * A server without a configured Lidarr answers 200 with both lists empty and both counts 0;
 * `capabilities.releaseRadar` in the bootstrap says so beforehand.
 */
export const releaseRadar = z.object({
    upcoming: z.array(release),
    recent: z.array(release),
    monitoredArtistCount: count,
    similarArtistCount: count,
});

/**
 * `POST /api/releases/download/:albumMbid` with `{ artistName, albumTitle }`, both taken from the radar
 * entry: asks the server to get the album. The answer comes at once; the download goes on afterwards,
 * and its end shows up as a notification. Asking again while it runs is the same answer with the same
 * `jobId`. An account without the permission to request albums gets 403 (see `releaseDownloadRefused`).
 */
export const releaseDownloadStarted = z.object({
    success: z.literal(true),
    jobId: z.string(),
    message: z.string(),
});

/** 403: the account may not request albums. `permission` names the missing permission ("canRequestAlbums"). */
export const releaseDownloadRefused = z.object({
    error: z.string(),
    permission: z.string(),
});
