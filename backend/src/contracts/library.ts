// Browsing the music library: artists, albums and tracks.

import { z } from "zod";
import { count, isoDateTime } from "./common";

/**
 * A cover or picture reference, not a URL. Fetch it through
 * `GET /api/library/cover-art?url=<reference>&size=<pixels>`.
 */
const artwork = z.string().nullable();

const page = {
    total: count,
    offset: count,
    limit: count,
};

/** Show `displayTitle` when it is set, else `title`; the same for the year. */
export const album = z.object({
    id: z.string(),
    rgMbid: z.string(),
    artistId: z.string(),
    title: z.string(),
    displayTitle: z.string().nullable(),
    year: z.number().int().nullable(),
    displayYear: z.number().int().nullable(),
    originalYear: z.number().int().nullable(),
    /** "Album", "EP", "Single" and whatever else MusicBrainz names; treat an unknown value as an album. */
    primaryType: z.string(),
    coverArt: artwork,
});

const artistName = z.object({
    id: z.string(),
    name: z.string(),
});

export const track = z.object({
    id: z.string(),
    albumId: z.string(),
    title: z.string(),
    displayTitle: z.string().nullable(),
    trackNo: z.number().int(),
    displayTrackNo: z.number().int().nullable(),
    discNumber: z.number().int().nullable(),
    discSubtitle: z.string().nullable(),
    /** Whole seconds. */
    duration: z.number().int(),
    /**
     * The audio format as the library scanner names it ("FLAC", "MPEG 1 Layer 3"), for display. It is
     * not a media type: the stream's `content-type` header says what the player receives.
     */
    mime: z.string().nullable(),
    /** Size in bytes of the original file, and when it last changed: together they name a version of it. */
    fileSize: z.number().int(),
    fileModified: isoDateTime,
    /** A track plays only when it is neither corrupt nor missing. */
    corrupt: z.boolean(),
    missingSince: isoDateTime.nullable(),
    /** Integrated loudness in LUFS, for volume levelling; null until the track is analysed. */
    loudness: z.number().nullable(),
});

const trackWithAlbum = track.extend({
    album: album.extend({ artist: artistName }),
});

export const artistList = z.object({
    artists: z.array(
        z.object({
            id: z.string(),
            mbid: z.string().nullable(),
            name: z.string(),
            coverArt: artwork,
            albumCount: count,
            trackCount: count,
        }),
    ),
    ...page,
});

export const artistOverview = z.object({
    id: z.string(),
    mbid: z.string().nullable(),
    name: z.string(),
    coverArt: artwork,
    bio: z.string().nullable(),
    canonicalGenres: z.array(z.string()),
    albums: z.array(album.extend({ owned: z.boolean() })),
});

export const albumList = z.object({
    albums: z.array(album.extend({ artist: artistName })),
    ...page,
});

export const albumDetail = album.extend({
    artist: artistName,
    owned: z.boolean(),
    tracks: z.array(track.extend({ isAvailable: z.boolean() })),
});

export const trackList = z.object({
    tracks: z.array(trackWithAlbum),
    ...page,
});

export const trackLoudness = z.object({
    tracks: z.array(
        z.object({
            id: z.string(),
            loudness: z.number().nullable(),
        }),
    ),
});

export { trackWithAlbum };

/**
 * An opaque token for the whole library. While it stays the same, no artist, album or track was added,
 * removed, rescanned or edited, and cached lists still hold. It says that something changed, not what.
 */
export const libraryRevision = z.object({
    revision: z.string().min(1),
});
