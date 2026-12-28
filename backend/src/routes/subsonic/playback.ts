import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { ListenSource } from "@prisma/client";
import { prisma } from "../../utils/db";
import { logger } from "../../utils/logger";
import { ErrorCode, isFileGone } from "../../utils/errors";
import { subsonicOk, subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { getAudioStreamingService } from "../../services/audioStreaming";
import { config } from "../../config";
import { bitrateToQuality, canDirectPlayRequestedFormat, firstArtistGenre, mapSong, parseRepeatedQueryParam, wrap } from "./mappers";
import { audioMimeForPath, isHttpUrl, knownAudioMimeForPath, safeMediaMime } from "../../utils/audioMime";
import { getCachedFilePath } from "../../services/podcastDownload";
import { getLocalImagePathAsync } from "../../services/imageStorage";
import { getOrCreateNativeCoverVariant } from "../../services/nativeCoverVariants";
import { normalizeArtistName } from "../../services/artistIdentity";
import { resolveExistingMusicFile } from "../library/trackPath";
import { recordPlay } from "../../services/playRecording";
import { effectiveAlbumCover, effectiveArtistHero } from "../../utils/effectiveArtwork";
import { requireSubsonicDownloadRight } from "./userHelpers";
import { getLiveState, publicUserId, reportLive } from "../../services/liveListening";
import { overrideOr } from "../../utils/metadataOverrides";

export const playbackRouter = Router();

type Quality = "original" | "high" | "medium" | "low";

interface StreamRequest {
    quality: Quality;
    /** A codec the client asked for with `format=`; empty for none or "raw". */
    format?: string;
}

/**
 * What to serve for `maxBitRate` and `format`. A requested format the source
 * already is plays as it is; any other format is transcoded, and since the
 * transcoder only produces MP3, to MP3 (audio/mpeg, which the response says).
 */
export function resolveStreamRequest(
    sourcePath: string,
    sourceMime: string | null,
    request: StreamRequest,
): { quality: Quality; requireMp3: boolean } {
    const format = (request.format ?? "").trim().toLowerCase();
    if (!format || format === "raw") return { quality: request.quality, requireMp3: false };
    const sourceType = knownAudioMimeForPath(sourcePath) ?? sourceMime;
    if (canDirectPlayRequestedFormat(sourceType, format)) {
        return { quality: request.quality, requireMp3: false };
    }
    return { quality: request.quality === "original" ? "high" : request.quality, requireMp3: true };
}

async function streamTrackById(
    req: Request,
    res: Response,
    id: string,
    request: StreamRequest,
) {
    const track = await prisma.track.findUnique({ where: { id } });
    if (!track || !track.filePath) {
        // Podcast episodes are streamed by their `streamId` through this same endpoint.
        if (!track && (await streamPodcastEpisode(req, res, id))) return;
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Song not found");
    }

    const absolutePath = await resolveExistingMusicFile(track.filePath);
    if (!absolutePath) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Song not found");
    }

    const streamingService = getAudioStreamingService(
        config.music.transcodeCachePath,
        config.music.transcodeCacheMaxGb,
    );

    const { quality, requireMp3 } = resolveStreamRequest(track.filePath, track.mime, request);

    try {
        let file;
        try {
            file = await streamingService.getStreamFilePath(
                track.id,
                quality,
                track.fileModified,
                absolutePath,
                0,
                { requireMp3 },
            );
        } catch (err) {
            // Without ffmpeg there is no transcode; the original still plays,
            // as on the web stream route.
            if ((err as { code?: string }).code !== ErrorCode.FFMPEG_NOT_FOUND || quality === "original") throw err;
            logger.warn("[Subsonic] FFmpeg not available, serving the original file");
            file = await streamingService.getStreamFilePath(track.id, "original", track.fileModified, absolutePath);
        }
        await streamingService.streamFileWithRangeSupport(req, res, file.filePath, file.mimeType);
    } catch (err) {
        if (!isFileGone(err) || res.headersSent) throw err;
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Song not found");
    }
}

/** A podcast episode the caller is subscribed to, or null. */
async function findSubscribedEpisode(id: string, userId: string) {
    return prisma.podcastEpisode.findFirst({
        where: { id, podcast: { subscriptions: { some: { userId } } } },
        select: { id: true, audioUrl: true, mimeType: true },
    });
}

/**
 * Streams a podcast episode by id: the downloaded copy when there is one,
 * otherwise a redirect to the feed's audio URL. False when `id` is not an
 * episode of one of the caller's podcasts.
 */
