// Mappers from Prisma models to Subsonic response shapes. `@_` marks XML
// attributes for fast-xml-parser; subsonicResponse.ts strips it for JSON.
import { Request, Response } from "express";
import { subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { logger } from "../../utils/logger";
import { overrideOr } from "../../utils/metadataOverrides";
import { knownAudioMimeForPath } from "../../utils/audioMime";
import path from "path";

export type ArtistRow = {
    id: string;
    name: string;
    displayName: string | null;
    heroUrl: string | null;
    albumCount?: number;
};

export type AlbumRow = {
    id: string;
    title: string;
    displayTitle: string | null;
    year: number | null;
    coverUrl: string | null;
    userCoverUrl?: string | null;
    artistId: string;
    songCount?: number;
    duration?: number;
    genre?: string | null;
    /** When the album entered the library; AlbumID3 `created` (required by the spec). */
    lastSynced?: Date | string | null;
};

export type TrackRow = {
    id: string;
    title: string;
    trackNo: number | null;
    discNumber: number | null;
    duration: number | null;
    filePath?: string | null;
    mime: string | null;
    /** Bytes. 64-bit in the database (a file can pass 2 GiB); raw queries hand it over as a bigint. */
    fileSize: bigint | number | null;
};

export function mapArtist(a: ArtistRow) {
    return {
        "@_id": a.id,
        "@_name": overrideOr(a.displayName, a.name),
        "@_albumCount": a.albumCount ?? 0,
        "@_coverArt": `ar-${a.id}`,
        // Only an absolute URL is a usable image address; a stored "native:..."
        // path is not, and clients fall back to getCoverArt with coverArt.
        "@_artistImageUrl": publicImageUrl(a.heroUrl),
    };
}

/** The value when it is an http(s) URL a client can load, else undefined. */
export function publicImageUrl(url: string | null | undefined): string | undefined {
    return url && /^https?:\/\//i.test(url) ? url : undefined;
}

function isoDate(value: Date | string | null | undefined): string | undefined {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function mapAlbum(album: AlbumRow, artistName: string) {
    return {
        "@_id": album.id,
        "@_name": overrideOr(album.displayTitle, album.title),
        "@_artist": artistName,
        "@_artistId": album.artistId,
        "@_coverArt": album.id,
        "@_songCount": album.songCount ?? 0,
        "@_duration": album.duration !== undefined ? Math.round(album.duration) : 0,
        "@_year": album.year || undefined,
        "@_genre": album.genre || undefined,
        "@_created": isoDate(album.lastSynced),
    };
}

export function mapSong(
    track: TrackRow,
    album: { id: string; title: string; displayTitle: string | null; year: number | null },
    artistName: string,
    artistId: string,
    genre?: string | null
) {
    // stream.view sends the Content-Type of the file extension, so advertise
    // that type here; the scanner's codec label is only a fallback.
    const fileMime = track.filePath ? knownAudioMimeForPath(track.filePath) : null;
    const contentType = fileMime ?? normalizeMime(track.mime) ?? "audio/mpeg";
    return {
        "@_id": track.id,
        "@_parent": album.id,
        "@_title": track.title,
        "@_album": overrideOr(album.displayTitle, album.title),
        "@_artist": artistName,
        "@_isDir": false,
        "@_coverArt": album.id,
        "@_duration": track.duration ? Math.round(track.duration) : 0,
        "@_bitRate": estimateBitrateFromMime(contentType),
        "@_track": track.trackNo || undefined,
        "@_discNumber": track.discNumber ?? undefined,
        "@_year": album.year || undefined,
        "@_size": track.fileSize == null ? undefined : Number(track.fileSize),
        "@_contentType": contentType,
        "@_suffix": fileMime ? path.extname(track.filePath!).slice(1).toLowerCase() : mimeToSuffix(contentType),
        "@_albumId": album.id,
        "@_artistId": artistId,
        "@_type": "music",
        "@_genre": genre || undefined,
    };
}

// Extract the first genre string from an artist's enriched genre array.
// Prefers userGenres override; falls back to enrichment genres.
// Tags starting with "_" are internal markers (e.g. "_no_mood_tags") — filtered out.
export function firstArtistGenre(genres: unknown, userGenres: unknown): string | undefined {
    const arr = ((userGenres as string[] | null)?.length
        ? (userGenres as string[])
        : (genres as string[] | null)) ?? [];
    return arr.find((g) => g && !g.startsWith("_"));
}

// Normalize codec names stored by the library scanner (e.g. "FLAC", "MPEG 1 Layer 3")
// to proper MIME types expected by Subsonic clients.
function normalizeMime(mime: string | null): string | null {
    if (!mime) return null;
    const upper = mime.toUpperCase();
    if (upper === "FLAC") return "audio/flac";
    // music-metadata labels AAC/ALAC in an MP4 container "MPEG-4/AAC" etc.:
    // that is not MP3, so test it before the generic MPEG prefix.
    if (upper.startsWith("MPEG-4")) return "audio/mp4";
    if (upper.startsWith("MPEG")) return "audio/mpeg";
    if (upper === "AAC") return "audio/aac";
    if (upper === "OGG" || upper.startsWith("VORBIS")) return "audio/ogg";
    if (upper === "OPUS") return "audio/opus";
    if (upper === "WAV") return "audio/wav";
    if (upper === "ALAC" || upper === "M4A") return "audio/mp4";
    return mime; // already a proper MIME type or unknown
}

function estimateBitrateFromMime(mime: string | null): number {
    const m = normalizeMime(mime);
    if (!m) return 192;
    if (m.includes("flac")) return 900;
    if (m.includes("wav")) return 1400;
    if (m.includes("aac") || m.includes("mp4")) return 256;
    if (m.includes("ogg") || m.includes("vorbis")) return 192;
    if (m.includes("opus")) return 128;
    return 192;
}

function mimeToSuffix(mime: string | null): string {
    const m = normalizeMime(mime);
    if (!m) return "mp3";
    const map: Record<string, string> = {
        "audio/flac": "flac",
        "audio/x-flac": "flac",
        "audio/ogg": "ogg",
        "audio/vorbis": "ogg",
        "audio/mp4": "m4a",
        "audio/aac": "aac",
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/opus": "opus",
    };
    return map[m] || "mp3";
}

/**
 * Subsonic clients send format=mp3/flac/m4a, while the music scanner may store
 * MIME (audio/mpeg, audio/flac) or codec labels (MPEG 1 Layer 3, FLAC).
 * Comparing strings directly falsely requests a transcode of an identical
 * source format. Only recognize known audio types; never assume an unknown
 * MIME is MP3 because mimeToSuffix's presentation fallback says "mp3".
 */
export function canDirectPlayRequestedFormat(
    sourceMime: string | null,
    requestedFormat: string | undefined,
): boolean {
    const wanted = (requestedFormat ?? "").trim().toLowerCase();
    if (!wanted || wanted === "raw") return true;

    const source = normalizeMime(sourceMime)?.split(";", 1)[0].trim().toLowerCase();
    if (!source) return false;

    const requestedMime = normalizeMime(wanted)?.split(";", 1)[0].trim().toLowerCase();
    if (wanted === source || requestedMime === source) return true;

    // Only use a file suffix after confirming the MIME was recognized.
    const knownAudioMime = new Set([
        "audio/mpeg", "audio/mp3", "audio/flac", "audio/x-flac",
        "audio/aac", "audio/ogg", "audio/vorbis", "audio/opus",
        "audio/wav", "audio/x-wav", "audio/mp4",
    ]);
    return knownAudioMime.has(source) && wanted === mimeToSuffix(source);
}

/**
 * The best quality that stays within the client's `maxBitRate` cap (kbps):
 * high = 320, medium = 192, low = 128. 0 or absent means no limit. A cap
 * below 128 still gets low, the smallest Kima makes.
 */
export function bitrateToQuality(
    maxBitRate: string | undefined
): "original" | "high" | "medium" | "low" {
    const br = parseInt(maxBitRate || "0", 10);
    if (!Number.isFinite(br) || br <= 0) return "original";
    if (br >= 320) return "high";
    if (br >= 192) return "medium";
    return "low";
}

export function wrap(fn: (req: Request, res: Response) => Promise<void | Response>) {
    return (req: Request, res: Response) => {
        fn(req, res).catch((err: unknown) => {
            // Unexpected database/provider errors belong in server logs only.
            // Subsonic clients get the protocol envelope, not internal details.
            logger.error("[Subsonic] Unhandled route error", err);
            if (!res.headersSent) {
                subsonicError(req, res, SubsonicError.GENERIC, "Internal server error");
            }
        });
    };
}

export function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

export function parseIntParam(raw: string | undefined, defaultVal: number): number {
    if (raw === undefined || raw === "") return defaultVal;
    const n = parseInt(raw, 10);
    return isNaN(n) ? defaultVal : n;
}

export function parseRepeatedQueryParam(raw: unknown): string[] {
    return Array.isArray(raw) ? (raw as string[]) : raw ? [raw as string] : [];
}
