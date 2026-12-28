import * as fs from "fs";
import { promises as fsPromises } from "fs";
import type { FileHandle } from "fs/promises";
import { Request, Response } from "express";
import { logger } from "../utils/logger";
import * as path from "path";
import * as crypto from "crypto";
import { prisma } from "../utils/db";
import ffmpeg from "fluent-ffmpeg";
import PQueue from "p-queue";
import { AppError, ErrorCode, ErrorCategory, isFileGone } from "../utils/errors";
import { parseRangeHeader } from "../utils/rangeParser";
import { parseFile } from "music-metadata";
import { audioMimeForPath } from "../utils/audioMime";

// Use the system FFmpeg (the AIO already installs a maintained Debian ffmpeg).
// fluent-ffmpeg resolves FFMPEG_PATH when explicitly set, otherwise the PATH.
// Avoid shipping a second legacy static FFmpeg binary from npm.

// Quality settings
const QUALITY_SETTINGS = {
    original: { bitrate: null, format: null }, // No transcoding
    high: { bitrate: 320, format: "mp3" },
    medium: { bitrate: 192, format: "mp3" },
    low: { bitrate: 128, format: "mp3" },
} as const;

export type Quality = keyof typeof QUALITY_SETTINGS;

export function isQuality(value: unknown): value is Quality {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUALITY_SETTINGS, value);
}

// Hard kill for one ffmpeg run. The floor covers ordinary songs; long tracks get
// time in proportion to their length, so a 90-minute mix on a slow NAS (10-20x
// realtime) is not killed partway on every attempt. A run may take at most half
// the track's playing time (2x realtime), capped at three hours.
const TRANSCODE_TIMEOUT_MS = 120_000;
const TRANSCODE_TIMEOUT_MAX_MS = 3 * 60 * 60 * 1000;

export function transcodeTimeoutMs(durationSeconds: number | null | undefined): number {
    if (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        return TRANSCODE_TIMEOUT_MS;
    }
    return Math.min(TRANSCODE_TIMEOUT_MAX_MS, Math.max(TRANSCODE_TIMEOUT_MS, Math.ceil(durationSeconds * 500)));
}

// How long a request may wait for a transcode slot before it gets an error. p-queue's
// own `timeout` only counts from when a task starts running, not while it waits.
const TRANSCODE_QUEUE_WAIT_MS = 240_000;

/**
 * Sources every player Kima serves (browsers, Cast devices, Subsonic apps)
 * decodes. Only these may be served as they are when their bitrate is already
 * at or below the requested quality; anything else (WMA, APE, WavPack, ...)
 * is always transcoded, whatever its bitrate.
 */
