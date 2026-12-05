/**
 * Shared Prisma `select` fragments for tracks on list and detail responses.
 *
 * A full Track row carries the AcoustID fingerprint (~3.5 kB), the server-side
 * file path and the analysis pipeline's bookkeeping. None of it is read by a
 * client, and on a 1,000-track playlist it was over half of the payload. These
 * fragments name what clients do read, so new pipeline columns stay private by
 * default instead of leaking into every list.
 */
import type { Prisma } from "@prisma/client";
import { AUDIO_FEATURE_SELECT } from "./audioFeatures";

/**
 * What the web UI (and the native apps that share its API) read from a track in
 * a list: identity, display metadata and overrides, availability, and the 15
 * audio-feature columns behind `audioFeatures`. Deliberately excludes
 * `acoustidFingerprint` and `filePath`.
 */
export const TRACK_LIST_SELECT = {
    id: true,
    albumId: true,
    title: true,
    trackNo: true,
    discNumber: true,
    discSubtitle: true,
    duration: true,
    mime: true,
    fileSize: true,
    fileModified: true,
    displayTitle: true,
    displayTrackNo: true,
    hasUserOverrides: true,
    isrc: true,
    recordingMbid: true,
    corrupt: true,
    missingSince: true,
    analysisStatus: true,
    vibeAnalysisStatus: true,
    loudness: true,
    updatedAt: true,
    ...AUDIO_FEATURE_SELECT,
} as const satisfies Prisma.TrackSelect;

/** Exactly the columns `mapSong` in routes/subsonic/mappers.ts reads. */
export const SUBSONIC_SONG_SELECT = {
    id: true,
    title: true,
    // mapSong derives contentType and suffix from the file extension, which is
    // what stream.view sends; the scanner's codec label ("PCM", "MPEG 1 Layer 3")
    // is not a MIME type.
    filePath: true,
    trackNo: true,
    discNumber: true,
    duration: true,
    mime: true,
    fileSize: true,
} as const satisfies Prisma.TrackSelect;

/** The album columns `mapSong` reads. */
export const SUBSONIC_SONG_ALBUM_SELECT = {
    id: true,
    title: true,
    displayTitle: true,
    year: true,
} as const satisfies Prisma.AlbumSelect;

/** What a stream or prewarm request needs to find and validate the file. */
export const TRACK_STREAM_SELECT = {
    id: true,
    filePath: true,
    fileModified: true,
    missingSince: true,
} as const satisfies Prisma.TrackSelect;
