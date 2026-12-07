// Reading playlists, and changing the ones the account owns.

import { z } from "zod";
import { count, isoDateTime } from "./common";
import { trackWithAlbum } from "./library";

const playlist = {
    id: z.string(),
    name: z.string(),
    isPublic: z.boolean(),
    userId: z.string(),
    user: z.object({ username: z.string() }),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    /** Set when the playlist has a picture of its own; changes when that picture does. */
    coverUpdatedAt: isoDateTime.nullable(),
    trackCount: count,
    isOwner: z.boolean(),
    isHidden: z.boolean(),
};

/** The answer is the array itself, newest playlist first. */
export const playlistList = z.array(
    z.object({
        ...playlist,
        /** Up to four entries, enough to build a cover from album pictures. Not the playlist's tracks. */
        items: z.array(
            z.object({
                id: z.string(),
                track: z.object({ album: z.object({ coverUrl: z.string().nullable() }) }),
            }),
        ),
    }),
);

export const playlistDetail = z.object({
    ...playlist,
    /** Filled by rules on the server: its tracks cannot be edited by hand. */
    isSmart: z.boolean(),
    /** Entries that are not in the library yet. They are not in `items`. */
    pendingCount: count,
    items: z.array(
        z.object({
            id: z.string(),
            trackId: z.string(),
            /** Order of the entries: sort by this string, ascending. */
            rank: z.string(),
            type: z.literal("track"),
            track: trackWithAlbum,
        }),
    ),
});

/**
 * `POST /api/playlists` with `{ name, isPublic? }` and `PUT /api/playlists/:id` with `{ name?, isPublic? }`:
 * the playlist as it now is, without its tracks. Only the owner may change a playlist.
 */
export const playlistSaved = z.object({
    id: z.string(),
    userId: z.string(),
    name: z.string(),
    isPublic: z.boolean(),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
});

/** `DELETE /api/playlists/:id`. */
export const playlistDeleted = z.object({
    message: z.string(),
});

/**
 * `POST /api/playlists/:id/items` with `{ trackId }` or `{ trackIds: [...] }` (at most 1000): the tracks
 * are added at the end, in the order given. A track that is already in the playlist is not added twice
 * and counts as a duplicate; an id that is no track is listed in `rejected`. When nothing at all could
 * be added the answer is 404 instead. A playlist filled by rules answers 409 with the code
 * `SMART_PLAYLIST_READ_ONLY` to this and to the two requests below.
 */
export const playlistTracksAdded = z.object({
    added: count,
    duplicated: z.boolean(),
    duplicates: count,
    rejected: z.array(z.string()),
});

/** `DELETE /api/playlists/:id/items/:trackId`: by the track's id, not the entry's. 404 when it was not there. */
export const playlistTrackRemoved = z.object({
    success: z.boolean(),
    removed: count,
});

/**
 * `PATCH /api/playlists/:id/items/:itemId/move` with `{ afterItemId }`: puts one entry directly after
 * another, or first when `afterItemId` is null. Both are ids of entries (`items[].id`), not of tracks.
 * `rank` is the moved entry's new place in the order; no other entry changes.
 */
export const playlistItemMoved = z.object({
    success: z.boolean(),
    rank: z.string(),
});