const WIDELY_PLAYABLE_EXTENSIONS = new Set([".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".flac"]);

export interface StreamFileOptions {
    /** The client asked for MP3: only an MP3 source may skip the transcode. */
    requireMp3?: boolean;
}

interface StreamFileInfo {
    filePath: string;
    mimeType: string;
}

export class AudioStreamingService {
    private transcodeQueue = new PQueue({ concurrency: 3 });
    private transcodeCachePath: string;
    private transcodeCacheMaxGb: number;
    private evictionInterval: NodeJS.Timeout | null = null;
    private inFlightTranscodes = new Map<string, Promise<string>>();

    constructor(
        transcodeCachePath: string,
        transcodeCacheMaxGb: number
    ) {
        this.transcodeCachePath = transcodeCachePath;
        this.transcodeCacheMaxGb = transcodeCacheMaxGb;

        // Ensure cache directory exists
        if (!fs.existsSync(this.transcodeCachePath)) {
            fs.mkdirSync(this.transcodeCachePath, { recursive: true });
        }

        // Start cache eviction timer (every 6 hours)
        this.evictionInterval = setInterval(() => {
            this.evictCache(this.transcodeCacheMaxGb).catch((err) => {
                logger.error("Cache eviction failed:", err);
            });
        }, 6 * 60 * 60 * 1000);
    }

    /**
     * Get file path for streaming (either original or transcoded)
     */
    async getStreamFilePath(
        trackId: string,
        quality: Quality,
        sourceModified: Date,
        sourceAbsolutePath: string,
        priority = 0,
        options: StreamFileOptions = {},
    ): Promise<StreamFileInfo> {
        logger.debug(`[AudioStreaming] Request: trackId=${trackId}, quality=${quality}, source=${path.basename(sourceAbsolutePath)}`);

        // A missing original fails before a cached transcode is considered at any quality.
        await fsPromises.stat(sourceAbsolutePath);

        // If original quality requested, return source file
        if (quality === "original") {
            const mimeType = this.getMimeType(sourceAbsolutePath);
            logger.debug(`[AudioStreaming] Serving original: mimeType=${mimeType}`);
            return {
                filePath: sourceAbsolutePath,
                mimeType,
            };
        }

        // Check if we have a valid cached transcode
        const cachedPath = await this.getCachedTranscode(
            trackId,
            quality,
            sourceModified,
            sourceAbsolutePath
        );

        if (cachedPath) {
            logger.debug(
                `[STREAM] Using cached transcode: ${quality} (${cachedPath})`
            );
            return {
                filePath: cachedPath,
                mimeType: "audio/mpeg",
            };
        }

        // Check source file bitrate to avoid pointless upsampling. Only a source
        // in a format every player decodes may be served as it is.
        const targetBitrate = QUALITY_SETTINGS[quality].bitrate;
        const sourceExt = path.extname(sourceAbsolutePath).toLowerCase();
        const mayServeOriginal = options.requireMp3
            ? sourceExt === ".mp3"
            : WIDELY_PLAYABLE_EXTENSIONS.has(sourceExt);
        let durationSeconds: number | null = null;
        if (targetBitrate) {
            try {
                const metadata = await parseFile(sourceAbsolutePath);
                const sourceBitrate = metadata.format.bitrate
                    ? Math.round(metadata.format.bitrate / 1000)
                    : null;
                durationSeconds = typeof metadata.format.duration === "number"
                    ? metadata.format.duration
                    : null;

                if (mayServeOriginal && sourceBitrate && sourceBitrate <= targetBitrate) {
                    logger.debug(
                        `[STREAM] Source bitrate (${sourceBitrate}kbps) <= target (${targetBitrate}kbps), serving original`
                    );
                    return {
                        filePath: sourceAbsolutePath,
                        mimeType: this.getMimeType(sourceAbsolutePath),
                    };
                }
            } catch (err) {
                logger.warn(
                    `[STREAM] Failed to read source metadata, will transcode anyway:`,
                    err
                );
            }
        }

        // Need to transcode - check cache size first
        const currentSize = await this.getCacheSize();
        if (currentSize > this.transcodeCacheMaxGb * 0.9) {
            logger.debug(
                `[STREAM] Cache near full (${currentSize.toFixed(
                    2
                )}GB), evicting to 80%...`
            );
            await this.evictCache(this.transcodeCacheMaxGb * 0.8);
        }

        // Transcode to cache (deduplicated for concurrent requests).
        // inFlightTranscodes dedup lives OUTSIDE the queue so waiting callers
        // share one queue slot instead of each occupying their own.
        const dedupeKey = `${trackId}-${quality}`;
        let transcodedPath: string;

        if (this.inFlightTranscodes.has(dedupeKey)) {
            logger.debug(`[STREAM] Waiting for in-flight transcode: ${dedupeKey}`);
            transcodedPath = await this.inFlightTranscodes.get(dedupeKey)!;
        } else {
            logger.debug(
                `[STREAM] Transcoding to ${quality} quality: ${sourceAbsolutePath}`
            );
            // A request queued behind a burst gets a clean error after
            // TRANSCODE_QUEUE_WAIT_MS (shorter than the 300s socket timeout)
            // instead of a connection reset. A task abandoned while waiting
            // never starts ffmpeg. The run itself is bounded by the watchdog.
            const promise = this.queueTranscode(
                () => this.transcodeToCache(trackId, quality, sourceAbsolutePath, sourceModified, durationSeconds),
                priority,
                trackId,
                quality,
            );
            this.inFlightTranscodes.set(dedupeKey, promise);
            try {
                transcodedPath = await promise;
            } finally {
                this.inFlightTranscodes.delete(dedupeKey);
            }
        }

        return {
            filePath: transcodedPath,
            mimeType: "audio/mpeg",
        };
    }

    /** Adds a transcode to the queue, rejecting if it has not started within TRANSCODE_QUEUE_WAIT_MS. */
    private queueTranscode(
        work: () => Promise<string>,
        priority: number,
        trackId: string,
        quality: Quality,
    ): Promise<string> {
        let started = false;
        let abandoned = false;
        return new Promise<string>((resolve, reject) => {
            const waitTimer = setTimeout(() => {
                if (started) return;
                abandoned = true;
                reject(
                    new AppError(
                        ErrorCode.TRANSCODE_FAILED,
                        ErrorCategory.RECOVERABLE,
                        `Transcode waited more than ${TRANSCODE_QUEUE_WAIT_MS}ms for a free slot`,
                        { trackId, quality }
                    )
                );
            }, TRANSCODE_QUEUE_WAIT_MS);
            waitTimer.unref?.();
            (this.transcodeQueue.add(
                async () => {
                    if (abandoned) return undefined;
                    started = true;
                    clearTimeout(waitTimer);
                    return work();
                },
                { priority }
            ) as Promise<string | undefined>).then(
                (result) => {
                    if (!abandoned) resolve(result as string);
                },
                (err) => {
                    clearTimeout(waitTimer);
                    if (!abandoned) reject(err);
                }
            );
        });
    }

    /**
     * Get cached transcode if it exists and is fresh (mtime equality + size match).
     * A sourceSize of 0 indicates a legacy row written before size tracking -- treated
     * as a cache miss so it is revalidated once.
     */
    private async getCachedTranscode(
        trackId: string,
        quality: Quality,
        sourceModified: Date,
        sourceAbsolutePath: string
    ): Promise<string | null> {
        const cached = await prisma.transcodedFile.findFirst({
            where: {
                trackId,
                quality,
            },
        });

        if (!cached) return null;

        const sourceStat = await fsPromises.stat(sourceAbsolutePath);
        const fresh =
            cached.sourceModified.getTime() === sourceModified.getTime() &&
            cached.sourceSize === BigInt(sourceStat.size) &&
            cached.sourceSize !== 0n;

        if (!fresh) {
            logger.debug(
                `[STREAM] Cache stale or legacy for track ${trackId}, removing...`
            );
            await prisma.transcodedFile.delete({ where: { id: cached.id } });
            const cachePath = path.join(this.transcodeCachePath, cached.cachePath);
            await fsPromises.unlink(cachePath).catch(() => {});
            return null;
        }

        // Update last accessed time
        await prisma.transcodedFile.update({
            where: { id: cached.id },
            data: { lastAccessed: new Date() },
        });

        const fullPath = path.join(this.transcodeCachePath, cached.cachePath);

        // Verify file exists
        if (!fs.existsSync(fullPath)) {
            logger.debug(`[STREAM] Cache file missing: ${fullPath}`);
            await prisma.transcodedFile.delete({ where: { id: cached.id } });
            return null;
        }

        return fullPath;
    }

    /**
     * Transcode audio file to cache
     */
    private async transcodeToCache(
        trackId: string,
        quality: Quality,
        sourcePath: string,
        sourceModified: Date,
        durationSeconds: number | null = null,
    ): Promise<string> {
        const timeoutMs = transcodeTimeoutMs(durationSeconds);
        const settings = QUALITY_SETTINGS[quality];
        if (!settings.bitrate || !settings.format) {
            throw new AppError(
                ErrorCode.INVALID_CONFIG,
                ErrorCategory.FATAL,
                `Invalid quality setting: ${quality}`
            );
        }

        // Generate cache file path
        const hash = crypto
            .createHash("md5")
            .update(`${trackId}-${quality}`)
            .digest("hex");
        const cacheFileName = `${hash}.${settings.format}`;
        const cachePath = path.join(this.transcodeCachePath, cacheFileName);

        return new Promise((resolve, reject) => {
            let timedOut = false;
            let settled = false;

            const settleOnce = (fn: () => void) => {
                if (settled) return;
                settled = true;
                fn();
            };

            try {
                const command = ffmpeg(sourcePath)
                    // A library file is read as a file and nothing else: one that is really a playlist
                    // (a download from a stranger can be) must not send ffmpeg to other files or hosts.
                    .inputOptions(["-protocol_whitelist", "file,pipe"])
                    .audioBitrate(settings.bitrate)
                    .audioCodec("libmp3lame")
                    .format(settings.format)
                    .on("error", (err) => {
                        clearTimeout(killer);
                        // When the watchdog already fired it killed the process,
                        // which in turn triggers this error handler. Do not
                        // double-settle -- the timeout rejection wins.
                        if (timedOut) return;
                        fsPromises.unlink(cachePath).catch(() => {});
                        const errorMsg = err.message.toLowerCase();
                        if (errorMsg.includes("ffmpeg") && errorMsg.includes("not found")) {
                            settleOnce(() =>
                                reject(
                                    new AppError(
                                        ErrorCode.FFMPEG_NOT_FOUND,
                                        ErrorCategory.FATAL,
                                        "FFmpeg not installed. Please install FFmpeg to enable transcoding.",
                                        { trackId, quality }
                                    )
                                )
                            );
                        } else {
                            settleOnce(() =>
                                reject(
                                    new AppError(
                                        ErrorCode.TRANSCODE_FAILED,
                                        ErrorCategory.RECOVERABLE,
                                        `Transcoding failed: ${err.message}`,
                                        { trackId, quality, source: sourcePath }
                                    )
                                )
                            );
                        }
                    })
                    .on("end", async () => {
                        clearTimeout(killer);
                        try {
                            const stats = await fsPromises.stat(cachePath);
                            const sourceStat = await fsPromises.stat(sourcePath);

                            await prisma.transcodedFile.upsert({
                                where: { cachePath: cacheFileName },
                                create: {
                                    trackId,
                                    quality,
                                    cachePath: cacheFileName,
                                    cacheSize: BigInt(stats.size),
                                    sourceSize: BigInt(sourceStat.size),
                                    sourceModified,
                                    lastAccessed: new Date(),
                                },
                                update: {
                                    cacheSize: BigInt(stats.size),
                                    sourceSize: BigInt(sourceStat.size),
                                    sourceModified,
                                    lastAccessed: new Date(),
                                },
                            });

                            logger.debug(
                                `[STREAM] Transcode complete: ${cacheFileName} (${(
                                    stats.size /
                                    1024 /
                                    1024
                                ).toFixed(2)}MB)`
                            );
                            settleOnce(() => resolve(cachePath));
                        } catch (err: any) {
                            settleOnce(() =>
                                reject(
                                    new AppError(
                                        ErrorCode.DB_QUERY_ERROR,
                                        ErrorCategory.RECOVERABLE,
                                        `Failed to save transcode record: ${err.message}`,
                                        { trackId, quality }
                                    )
                                )
                            );
                        }
                    })
                    .save(cachePath);

                const killer = setTimeout(() => {
                    timedOut = true;
                    command.kill("SIGKILL");
                    // Reject only after the partial file is gone so callers
                    // (and tests) observe a consistent state on settle.
                    void fsPromises
                        .unlink(cachePath)
                        .catch(() => {})
                        .finally(() =>
                            settleOnce(() =>
                                reject(
                                    new AppError(
                                        ErrorCode.TRANSCODE_FAILED,
                                        ErrorCategory.RECOVERABLE,
                                        `Transcode timed out after ${timeoutMs}ms`,
                                        { trackId, quality }
                                    )
                                )
                            )
                        );
                }, timeoutMs);
            } catch (err: any) {
                logger.warn(`[STREAM] Transcode could not start: ${err.message}`);
                reject(
                    new AppError(
                        ErrorCode.FFMPEG_NOT_FOUND,
                        ErrorCategory.FATAL,
                        "FFmpeg not available. Please install FFmpeg to enable transcoding.",
                        { trackId, quality }
                    )
                );
            }
        });
    }

    /**
     * Get total cache size in GB
     */
    async getCacheSize(): Promise<number> {
        const sum = await prisma.transcodedFile.aggregate({
            _sum: { cacheSize: true },
        });
        return Number(sum._sum.cacheSize ?? 0n) / (1024 * 1024 * 1024);
    }

    /**
     * Evict cache using LRU until size is below target
     */
    async evictCache(targetGb: number): Promise<void> {
        logger.debug(`[CACHE] Starting eviction, target: ${targetGb}GB`);

        let currentSize = await this.getCacheSize();
        logger.debug(`[CACHE] Current size: ${currentSize.toFixed(2)}GB`);

        if (currentSize <= targetGb) {
            logger.debug("[CACHE] Below target, no eviction needed");
            return;
        }

        // Get all cached files sorted by last accessed (oldest first)
        const cached = await prisma.transcodedFile.findMany({
            orderBy: { lastAccessed: "asc" },
        });

        let evicted = 0;
        for (const file of cached) {
            if (currentSize <= targetGb) break;

            // Delete file from disk
            const fullPath = path.join(this.transcodeCachePath, file.cachePath);
            try {
                await fsPromises.unlink(fullPath);
            } catch (err) {
                logger.warn(`[CACHE] Failed to delete ${fullPath}:`, err);
            }

            // Delete from database
            await prisma.transcodedFile.delete({ where: { id: file.id } });

            currentSize -= Number(file.cacheSize) / (1024 * 1024 * 1024);
            evicted++;
        }

        logger.debug(
            `[CACHE] Evicted ${evicted} files, new size: ${currentSize.toFixed(
                2
            )}GB`
        );
    }

    /**
     * Get MIME type from file extension
     */
    getMimeType(filePath: string): string {
        return audioMimeForPath(filePath);
    }

    /**
     * Stream file with manual HTTP Range handling, for Firefox's strict
     * Content-Range header validation on large FLAC files.
     */
    async streamFileWithRangeSupport(
        req: Request,
        res: Response,
        filePath: string,
        mimeType: string,
        cacheControl = "private, max-age=3600, must-revalidate",
    ): Promise<void> {
        let handle: FileHandle | undefined;
        try {
            // Get file stats for size
            const stats = await fsPromises.stat(filePath);
            const fileSize = stats.size;

            const etag = `"${stats.ino}-${stats.size}-${stats.mtimeMs}"`;
            const lastModified = stats.mtime.toUTCString();

            // RFC 9110: evaluate conditional request headers before Range.
            // 304 is correct even when a Range header is present.
            const ifNoneMatch = req.headers["if-none-match"];
            const ifModifiedSince = req.headers["if-modified-since"];

            if (ifNoneMatch) {
                // If-None-Match may be a comma-separated list of entity tags
                const candidates = ifNoneMatch.split(",").map((t) => t.trim());
                if (candidates.includes(etag) || candidates.includes("*")) {
                    res.status(304).set({
                        "ETag": etag,
                        "Cache-Control": cacheControl,
                    }).end();
                    return;
                }
            } else if (ifModifiedSince) {
                const ifModifiedSinceMs = new Date(ifModifiedSince).getTime();
                if (!Number.isNaN(ifModifiedSinceMs) && stats.mtime.getTime() <= ifModifiedSinceMs) {
                    res.status(304).set({
                        "ETag": etag,
                        "Cache-Control": cacheControl,
                    }).end();
                    return;
                }
            }

            // Parse Range header
            const range = req.headers.range;
            let start = 0;
            let end = fileSize - 1;
            let isRangeRequest = false;

            if (range) {
                const parsed = parseRangeHeader(range, fileSize);
                if (!parsed.ok) {
                    if (parsed.reason === "multi") {
                        // RFC 9110 permits ignoring multi-range; serve full file as 200
                        isRangeRequest = false;
                    } else {
                        // Unsatisfiable single range
                        res.status(416).set({
                            "Content-Range": `bytes */${fileSize}`,
                        });
                        res.end();
                        return;
                    }
                } else {
                    start = parsed.start;
                    end = parsed.end;
                    isRangeRequest = true;
                }
            }

            const contentLength = end - start + 1;

            // Set response headers
            const headers: Record<string, string> = {
                "Content-Type": mimeType,
                "Accept-Ranges": "bytes",
                "Cache-Control": cacheControl,
                "Content-Length": contentLength.toString(),
                "ETag": etag,
                "Last-Modified": lastModified,
            };

            // Add CORS headers from request origin
            if (req.headers.origin) {
                headers["Access-Control-Allow-Origin"] = req.headers.origin;
                headers["Access-Control-Allow-Credentials"] = "true";
            }

            // An empty file has nothing to play, and no byte range to read.
            if (fileSize === 0) {
                res.status(404).json({ error: "Track not available" });
                return;
            }

            // Opened before any header is set, so a file gone by now is still a plain not-found.
            handle = await fsPromises.open(filePath, "r");
            // A listener who left during the open is past the close event the stream would be destroyed on.
            if (res.destroyed) {
                await handle.close();
                return;
            }

            // Set status and range-specific headers
            if (isRangeRequest) {
                res.status(206);
                headers["Content-Range"] = `bytes ${start}-${end}/${fileSize}`;
            } else {
                res.status(200);
            }

            res.set(headers);

            // Create read stream with range
            const stream = handle.createReadStream({ start, end });

            // Handle stream errors
            // A read error stops the pipe but does not end the response. With a
            // Content-Length already promised, leaving it open makes a player wait
            // forever for the missing tail bytes (it never reaches end-of-track).
            stream.on("error", (err) => {
                logger.error(`[AudioStreaming] Stream error for ${filePath}:`, err);
                if (!res.headersSent) {
                    res.removeHeader("Content-Length");
                    res.removeHeader("Content-Range");
                    res.status(500).end();
                } else {
                    res.destroy(err);
                }
            });

            // Handle cleanup on response close
            res.on("close", () => {
                stream.destroy();
            });

            // Pipe stream to response
            stream.pipe(res);
        } catch (err) {
            await handle?.close().catch(() => {});
            if (isFileGone(err)) {
                if (!res.headersSent) res.status(404).json({ error: "Track not available" });
                return;
            }
            logger.error(`[AudioStreaming] Failed to stream ${filePath}:`, err);
            if (!res.headersSent) {
                res.status(500).end();
            }
        }
    }

    /**
     * Cleanup resources
     */
    destroy(): void {
        if (this.evictionInterval) {
            clearInterval(this.evictionInterval);
            this.evictionInterval = null;
        }
    }
}

let singletonInstance: AudioStreamingService | null = null;

export function getAudioStreamingService(
    transcodeCachePath: string,
    transcodeCacheMaxGb: number
): AudioStreamingService {
    if (!singletonInstance) {
        singletonInstance = new AudioStreamingService(transcodeCachePath, transcodeCacheMaxGb);
    }
    return singletonInstance;
}
