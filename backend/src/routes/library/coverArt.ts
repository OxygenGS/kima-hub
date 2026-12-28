import { Router, Response } from "express";
import { prisma } from "../../utils/db";
import { redisClient } from "../../utils/redis";
import { logger } from "../../utils/logger";
import { imageLimiter } from "../../middleware/rateLimiter";
import { config } from "../../config";
import { findAlbumArtwork } from "../../services/artwork";
import { musicBrainzService } from "../../services/musicbrainz";
import { getSystemSettings } from "../../utils/systemSettings";
import { fetchImageBytes, SafeFetchError } from "../../utils/safeImageFetch";
import {
  extractColorsFromImage,
  FALLBACK_PALETTE,
} from "../../utils/colorExtractor";
import {
  resizeImageBuffer,
  getLocalImagePathAsync,
  detectImageContentType,
  detectImageFileContentType,
} from "../../services/imageStorage";
import { getOrCreateNativeCoverVariant } from "../../services/nativeCoverVariants";
import crypto from "crypto";
import fs from "fs";
import path from "path";

function validateCoverPath(basePath: string, userPath: string): string | null {
  const resolvedBase = path.resolve(basePath);
  const resolvedPath = path.resolve(resolvedBase, userPath);

  if (
    !resolvedPath.startsWith(resolvedBase + path.sep) &&
    resolvedPath !== resolvedBase
  ) {
    return null;
  }

  return resolvedPath;
}

const applyCoverArtCorsHeaders = (res: Response, origin?: string) => {
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  // These bytes come from other hosts. Opened as a page of its own, nothing in them runs here.
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
};

/**
 * The type to serve fetched image bytes as: what the bytes themselves are (JPEG, PNG, GIF, WebP, AVIF),
 * never what the other host called them. An SVG is a document that can carry script, and it used to
 * pass here under the host's own "image/svg+xml". Null means: do not serve this.
 */
const servableImageType = (bytes: Buffer): string | null => detectImageContentType(bytes);

/** A remote cover larger than this is refused rather than buffered. */
const MAX_REMOTE_COVER_BYTES = 15 * 1024 * 1024;
const REMOTE_COVER_TIMEOUT_MS = 10_000;
/** Only covers up to this size are kept in Redis (as base64). */
const MAX_CACHED_COVER_BYTES = 2 * 1024 * 1024;
const COVER_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
/** A remote 404 is remembered briefly; a cover may appear upstream later. */
const COVER_NOT_FOUND_TTL_SECONDS = 10 * 60;
/**
 * Artwork Studio writes `user/<kind>/<id>-<random>.jpg`: a new cover gets a new
 * name, so a browser may keep these (and their variants) for a day without
 * asking. Every other native file is rewritten in place and must revalidate.
 */
const IMMUTABLE_NATIVE_COVER = /^user\/(albums|artists)\/[A-Za-z0-9_-]{1,128}-[a-f0-9]{8}\.jpg$/;
const IMMUTABLE_COVER_CACHE_CONTROL = "private, max-age=86400";

function remoteFetchOptions() {
  return { timeoutMs: REMOTE_COVER_TIMEOUT_MS, maxBytes: MAX_REMOTE_COVER_BYTES, maxRedirects: 3 };
}

/**
 * Fetch an untrusted cover with the SSRF check on every hop, a deadline and a
 * byte cap. One retry for a dropped connection, never for a refusal.
 */
async function fetchRemoteCover(url: string) {
  try {
    return await fetchImageBytes(url, remoteFetchOptions());
  } catch (error) {
    if (error instanceof SafeFetchError && error.reason === "network") {
      logger.warn(`[COVER-ART] Transient error (${error.message}), retrying once...`);
      await new Promise((r) => setTimeout(r, 500));
      return fetchImageBytes(url, remoteFetchOptions());
    }
    throw error;
  }
}