async function streamPodcastEpisode(req: Request, res: Response, id: string): Promise<boolean> {
    const episode = await findSubscribedEpisode(id, req.user!.id);
    if (!episode) return false;
    const cachedPath = await getCachedFilePath(episode.id);
    if (cachedPath) {
        const streamingService = getAudioStreamingService(
            config.music.transcodeCachePath,
            config.music.transcodeCacheMaxGb,
        );
        await streamingService.streamFileWithRangeSupport(
            req,
            res,
            cachedPath,
            safeMediaMime(episode.mimeType, audioMimeForPath(cachedPath)),
        );
        return true;
    }
    if (!isHttpUrl(episode.audioUrl)) return false;
    res.redirect(302, episode.audioUrl);
    return true;
}

function streamRequestFrom(query: Record<string, unknown>): StreamRequest {
    const format = typeof query.format === "string" ? query.format : undefined;
    const quality: Quality = format === "raw"
        ? "original"
        : bitrateToQuality(typeof query.maxBitRate === "string" ? query.maxBitRate : undefined);
    return { quality, format };
}

// ===================== NOW PLAYING =====================

playbackRouter.all("/getNowPlaying.view", wrap(async (req, res) => {
    const staleCutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);

    const states = await prisma.playbackState.findMany({
        where: {
            playbackType: "track",
            trackId: { not: null },
            updatedAt: { gte: staleCutoff },
        },
        include: {
            user: { select: { username: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
    });

    const trackIds = states
        .map((state) => state.trackId)
        .filter((trackId): trackId is string => Boolean(trackId));

    const tracks = trackIds.length > 0
        ? await prisma.track.findMany({
              where: { id: { in: trackIds } },
              include: {
                  album: {
                      include: {
                          artist: {
                              select: {
                                  id: true,
                                  name: true,
                                  displayName: true,
                                  genres: true,
                                  userGenres: true,
                              },
                          },
                      },
                  },
              },
          })
        : [];

    const trackById = new Map(tracks.map((track) => [track.id, track]));

    const entries = states.flatMap((state) => {
        if (!state.trackId) return [];
        const track = trackById.get(state.trackId);
        if (!track) return [];

        const artistName = overrideOr(track.album.artist.displayName, track.album.artist.name);
        const genre = firstArtistGenre(track.album.artist.genres, track.album.artist.userGenres);
        const minutesAgo = Math.max(0, Math.floor((Date.now() - state.updatedAt.getTime()) / 60000));

        return [{
            ...mapSong(track, track.album, artistName, track.album.artist.id, genre),
            "@_username": state.user.username,
            "@_minutesAgo": minutesAgo,
            "@_playerName": "Kima",
            "@_playerId": 0,
        }];
    });

    return subsonicOk(req, res, {
        nowPlaying: entries.length > 0 ? { entry: entries } : {},
    });
}));

// ===================== STREAMING =====================

playbackRouter.all(["/hls.view", "/hls.m3u8"], wrap(async (req, res) => {
    const id = req.query.id as string | undefined;
    if (!id) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");
    }

    const streamParams = new URLSearchParams();
    streamParams.set("id", id);

    const bitRateRaw = req.query.bitRate;
    const firstBitRate = Array.isArray(bitRateRaw) ? bitRateRaw[0] : bitRateRaw;
    if (typeof firstBitRate === "string" && firstBitRate.trim()) {
        const numeric = firstBitRate.split("@")[0];
        streamParams.set("maxBitRate", numeric);
    }

    for (const passthroughKey of ["u", "p", "t", "s", "v", "c", "f", "apiKey"]) {
        const value = req.query[passthroughKey];
        if (typeof value === "string" && value.length > 0) {
            streamParams.set(passthroughKey, value);
        }
    }

    const streamUrl = `${req.protocol}://${req.get("host")}/rest/stream.view?${streamParams.toString()}`;
    const playlist = `#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:-1,${id}\n${streamUrl}\n`;

    res.set("Content-Type", "application/vnd.apple.mpegurl");
    return res.send(playlist);
}));

playbackRouter.all("/getTranscodeStream.view", wrap(async (req, res) => {
    const mediaId = req.query.mediaId as string | undefined;
    const mediaType = (req.query.mediaType as string | undefined)?.toLowerCase();
    const transcodeParams = req.query.transcodeParams as string | undefined;

    if (!mediaId) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: mediaId");
    }
    if (!mediaType) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: mediaType");
    }
    if (!transcodeParams) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: transcodeParams");
    }

    if (mediaType === "song") {
        // transcodeParams is what getTranscodeDecision handed out ("format=mp3"
        // and/or "maxBitRate=128"); a value there wins over the query string.
        const params = new URLSearchParams(transcodeParams);
        return streamTrackById(req, res, mediaId, streamRequestFrom({
            format: params.get("format") ?? req.query.format,
            maxBitRate: params.get("maxBitRate") ?? req.query.maxBitRate,
        }));
    }

    if (mediaType === "podcast") {
        if (await streamPodcastEpisode(req, res, mediaId)) return;
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Podcast episode not found");
    }

    return subsonicError(req, res, SubsonicError.GENERIC, "Unsupported mediaType");
}));

