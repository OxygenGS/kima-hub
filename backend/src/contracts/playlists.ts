// Reading playlists.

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