async function serveNativeImage(
  canonicalCoverPath: string,
  nativeRelativePath: string,
  size: string | undefined,
  req: any,
  res: any,
): Promise<void> {
  const requestOrigin = req.headers.origin;
  const immutable = IMMUTABLE_NATIVE_COVER.test(nativeRelativePath);
  const baseHeaders: Record<string, string> = {
    "Cache-Control": immutable ? IMMUTABLE_COVER_CACHE_CONTROL : "private, no-cache",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
  if (requestOrigin) {
    baseHeaders["Access-Control-Allow-Origin"] = requestOrigin;
    baseHeaders["Access-Control-Allow-Credentials"] = "true";
  } else {
    baseHeaders["Access-Control-Allow-Origin"] = "*";
  }

  // The ETag names the original's version (mtime and size) and the width, so
  // a cover replaced in place is never answered with a stale 304.
  const send = async (filePath: string, width: number) => {
    const original = await fs.promises.stat(canonicalCoverPath);
    const contentType = (await detectImageFileContentType(filePath)) ?? "image/jpeg";
    const etag = `W/"${Math.floor(original.mtimeMs).toString(36)}-${original.size.toString(36)}-${width || "o"}"`;
    return res.sendFile(filePath, {
      headers: { ...baseHeaders, "Content-Type": contentType, ETag: etag },
    });
  };

  const width = size ? parseInt(size, 10) : 0;
  if (!width || width < 16 || width > 2048) {
    return send(canonicalCoverPath, 0);
  }

  let resizedPath: string;
  try {
    resizedPath = await getOrCreateNativeCoverVariant(canonicalCoverPath, width);
  } catch (err) {
    logger.warn(
      `[COVER-ART] Native resize failed, serving original: ${err instanceof Error ? err.message : String(err)}`,
    );
    return send(canonicalCoverPath, 0);
  }
  return send(resizedPath, width);
}

async function serveAudiobookCover(
  audiobookPath: string,
  req: any,
  res: any,
): Promise<void> {
  if (audiobookPath.includes("..") || audiobookPath.includes("://")) {
    return res.status(400).json({ error: "Invalid audiobook cover path" });
  }

  const settings = await getSystemSettings();
  const audiobookshelfUrl =
    settings?.audiobookshelfUrl || process.env.AUDIOBOOKSHELF_URL || "";
  const audiobookshelfApiKey =
    settings?.audiobookshelfApiKey || process.env.AUDIOBOOKSHELF_API_KEY || "";
  if (!audiobookshelfUrl) {
    return res.status(404).json({ error: "Audiobook cover art not found" });
  }
  const coverUrl = `${audiobookshelfUrl.replace(/\/$/, "")}/api/${audiobookPath}`;

  logger.debug(
    `[COVER-ART] Fetching audiobook cover: ${coverUrl.substring(0, 100)}...`,
  );
  let image: { bytes: Buffer; contentType: string };
  try {
    // The configured Audiobookshelf may live on the LAN, so its own origin is
    // trusted; a redirect anywhere else is SSRF-checked and loses the key.
    image = await fetchImageBytes(coverUrl, {
      ...remoteFetchOptions(),
      trustedOrigin: audiobookshelfUrl,
      headers: { Authorization: `Bearer ${audiobookshelfApiKey}` },
    });
  } catch (error) {
    logger.error(
      `[COVER-ART] Failed to fetch audiobook cover: ${coverUrl} (${error instanceof Error ? error.message : String(error)})`,
    );
    return res.status(404).json({ error: "Audiobook cover art not found" });
  }

  const audiobookCoverType = servableImageType(image.bytes);
  if (!audiobookCoverType) {
    return res.status(415).json({ error: "Unsupported cover art format" });
  }
  res.setHeader("Content-Type", audiobookCoverType);
  applyCoverArtCorsHeaders(res, req.headers.origin as string | undefined);
  res.setHeader("Cache-Control", "private, no-cache");

  return res.send(image.bytes);
}

const router = Router();

router.get("/cover-art/:id?", imageLimiter, async (req, res) => {
  // Album covers can be personal and can change after Artwork Recovery.
  // Require per-request revalidation (and the existing parent auth middleware)
  // instead of exposing a year's worth of publicly cacheable responses.
  res.setHeader("Cache-Control", "private, no-cache");
  res.vary("Authorization");
  res.vary("Cookie");
  try {
    const { size, url } = req.query;
    let coverUrl: string;

    if (url) {
      const decodedUrl = decodeURIComponent(url as string);

      if (decodedUrl.startsWith("audiobook__")) {
        return serveAudiobookCover(
          decodedUrl.replace("audiobook__", ""),
          req,
          res,
        );
      }

      if (decodedUrl.startsWith("native:")) {
        const nativePath = decodedUrl.replace("native:", "");
        const coversBase = path.resolve(
          config.music.transcodeCachePath,
          "../covers",
        );
        const coverCachePath = validateCoverPath(coversBase, nativePath);

        if (!coverCachePath) {
          return res.status(400).json({ error: "Invalid cover path" });
        }

        const canonicalCoverPath = await getLocalImagePathAsync(`native:${nativePath}`);
        if (!canonicalCoverPath) {
          logger.error("[COVER-ART] Native cover not found or not accessible");
          return res.status(404).json({ error: "Cover art not found" });
        }

        return serveNativeImage(
          canonicalCoverPath,
          nativePath,
          size as string | undefined,
          req,
          res,
        );
      }

      coverUrl = decodedUrl;
    } else {
      const coverId = req.params.id;
      if (!coverId) {
        return res.status(400).json({ error: "No cover ID or URL provided" });
      }

      const decodedId = decodeURIComponent(coverId);

      if (decodedId.startsWith("native:")) {
        const nativePath = decodedId.replace("native:", "");
        const coversBase = path.resolve(
          config.music.transcodeCachePath,
          "../covers",
        );
        const coverCachePath = validateCoverPath(coversBase, nativePath);

        if (!coverCachePath) {
          return res.status(400).json({ error: "Invalid cover path" });
        }

        const canonicalCoverPath = await getLocalImagePathAsync(`native:${nativePath}`);
        if (canonicalCoverPath) {
          return serveNativeImage(
            canonicalCoverPath,
            nativePath,
            size as string | undefined,
            req,
            res,
          );
        }

        logger.warn(
          `[COVER-ART] Native cover not found: ${coverCachePath}, trying Deezer fallback`,
        );

        // "albums/<id>.jpg" (or a legacy bare "<id>.jpg") names the album.
        const albumId = path.basename(nativePath, path.extname(nativePath));
        try {
          const album = await prisma.album.findUnique({
            where: { id: albumId },
            include: { artist: true },
          });

          if (album && album.artist) {
            // The stored file is gone. Ask every source rather than Deezer
            // alone, and remember whatever we find so the next request for
            // this album does not have to.
            const found = await findAlbumArtwork({
              rgMbid: album.rgMbid,
              artistName: album.artist.name,
              albumTitle: album.title,
            });

            if (found) {
              await prisma.album.update({
                where: { id: albumId },
                data: { coverUrl: found.url },
              });

              return res.redirect(found.url);
            }
          }
        } catch (error) {
          logger.error(
            `[COVER-ART] Failed to fetch Deezer fallback for ${albumId}:`,
            error,
          );
        }

        return res.status(404).json({ error: "Cover art not found" });
      }

      if (decodedId.startsWith("audiobook__")) {
        return serveAudiobookCover(
          decodedId.replace("audiobook__", ""),
          req,
          res,
        );
      } else if (
        decodedId.startsWith("http://") ||
        decodedId.startsWith("https://")
      ) {
        coverUrl = decodedId;
      } else {
        return res.status(400).json({ error: "Invalid cover ID format" });
      }
    }

    const cacheKey = `cover-art:${crypto
      .createHash("md5")
      .update(`${coverUrl}-${size || "original"}`)
      .digest("hex")}`;

    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        const cachedData = JSON.parse(cached);

        if (cachedData.notFound) {
          logger.debug(
            `[COVER-ART] Cached 404 for ${coverUrl.substring(0, 60)}...`,
          );
          return res.status(404).json({ error: "Cover art not found" });
        }

        logger.debug(
          `[COVER-ART] Cache HIT for ${coverUrl.substring(0, 60)}...`,
        );
        const imageBuffer = Buffer.from(cachedData.data, "base64");

        if (req.headers["if-none-match"] === cachedData.etag) {
          logger.debug(`[COVER-ART] Client has cached version (304)`);
          return res.status(304).end();
        }

        // An entry cached by an older release can carry a type the bytes do not have.
        const cachedType = servableImageType(imageBuffer);
        if (!cachedType) {
          try {
            await redisClient.del(cacheKey);
          } catch {
            // The entry ends by itself.
          }
          return res.status(415).json({ error: "Unsupported cover art format" });
        }
        res.setHeader("Content-Type", cachedType);
        applyCoverArtCorsHeaders(res, req.headers.origin as string | undefined);
        res.setHeader("Cache-Control", "private, no-cache");
        res.setHeader("ETag", cachedData.etag);
        return res.send(imageBuffer);
      } else {
        logger.debug(
          `[COVER-ART] ✗ Cache MISS for ${coverUrl.substring(0, 60)}...`,
        );
      }
    } catch (cacheError) {
      logger.warn("[COVER-ART] Redis cache read error:", cacheError);
    }

    logger.debug(`[COVER-ART] Fetching: ${coverUrl.substring(0, 100)}...`);
    let fetched: { bytes: Buffer; contentType: string };
    try {
      fetched = await fetchRemoteCover(coverUrl);
    } catch (error) {
      if (!(error instanceof SafeFetchError)) throw error;
      if (error.reason === "blocked") {
        logger.warn(`[COVER-ART] SSRF blocked: ${error.message} for ${coverUrl.substring(0, 100)}`);
        return res.status(400).json({ error: "Invalid cover art URL" });
      }
      logger.warn(`[COVER-ART] Failed to fetch ${coverUrl.substring(0, 100)}: ${error.message}`);
      if (error.status === 404) {
        try {
          await redisClient.setex(
            cacheKey,
            COVER_NOT_FOUND_TTL_SECONDS,
            JSON.stringify({ notFound: true }),
          );
        } catch (cacheError) {
          logger.warn("[COVER-ART] Redis cache write error:", cacheError);
        }
      }
      if (error.reason === "timeout" || error.reason === "network") {
        return res.status(502).json({ error: "Cover art source unavailable" });
      }
      return res.status(404).json({ error: "Cover art not found" });
    }

    let imageBuffer: Buffer = fetched.bytes;
    const requestedWidth = size ? parseInt(size as string, 10) : 0;
    if (requestedWidth > 0) {
      imageBuffer = await resizeImageBuffer(imageBuffer, requestedWidth);
    }
    // Resizing re-encodes as JPEG (and is skipped for small images), so the
    // bytes, not the upstream header, decide the type.
    const contentType = servableImageType(imageBuffer);
    if (!contentType) {
      logger.warn(`[COVER-ART] Refused ${fetched.contentType} from ${coverUrl.substring(0, 100)}: not a supported image`);
      return res.status(415).json({ error: "Unsupported cover art format" });
    }

    const etag = crypto.createHash("md5").update(imageBuffer).digest("hex");

    if (imageBuffer.byteLength <= MAX_CACHED_COVER_BYTES) {
      try {
        await redisClient.setex(
          cacheKey,
          COVER_CACHE_TTL_SECONDS,
          JSON.stringify({
            etag,
            contentType,
            data: imageBuffer.toString("base64"),
          }),
        );
      } catch (cacheError) {
        logger.warn("Redis cache write error:", cacheError);
      }
    }

    if (req.headers["if-none-match"] === etag) {
      return res.status(304).end();
    }

    res.setHeader("Content-Type", contentType);
    applyCoverArtCorsHeaders(res, req.headers.origin as string | undefined);
    res.setHeader("Cache-Control", "private, no-cache");
    res.setHeader("ETag", etag);

    res.send(imageBuffer);
  } catch (error) {
    logger.error("Get cover art error:", error);
    res.status(500).json({ error: "Failed to fetch cover art" });
  }
});