playbackRouter.all("/stream.view", wrap(async (req, res) => {
    const id = req.query.id as string;
    if (!id) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");

    // Play logging is handled exclusively by scrobble.view to avoid double-counting.
    // Subsonic clients call scrobble.view on track completion; logging here would produce
    // two Play rows per listen for clients that implement both behaviors (Symfonium, DSub).

    await streamTrackById(req, res, id, streamRequestFrom(req.query));
}));

playbackRouter.all("/download.view", wrap(async (req, res) => {
    // Streaming stays available to listeners; the explicit download endpoint
    // must check current persisted permissions even for valid app credentials.
    if (!(await requireSubsonicDownloadRight(req, res))) return;
    const id = req.query.id as string;
    if (!id) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");

    return streamTrackById(req, res, id, { quality: "original" });
}));

// ===================== COVER ART =====================

playbackRouter.all("/getCoverArt.view", wrap(async (req, res) => {
    const rawId = req.query.id as string;
    if (!rawId) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");

    // Strip client-applied prefixes (ar-, al-, tr-)
    const id = rawId.replace(/^(ar-|al-|tr-)/, "");

    let coverUrl: string | null = null;

    // Clients send any prefix for any entity, so try album, artist and track in
    // turn; `ar-` skips the album lookup.
    if (!rawId.startsWith("ar-")) {
        const album = await prisma.album.findUnique({
            where: { id },
            select: { coverUrl: true, userCoverUrl: true },
        });
        if (album) {
            coverUrl = effectiveAlbumCover(album);
        }
    }

    // Try artist
    if (!coverUrl) {
        const artist = await prisma.artist.findUnique({
            where: { id },
            select: { heroUrl: true, userHeroUrl: true },
        });
        if (artist) {
            coverUrl = effectiveArtistHero(artist);
        }
    }

    // Try track's album as last resort
    if (!coverUrl) {
        const track = await prisma.track.findUnique({
            where: { id },
            include: { album: { select: { coverUrl: true, userCoverUrl: true } } },
        });
        if (track?.album) {
            coverUrl = effectiveAlbumCover(track.album);
        }
    }

    // Podcast channels and episodes use their podcast's id as coverArt.
    if (!coverUrl) {
        const podcast = await prisma.podcast.findUnique({
            where: { id },
            select: { localCoverPath: true, imageUrl: true },
        });
        if (podcast?.localCoverPath && fs.existsSync(podcast.localCoverPath)) {
            res.setHeader("Cache-Control", "public, max-age=86400");
            res.setHeader("Access-Control-Allow-Origin", "*");
            return res.sendFile(podcast.localCoverPath);
        }
        if (podcast?.imageUrl) coverUrl = podcast.imageUrl;
    }

    if (!coverUrl) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Cover art not found");
    }

    // External URLs are publicly accessible — redirect directly
    if (coverUrl.startsWith("http://") || coverUrl.startsWith("https://")) {
        return res.redirect(302, coverUrl);
    }

    // Native paths use "native:" prefix; resolve against the covers cache directory
    if (coverUrl.startsWith("native:")) {
        // Canonical path inside the covers directory: symlinks out of it are refused.
        const resolvedPath = await getLocalImagePathAsync(coverUrl);
        if (!resolvedPath) {
            return subsonicError(req, res, SubsonicError.NOT_FOUND, "Cover art file not found");
        }

        // `size` asks for a square of at most that many pixels; serve a cached
        // resized copy instead of the full-resolution original.
        let servedPath = resolvedPath;
        const size = parseInt(String(req.query.size ?? ""), 10);
        if (Number.isInteger(size) && size >= 16 && size <= 2048) {
            try {
                servedPath = await getOrCreateNativeCoverVariant(resolvedPath, size);
            } catch (err) {
                logger.warn(`[Subsonic] Cover resize failed, serving original: ${(err as Error).message}`);
            }
        }

        const ext = path.extname(servedPath).toLowerCase();
        const contentType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.setHeader("Access-Control-Allow-Origin", "*");
        return res.sendFile(servedPath);
    }

    // Anything else is not an address this server sends a client to.
    return subsonicError(req, res, SubsonicError.NOT_FOUND, "Cover art not found");
}));

// ===================== SCROBBLE =====================

