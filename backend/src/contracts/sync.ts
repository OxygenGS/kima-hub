// The saved queue an account shares between its devices, likes, and the stream of events.

import { z } from "zod";
import { count, isoDateTime } from "./common";
import { trackWithAlbum } from "./library";

const page = {
    total: count,
    offset: count,
    limit: count,
};

/** The answer to liking and to taking a like away. `likedAt` is null when the track is not liked. */
export const likeState = z.object({
    trackId: z.string(),
    liked: z.boolean(),
    likedAt: isoDateTime.nullable(),
});

/** Newest like first. The same rows a Subsonic client reads as "starred". */
export const likedTrackList = z.object({
    tracks: z.array(trackWithAlbum.extend({ likedAt: isoDateTime })),
    ...page,
});

/** Every liked track's id, newest like first: enough to draw the hearts in any list. */
export const likedTrackIds = z.object({
    ids: z.array(z.string()),
    total: count,
});

/** One entry of the saved queue, as the client that saved it described it. */
const queueEntry = z.object({
    id: z.string(),
    title: z.string(),
    /** Whole seconds; 0 when the saving client did not know. */
    duration: z.number(),
    artist: z.object({ id: z.string(), name: z.string() }).nullable(),
    album: z.object({ id: z.string(), title: z.string(), coverArt: z.string().nullable() }).nullable(),
});

const playbackSummary = {
    /** "track", "audiobook" or "podcast"; an app that plays only music leaves the other two alone. */
    playbackType: z.string(),
    trackId: z.string().nullable(),
    currentIndex: count,
    isShuffle: z.boolean(),
    /** Milliseconds into the current item, as the last writer reported it. 0 when it did not say. */
    position: count,
    /** A name the last writer gave itself; null when it gave none. */
    changedBy: z.string().nullable(),
    /** Names this version of the state. Send it back as `baseUpdatedAt` to write only on what was seen. */
    updatedAt: isoDateTime,
};

/**
 * `GET /api/playback-state`. The answer is `null` when nothing is saved. With `?since=<updatedAt>` an
 * unchanged state answers `{ "unchanged": true, "updatedAt": … }` instead.
 */
export const playbackState = z.object({
    ...playbackSummary,
    queue: z.array(queueEntry).nullable(),
});

/** `POST /api/playback-state?compact=1`: the state without the queue. */
export const playbackStateSaved = z.object(playbackSummary);

/** 409: another device wrote after the `baseUpdatedAt` that was sent. Read the state, merge, write again. */
export const playbackStateConflict = z.object({
    error: z.string(),
    updatedAt: isoDateTime,
});

/**
 * Exchanged for an event stream at `GET /api/events?ticket=<ticket>`; valid once, for half a minute.
 *
 * The stream is `text/event-stream`. Each event is one `data:` line holding a JSON object with a `type`
 * and, next to it, that event's own fields. The first is `{ "type": "connected" }`; a comment line keeps
 * the connection open every half minute. There are many types and new ones appear: skip one you do not
 * know. An event says that something changed, never the whole of it, so read the list again after one.
 * The types an app may rely on:
 *
 * - `playback-state:updated` with `updatedAt` and `changedBy`: the saved queue changed (since level 2).
 * - `notification` with `id`, `notificationType`, `title` and, when there is one, `message`: a new
 *   notification for this account, or an old one that came back unread (since level 4).
 * - `notification:read` with `id`: that notification was read; without `id`: all of them were (since
 *   level 4).
 * - `notification:cleared` with `id`: that notification left the list; without `id`: all of them did
 *   (since level 4).
 */
export const eventTicket = z.object({
    ticket: z.string(),
});