router.get("/album-cover/:mbid", imageLimiter, async (req, res) => {
  try {
    const { mbid } = req.params;

    if (!mbid) {
      return res.status(400).json({ error: "Valid MBID required" });
    }

    // Albums the library lacks are named from MusicBrainz, since every source but the archive searches by name.
    const album = await prisma.album.findFirst({
      where: { rgMbid: mbid },
      select: { title: true, artist: { select: { name: true } } },
    });
    let artistName = album?.artist?.name ?? "";
    let albumTitle = album?.title ?? "";
    if (!album) {
      const group = await musicBrainzService.getReleaseGroup(mbid);
      if (group.kind === "answered") {
        artistName = group.value?.["artist-credit"]?.[0]?.artist?.name ?? "";
        albumTitle = group.value?.title ?? "";
      }
    }
    const found = await findAlbumArtwork({ rgMbid: mbid, artistName, albumTitle });
    const coverUrl = found?.url ?? null;

    if (!coverUrl) {
      return res.status(204).send();
    }

    res.json({ coverUrl });
  } catch (error) {
    logger.error("Get album cover error:", error);
    res.status(500).json({ error: "Failed to fetch cover art" });
  }
});

router.get("/cover-art-colors", imageLimiter, async (req, res) => {
  try {
    const { url } = req.query;

    if (!url) {
      return res.status(400).json({ error: "URL parameter required" });
    }

    const imageUrl = decodeURIComponent(url as string);

    if (
      imageUrl.includes("placeholder") ||
      imageUrl.startsWith("/placeholder")
    ) {
      logger.debug(
        `[COLORS] Placeholder image detected, returning fallback colors`,
      );
      return res.json(FALLBACK_PALETTE);
    }

    const cacheKey = `colors:${crypto
      .createHash("md5")
      .update(imageUrl)
      .digest("hex")}`;

    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        logger.debug(`[COLORS] Cache HIT for ${imageUrl.substring(0, 60)}...`);
        return res.json(JSON.parse(cached));
      } else {
        logger.debug(
          `[COLORS] ✗ Cache MISS for ${imageUrl.substring(0, 60)}...`,
        );
      }
    } catch (cacheError) {
      logger.warn("[COLORS] Redis cache read error:", cacheError);
    }

    logger.debug(`[COLORS] Fetching image: ${imageUrl.substring(0, 100)}...`);
    let imageBuffer: Buffer;
    try {
      imageBuffer = (await fetchImageBytes(imageUrl, remoteFetchOptions())).bytes;
    } catch (error) {
      if (!(error instanceof SafeFetchError)) throw error;
      if (error.reason === "blocked") {
        logger.warn(`[COLORS] SSRF blocked: ${error.message} for ${imageUrl.substring(0, 100)}`);
        return res.status(400).json({ error: "Invalid image URL" });
      }
      logger.error(`[COLORS] Failed to fetch image: ${imageUrl} (${error.message})`);
      return res.status(404).json({ error: "Image not found" });
    }

    const colors = await extractColorsFromImage(imageBuffer);

    logger.debug(`[COLORS] Extracted colors:`, colors);

    try {
      await redisClient.setex(
        cacheKey,
        30 * 24 * 60 * 60,
        JSON.stringify(colors),
      );
      logger.debug(`[COLORS] Cached colors for 30 days`);
    } catch (cacheError) {
      logger.warn("[COLORS] Redis cache write error:", cacheError);
    }

    res.json(colors);
  } catch (error) {
    logger.error("Extract colors error:", error);
    res.status(500).json({ error: "Failed to extract colors" });
  }
});

export default router;