playbackRouter.all("/scrobble.view", wrap(async (req, res) => {
    // Several ids may be given (since 1.8.0), each with its own `time`, e.g. a
    // client flushing scrobbles it queued while offline.
    const ids = parseRepeatedQueryParam(req.query.id).filter((v) => typeof v === "string" && v);
    const times = parseRepeatedQueryParam(req.query.time);
    if (ids.length === 0) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");
    const id = ids[ids.length - 1];

    const userId = req.user!.id;
    // submission=false is "now playing": it starts the public live trip, never a play.
    const submission = req.query.submission !== "false";

    if (!submission && config.publicVibe && userId === (await publicUserId())) {
        const track = await prisma.track.findUnique({ where: { id }, select: { duration: true } });
        // A repeat "now playing" for the current track is a resume, not a restart.
        const live = getLiveState();
        const position = live.trackId === id && live.status !== "stopped" ? live.position : 0;
        if (track) reportLive({ status: "playing", trackId: id, position, duration: track.duration * 1000, queue: [] });
    }

    if (submission) {
        // A client's scrobble counts as played (client-attested); the 30-second
        // floor and the duplicate window in playRecording.ts still apply.
        // Sequential: recordPlay's duplicate window compares against earlier rows.
        for (const [i, trackId] of ids.entries()) {
            const rawTime = typeof times[i] === "string" ? times[i] : undefined;
            const timeMs = rawTime ? parseInt(rawTime, 10) : Date.now();
            const playedAt = isNaN(timeMs) ? new Date() : new Date(timeMs);
            await recordPlay({
                userId,
                trackId,
                clientAttestedComplete: true,
                source: ListenSource.SUBSONIC,
                playedAt,
            }).catch((err: unknown) => logger.warn("[Subsonic] scrobble play-log failed:", err));
        }
    }

    return subsonicOk(req, res);
}));
// savePlayQueue.view / getPlayQueue.view live in queue.ts.


// ===================== BOOKMARKS =====================

playbackRouter.all("/getBookmarks.view", wrap(async (req, res) => {
    const userId = req.user!.id;
    const bookmarks = await prisma.subsonicBookmark.findMany({
        where: { userId },
        include: { track: { include: { album: { include: { artist: true } } } } },
    });

    const bookmarkEntries = bookmarks.map((b) => {
        const track = b.track;
        const album = track.album;
        const artist = album.artist;
        return {
            "@_position": b.position,
            "@_username": req.user!.username,
            "@_comment": b.comment || undefined,
            "@_created": b.created.toISOString(),
            "@_changed": b.changed.toISOString(),
            entry: mapSong(
                track,
                album,
                overrideOr(artist.displayName, artist.name),
                artist.id,
                firstArtistGenre(artist.genres, artist.userGenres),
            ),
        };
    });

    return subsonicOk(req, res, {
        bookmarks: bookmarkEntries.length ? { bookmark: bookmarkEntries } : {},
    });
}));

playbackRouter.all("/createBookmark.view", wrap(async (req, res) => {
    const userId = req.user!.id;
    const id = req.query.id as string;
    const positionRaw = req.query.position as string;
    if (!id) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");
    if (positionRaw === undefined || positionRaw === "") {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: position");
    }

    const position = parseInt(positionRaw, 10);
    if (isNaN(position)) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Invalid parameter: position");
    }

    const comment = (req.query.comment as string) || undefined;

    await prisma.subsonicBookmark.upsert({
        where: { userId_trackId: { userId, trackId: id } },
        create: { userId, trackId: id, position, comment: comment ?? null },
        update: { position, comment: comment ?? null, changed: new Date() },
    });

    return subsonicOk(req, res);
}));

playbackRouter.all("/deleteBookmark.view", wrap(async (req, res) => {
    const userId = req.user!.id;
    const id = req.query.id as string;
    if (!id) return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");

    await prisma.subsonicBookmark.deleteMany({
        where: { userId, trackId: id },
    });

    return subsonicOk(req, res);
}));

// ===================== LYRICS =====================

playbackRouter.all("/getLyrics.view", wrap(async (req, res) => {
    const artist = (req.query.artist as string | undefined)?.trim();
    const title = (req.query.title as string | undefined)?.trim();

    if (!artist && !title) {
        return subsonicOk(req, res, { lyrics: {} });
    }

    const normalizedArtist = artist ? normalizeArtistName(artist) : undefined;

    const track = await prisma.track.findFirst({
        where: {
            ...(title ? { title: { contains: title, mode: "insensitive" as const } } : {}),
            ...(normalizedArtist ? {
                album: {
                    artist: { normalizedName: normalizedArtist },
                },
            } : {}),
        },
        include: { trackLyrics: true, album: { include: { artist: true } } },
    });

    if (!track?.trackLyrics) {
        return subsonicOk(req, res, { lyrics: {} });
    }

    const lyricsText = track.trackLyrics.plain_lyrics || track.trackLyrics.synced_lyrics || undefined;
    const result: Record<string, unknown> = {
        // Prefer the user-facing name, matching every other Subsonic mapper.
        "@_artist": overrideOr(track.album.artist.displayName, track.album.artist.name),
        "@_title": track.title,
    };
    if (lyricsText) {
        result["#text"] = lyricsText;
    }

    return subsonicOk(req, res, { lyrics: result });
}));
