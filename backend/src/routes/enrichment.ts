import { Router, Response } from "express";
import { logger } from "../utils/logger";
import { safeError } from "../utils/errors";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { enrichmentService } from "../services/enrichment";
import { prisma } from "../utils/db";
import {
  getEnrichmentProgress,
  invalidateEnrichmentProgress,
  retryFailedAndBlocked,
  redecideEverything,
  startEnrichmentNow,
} from "../workers/unifiedEnrichment";
import { wipeEnrichment } from "../services/enrichmentRestart";
import { enrichmentStateService } from "../services/enrichmentState";
import { enrichmentFailureService } from "../services/enrichmentFailureService";
import {
  getSystemSettings,
  invalidateSystemSettingsCache,
} from "../utils/systemSettings";
import { rateLimiter } from "../services/rateLimiter";
import { redisClient } from "../utils/redis";
import {
  DuplicateMbidError,
  reassignAlbumRgMbid,
  reassignArtistMbid,
} from "../services/mbidReassign";
import { artistSortName } from "../services/artistIdentity";
import {
  hasAnyOverride,
  normalizeOverrideGenres,
  normalizeOverrideText,
} from "../utils/metadataOverrides";
import artworkStudioRoutes from "./artworkStudio";
import { isOwnUserArtwork, releaseUserArtworkFile } from "../services/artworkStudio";

import { raisesLibraryRevision } from "../services/libraryRevision";
const router = Router();

// Artwork Studio: upload or choose album and artist images (admin only).
router.use(artworkStudioRoutes);

const MAX_IMAGE_URL_LENGTH = 2048;

/**
 * A manually entered artwork value: empty/null clears the override, an
 * http(s) URL (no spaces, at most 2048 characters) or a file this feature
 * wrote for this very entity is accepted. Anything else (other native: paths,
 * javascript:, data: ...) is refused. Returns the value to store, "unchanged"
 * when the editor merely sent back what is already shown, or null if invalid.
 */
async function acceptArtworkValue(
  kind: "album" | "artist",
  id: string,
  value: unknown,
): Promise<{ store: string | null } | "unchanged" | null> {
  if (value === null || value === "") return { store: null };
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return { store: null };
  const current =
    kind === "album"
      ? await prisma.album.findUnique({ where: { id }, select: { coverUrl: true, userCoverUrl: true } })
          .then((a) => (a ? { automatic: a.coverUrl, user: a.userCoverUrl } : null))
      : await prisma.artist.findUnique({ where: { id }, select: { heroUrl: true, userHeroUrl: true } })
          .then((a) => (a ? { automatic: a.heroUrl, user: a.userHeroUrl } : null));
  // The editor form sends the displayed image back on every save.
  if (current && (trimmed === current.user || trimmed === current.automatic)) return "unchanged";
  if (isOwnUserArtwork(kind, id, trimmed)) return { store: trimmed };
  if (trimmed.length > MAX_IMAGE_URL_LENGTH || /\s/.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
  } catch {
    return null;
  }
  return { store: trimmed };
}

/**
 * Why a metadata override request is malformed, or null when it is fine. Text
 * overrides are strings (blank clears) or null; genres a list of strings or null.
 */
function invalidOverrideField(text: Record<string, unknown>, genres: unknown): string | null {
  for (const [field, value] of Object.entries(text)) {
    if (value !== undefined && value !== null && typeof value !== "string") {
      return `${field} must be a string or null`;
    }
  }
  if (genres !== undefined && normalizeOverrideGenres(genres) === undefined) {
    return "genres must be a list of strings or null";
  }
  return null;
}

/**
 * Clear hasUserOverrides once an edit has cleared the last override, so the
 * "Edited" mark and reset button disappear with it.
 */
async function settleOverrideFlag<T extends { hasUserOverrides: boolean }>(
  kind: "artist" | "album" | "track",
  id: string,
  row: T,
  overrides: Record<string, unknown>,
): Promise<T> {
  if (!row.hasUserOverrides || hasAnyOverride(overrides)) return row;
  const data = { hasUserOverrides: false };
  if (kind === "artist") await prisma.artist.update({ where: { id }, data });
  else if (kind === "album") await prisma.album.update({ where: { id }, data });
  else await prisma.track.update({ where: { id }, data });
  return { ...row, hasUserOverrides: false };
}

/** Answer 404 when a Prisma update hit a row that was deleted meanwhile (P2025). */
function respondIfDeleted(res: Response, error: unknown, entity: string): boolean {
  if (typeof error !== "object" || error === null || (error as { code?: string }).code !== "P2025") {
    return false;
  }
  res.status(404).json({
    error: `${entity[0].toUpperCase()}${entity.slice(1)} not found`,
    message: `The ${entity} may have been deleted`,
  });
  return true;
}

// Authentication is per-route: a path that matches no route must 404, not 401,
// so the settings UI sees "no such control", not "log in".

/**
 * GET /enrichment/progress
 * Get comprehensive enrichment progress (artists, track tags, audio analysis)
 */
router.get("/progress", requireAuth, async (_req, res) => {
  try {
    const progress = await getEnrichmentProgress();
    res.json(progress);
  } catch (error) {
    logger.error("Get enrichment progress error:", error);
    res.status(500).json({ error: "Failed to get progress" });
  }
});

/**
 * GET /enrichment/status
 * Get detailed enrichment state (running, paused, etc.)
 */
router.get("/status", requireAuth, async (_req, res) => {
  try {
    const state = await enrichmentStateService.getState();
    const base = state || { status: "idle", currentPhase: null };
    // Surface a hang to the UI: status says running but lastActivity has not
    // moved for over 15 minutes.
    const hung =
      base.status === "running" &&
      (await enrichmentStateService.detectHang());
    res.json({ ...base, hung: hung === true });
  } catch (error) {
    logger.error("Get enrichment status error:", error);
    res.status(500).json({ error: "Failed to get status" });
  }
});

/**
 * POST /enrichment/pause
 * Pause the enrichment process
 */
router.post("/pause", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const state = await enrichmentStateService.pause();
    res.json({
      message: "Enrichment paused",
      state,
    });
  } catch (error) {
    safeError(res, "Pause enrichment", error, 400);
  }
});

/**
 * POST /enrichment/resume
 * Resume a paused enrichment process
 */
router.post("/resume", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const state = await enrichmentStateService.resume();
    res.json({
      message: "Enrichment resumed",
      state,
    });
  } catch (error) {
    safeError(res, "Resume enrichment", error, 400);
  }
});

/**
 * POST /enrichment/stop
 * Stop the enrichment process
 */
router.post("/stop", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const state = await enrichmentStateService.stop();
    res.json({
      message: "Enrichment stopping...",
      state,
    });
  } catch (error) {
    safeError(res, "Stop enrichment", error, 400);
  }
});

/**
 * POST /enrichment/retry-failed-and-blocked
 * Re-queue every stage question still owed an answer. Nothing is reset: done
 * answers are not re-asked and terminal ones wait for a human. Admin only.
 */
router.post("/retry-failed-and-blocked", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const work = await retryFailedAndBlocked();
    invalidateEnrichmentProgress();

    res.json({
      message: "Failed and blocked work re-queued",
      description: `${work.length} stage questions handed to the queue`,
      queued: work.length,
    });
  } catch (error) {
    logger.error("Retry failed and blocked error:", error);
    res
      .status(500)
      .json({ error: "Failed to re-queue failed and blocked work" });
  }
});

/**
 * POST /enrichment/re-decide-everything
 * Re-open every stage question so the sweep asks again. Deletes no answers and
 * never re-runs AcoustID on a track that has a recordingMbid. Admin only.
 */
router.post("/re-decide-everything", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const { reopened } = await redecideEverything();
    invalidateEnrichmentProgress();

    res.json({
      message: "Every stage question re-opened",
      description: `${reopened} stage records reopened`,
      reopened,
    });
  } catch (error) {
    logger.error("Re-decide everything error:", error);
    res.status(500).json({ error: "Failed to re-decide everything" });
  }
});

/**
 * POST /enrichment/wipe-and-rerun
 * Clear what the enrichment steps worked out and run them again from the start
 * (services/enrichmentRestart.ts). The library, file identities and everything
 * people made stay. Admin only.
 */
router.post("/wipe-and-rerun", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const wiped = await wipeEnrichment();
    invalidateEnrichmentProgress();
    void startEnrichmentNow();
    res.json(wiped);
  } catch (error) {
    logger.error("Wipe and re-run enrichment error:", error);
    res.status(500).json({ error: "Failed to wipe and re-run enrichment" });
  }
});

/**
 * POST /enrichment/sync
 * Trigger incremental enrichment (only processes pending items)
 * Fast sync that picks up new content without re-processing everything
 */
router.post("/sync", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const result = await startEnrichmentNow();

    res.json({
      message: "Incremental sync started",
      description: "Processing new and pending items only",
      result,
    });
  } catch (error) {
    safeError(res, "Trigger incremental sync", error);
  }
});

/**
 * POST /enrichment/artist/:id
 * Enrich a single artist
 */
router.post("/artist/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const userId = req.user!.id;
    const settings = await enrichmentService.getSettings(userId);

    if (!settings.enabled) {
      return res.status(400).json({ error: "Enrichment is not enabled" });
    }

    const enrichmentData = await enrichmentService.enrichArtist(
      req.params.id,
      settings,
    );

    if (!enrichmentData) {
      return res.status(404).json({ error: "No enrichment data found" });
    }

    if (enrichmentData.confidence > 0.3) {
      await enrichmentService.applyArtistEnrichment(
        req.params.id,
        enrichmentData,
      );
    }

    res.json({
      success: true,
      confidence: enrichmentData.confidence,
      data: enrichmentData,
    });
  } catch (error) {
    safeError(res, "Enrich artist", error);
  }
});

/**
 * POST /enrichment/album/:id
 * Enrich a single album
 */
router.post("/album/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const userId = req.user!.id;
    const settings = await enrichmentService.getSettings(userId);

    if (!settings.enabled) {
      return res.status(400).json({ error: "Enrichment is not enabled" });
    }

    const enrichmentData = await enrichmentService.enrichAlbum(
      req.params.id,
      settings,
    );

    if (!enrichmentData) {
      return res.status(404).json({ error: "No enrichment data found" });
    }

    if (enrichmentData.confidence > 0.3) {
      await enrichmentService.applyAlbumEnrichment(
        req.params.id,
        enrichmentData,
      );
    }

    res.json({
      success: true,
      confidence: enrichmentData.confidence,
      data: enrichmentData,
    });
  } catch (error) {
    safeError(res, "Enrich album", error);
  }
});

/**
 * GET /enrichment/failures
 * Enrichment failures with filtering: track stages from TrackStage, artists and
 * podcasts from the ledger, in the EnrichmentFailure shape.
 */
// Administrators only: the records name files and paths across the whole library.
router.get("/failures", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { entityType, includeSkipped, includeResolved, limit, offset } =
      req.query;

    const options: any = {};
    if (entityType) options.entityType = entityType as string;
    if (includeSkipped === "true") options.includeSkipped = true;
    if (includeResolved === "true") options.includeResolved = true;
    const wantedLimit = parseInt(limit as string, 10);
    if (Number.isFinite(wantedLimit)) options.limit = Math.min(Math.max(wantedLimit, 1), 500);
    const wantedOffset = parseInt(offset as string, 10);
    if (Number.isFinite(wantedOffset)) options.offset = Math.max(wantedOffset, 0);

    const result = await enrichmentFailureService.getFailures(options);
    res.json(result);
  } catch (error) {
    logger.error("Get failures error:", error);
    res.status(500).json({ error: "Failed to get failures" });
  }
});

/**
 * GET /enrichment/failures/counts
 * Get failure counts by type
 */
router.get("/failures/counts", requireAuth, async (_req, res) => {
  try {
    const counts = await enrichmentFailureService.getFailureCounts();
    res.json(counts);
  } catch (error) {
    logger.error("Get failure counts error:", error);
    res.status(500).json({ error: "Failed to get failure counts" });
  }
});

/**
 * POST /enrichment/retry
 * Retry specific failed items
 */
router.post("/retry", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res
        .status(400)
        .json({ error: "Must provide array of failure IDs" });
    }

    // Reset retry count for these failures
    await enrichmentFailureService.resetRetryCount(ids);

    // Get the failures to determine what to retry
    const failures = await Promise.all(
      ids.map((id) => enrichmentFailureService.getFailure(id)),
    );

    // Group by entity type so existence can be checked with one findMany
    // per type instead of a findUnique+update per failure.
    const idsByType = new Map<string, Set<string>>();
    for (const failure of failures) {
      if (!failure) continue;
      if (!idsByType.has(failure.entityType)) {
        idsByType.set(failure.entityType, new Set());
      }
      idsByType.get(failure.entityType)!.add(failure.entityId);
    }

    const existingArtistIds = idsByType.has("artist")
      ? new Set(
          (
            await prisma.artist.findMany({
              where: { id: { in: [...idsByType.get("artist")!] } },
              select: { id: true },
            })
          ).map((a) => a.id),
        )
      : new Set<string>();

      const trackFailureIds = new Set<string>([
        ...(idsByType.get("track") ?? []),
        ...(idsByType.get("audio") ?? []),
        ...(idsByType.get("vibe") ?? []),
        ...(idsByType.get("scan") ?? []),
      ]);
    const existingTrackIds =
      trackFailureIds.size > 0
        ? new Set(
            (
              await prisma.track.findMany({
                where: { id: { in: [...trackFailureIds] } },
                select: { id: true },
              })
            ).map((t) => t.id),
          )
        : new Set<string>();

    let queued = 0;
    let skipped = 0;
    const toResolve: string[] = [];
    const artistIdsToReset: string[] = [];
    const stageReopenIds: string[] = [];

    for (const failure of failures) {
      if (!failure) continue;

      if (failure.entityType === "artist") {
        if (!existingArtistIds.has(failure.entityId)) {
          toResolve.push(failure.id);
          skipped++;
        } else {
          artistIdsToReset.push(failure.entityId);
          queued++;
        }
      } else {
        // Track-stage failure (track/audio/vibe/scan): retrying reopens the
        // question on the stage record (pending, fresh attempt, error cleared)
        // and the queue re-asks it. The record is what the engine decides from,
        // so no Track columns are reset.
        if (!existingTrackIds.has(failure.entityId)) {
          toResolve.push(failure.id);
          skipped++;
        } else {
          stageReopenIds.push(failure.id);
          queued++;
        }
      }
    }

    // One batch update per kind. Each is isolated so a failure resetting one
    // kind doesn't block the others.
    try {
      if (artistIdsToReset.length > 0) {
        await prisma.artist.updateMany({
          where: { id: { in: artistIdsToReset } },
          data: { enrichmentStatus: "pending", enrichmentFailures: 0 },
        });
      }
    } catch (error) {
      logger.error("Failed to reset artist enrichment for retry:", error);
    }

    try {
      if (stageReopenIds.length > 0) {
        await enrichmentFailureService.retryStageFailures(stageReopenIds);
      }
    } catch (error) {
      logger.error("Failed to reopen stage records for retry:", error);
    }

    try {
      if (toResolve.length > 0) {
        // Entities deleted since the failure was recorded - mark resolved
        await enrichmentFailureService.resolveFailures(toResolve);
      }
    } catch (error) {
      logger.error("Failed to resolve stale enrichment failures:", error);
    }

    res.json({
      message: `Queued ${queued} items for retry, ${skipped} skipped (entities no longer exist)`,
      queued,
      skipped,
    });
  } catch (error) {
    safeError(res, "Retry enrichment failures", error);
  }
});

/**
 * PUT /enrichment/artists/:id/metadata
 * Update artist metadata manually (non-destructive overrides)
 * User edits are stored as overrides; canonical data preserved for API lookups
 */
router.put("/artists/:id/metadata", requireAuth, requireAdmin, raisesLibraryRevision("artist edited"), async (req, res) => {
    try {
      const { name, bio, genres, heroUrl, mbid } = req.body;
      const badField = invalidOverrideField({ name, bio }, genres);
      if (badField) return res.status(400).json({ error: badField });

      const updateData: any = {};
      let hasOverrides = false;

      // Map user edits to override fields (non-destructive). Only the fields sent
      // change; a blank value (or null, or an empty genre list) clears that override
      // so enrichment shows through again.
      if (name !== undefined) {
        const displayName = normalizeOverrideText(name);
        updateData.displayName = displayName;
        if (displayName !== null) hasOverrides = true;

        // sortName follows displayName. Clearing the override files the artist under
        // its canonical name, fetched only in that case.
        const effectiveName =
          displayName !== null
            ? displayName
            : ((
                await prisma.artist.findUnique({
                  where: { id: req.params.id },
                  select: { name: true },
                })
              )?.name ?? "");
        updateData.sortName = artistSortName(effectiveName);
      }
      if (bio !== undefined) {
        updateData.userSummary = normalizeOverrideText(bio);
        if (updateData.userSummary !== null) hasOverrides = true;
      }
      let replacedHero: string | null = null;
      if (heroUrl !== undefined) {
        const accepted = await acceptArtworkValue("artist", req.params.id, heroUrl);
        if (accepted === null) {
          return res.status(400).json({ error: "heroUrl must be an http(s) URL of at most 2048 characters" });
        }
        if (accepted !== "unchanged") {
          replacedHero = (
            await prisma.artist.findUnique({ where: { id: req.params.id }, select: { userHeroUrl: true } })
          )?.userHeroUrl ?? null;
          updateData.userHeroUrl = accepted.store;
          if (accepted.store !== null) hasOverrides = true;
        }
      }
      if (genres !== undefined) {
        // A non-empty list is the artist's complete genre list; [] falls back to enrichment.
        updateData.userGenres = normalizeOverrideGenres(genres);
        if (updateData.userGenres.length > 0) hasOverrides = true;
      }

      // Set override flag
      if (hasOverrides) {
        updateData.hasUserOverrides = true;
      }

      // Reassign canonical MBID if provided (trim once; skip empty/whitespace/non-string)
      const trimmedMbid = typeof mbid === "string" ? mbid.trim() : "";
      if (trimmedMbid !== "") {
        try {
          await reassignArtistMbid(req.params.id, trimmedMbid);
        } catch (err) {
          if (err instanceof DuplicateMbidError) {
            return res.status(409).json({
              error: `MBID ${trimmedMbid} is already in use by another artist`,
            });
          }
          throw err;
        }
      }
  
      const updated = await prisma.artist.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
          albums: {
            select: {
              id: true,
              title: true,
              year: true,
              coverUrl: true,
            },
          },
        },
      });
      const artist = await settleOverrideFlag("artist", req.params.id, updated, {
        displayName: updated.displayName,
        userSummary: updated.userSummary,
        userHeroUrl: updated.userHeroUrl,
        userGenres: updated.userGenres,
      });

      // Invalidate Redis cache for artist hero image
      try {
        await redisClient.del(`hero:${req.params.id}`);
      } catch (err) {
        logger.warn("Failed to invalidate Redis cache:", err);
      }
      if (replacedHero && replacedHero !== artist.userHeroUrl) {
        await releaseUserArtworkFile(replacedHero);
      }
  
      res.json(artist);
    } catch (error) {
      safeError(res, "Update artist metadata", error);
    }
  });

/**
 * PUT /enrichment/albums/:id/metadata
 * Update album metadata manually (non-destructive overrides)
 * User edits are stored as overrides; canonical data preserved for API lookups
 */
router.put("/albums/:id/metadata", requireAuth, requireAdmin, raisesLibraryRevision("album edited"), async (req, res) => {
    try {
      const { title, year, genres, coverUrl, rgMbid } = req.body;
      const badField = invalidOverrideField({ title }, genres);
      if (badField) return res.status(400).json({ error: badField });

      const updateData: any = {};
      let hasOverrides = false;

      // Map user edits to override fields (non-destructive). Only the fields sent
      // change; blank/null/[] clears that override.
      if (title !== undefined) {
        const displayTitle = normalizeOverrideText(title);
        updateData.displayTitle = displayTitle;
        if (displayTitle !== null) hasOverrides = true;

        // sortName follows displayTitle, like the artist override. artistSortName is
        // text-generic, so it serves albums too.
        const effectiveTitle =
          displayTitle !== null
            ? displayTitle
            : ((
                await prisma.album.findUnique({
                  where: { id: req.params.id },
                  select: { title: true },
                })
              )?.title ?? "");
        updateData.sortName = artistSortName(effectiveTitle);
      }
      if (year !== undefined) {
        // An emptied field arrives as null (parseInt("") is NaN, which JSON sends as
        // null) and removes the override.
        const parsedYear = year === null || year === "" ? null : parseInt(year, 10);
        if (parsedYear !== null && Number.isNaN(parsedYear)) {
          return res.status(400).json({ error: "year must be a number" });
        }
        updateData.displayYear = parsedYear;
        if (parsedYear !== null) hasOverrides = true;
      }
      let replacedCover: string | null = null;
      if (coverUrl !== undefined) {
        const accepted = await acceptArtworkValue("album", req.params.id, coverUrl);
        if (accepted === null) {
          return res.status(400).json({ error: "coverUrl must be an http(s) URL of at most 2048 characters" });
        }
        if (accepted !== "unchanged") {
          replacedCover = (
            await prisma.album.findUnique({ where: { id: req.params.id }, select: { userCoverUrl: true } })
          )?.userCoverUrl ?? null;
          updateData.userCoverUrl = accepted.store;
          if (accepted.store !== null) hasOverrides = true;
        }
      }
      if (genres !== undefined) {
        // A non-empty list is the album's complete genre list; [] falls back to enrichment.
        updateData.userGenres = normalizeOverrideGenres(genres);
        if (updateData.userGenres.length > 0) hasOverrides = true;
      }
  
      // Set override flag
      if (hasOverrides) {
        updateData.hasUserOverrides = true;
      }
  
      // Reassign canonical rgMbid if provided (trim once; skip empty/whitespace/non-string)
      const trimmedRgMbid = typeof rgMbid === "string" ? rgMbid.trim() : "";
      if (trimmedRgMbid !== "") {
        try {
          await reassignAlbumRgMbid(req.params.id, trimmedRgMbid);
        } catch (err) {
          if (err instanceof DuplicateMbidError) {
            return res.status(409).json({
              error: `rgMbid ${trimmedRgMbid} is already in use by another album`,
            });
          }
          throw err;
        }
      }
  
      const updated = await prisma.album.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
          artist: {
            select: {
              id: true,
              name: true,
            },
          },
          tracks: {
            select: {
              id: true,
              title: true,
              trackNo: true,
              duration: true,
            },
          },
        },
      });
      const album = await settleOverrideFlag("album", req.params.id, updated, {
        displayTitle: updated.displayTitle,
        displayYear: updated.displayYear,
        userCoverUrl: updated.userCoverUrl,
        userGenres: updated.userGenres,
      });

      try {
        await redisClient.del(`album-cover:${req.params.id}`);
      } catch (err) {
        logger.warn("Failed to invalidate Redis cache:", err);
      }
      if (replacedCover && replacedCover !== album.userCoverUrl) {
        await releaseUserArtworkFile(replacedCover);
      }
  
      res.json(album);
    } catch (error) {
      safeError(res, "Update album metadata", error);
    }
  });

/**
 * PUT /enrichment/tracks/:id/metadata
 * Update track metadata manually (non-destructive overrides)
 * User edits are stored as overrides; canonical data preserved
 */
router.put("/tracks/:id/metadata", requireAuth, requireAdmin, raisesLibraryRevision("track edited"), async (req, res) => {
  try {
    const { title, trackNo } = req.body;
    const badField = invalidOverrideField({ title }, undefined);
    if (badField) return res.status(400).json({ error: badField });

    const updateData: any = {};
    let hasOverrides = false;

    // Map user edits to override fields (non-destructive); blank/null clears one.
    if (title !== undefined) {
      updateData.displayTitle = normalizeOverrideText(title);
      if (updateData.displayTitle !== null) hasOverrides = true;
    }
    if (trackNo !== undefined) {
      // Same as displayYear above: null clears the override, anything unparseable is the
      // caller's mistake and gets a 400 rather than a 500.
      const parsedTrackNo = trackNo === null || trackNo === "" ? null : parseInt(trackNo, 10);
      if (parsedTrackNo !== null && Number.isNaN(parsedTrackNo)) {
        return res.status(400).json({ error: "trackNo must be a number" });
      }
      updateData.displayTrackNo = parsedTrackNo;
      if (parsedTrackNo !== null) hasOverrides = true;
    }

    // Set override flag
    if (hasOverrides) {
      updateData.hasUserOverrides = true;
    }

    const updated = await prisma.track.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        album: {
          select: {
            id: true,
            title: true,
            artist: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });
    const track = await settleOverrideFlag("track", req.params.id, updated, {
      displayTitle: updated.displayTitle,
      displayTrackNo: updated.displayTrackNo,
    });

    res.json(track);
  } catch (error) {
    safeError(res, "Update track metadata", error);
  }
});

/**
 * POST /enrichment/artists/:id/reset
 * Reset artist metadata to canonical values (clear all user overrides)
 */
router.post("/artists/:id/reset", requireAuth, requireAdmin, raisesLibraryRevision("artist edit reset"), async (req, res) => {
  try {
    // Check if artist exists first
    const existingArtist = await prisma.artist.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, userHeroUrl: true },
    });

    if (!existingArtist) {
      return res.status(404).json({
        error: "Artist not found",
        message: "The artist may have been deleted",
      });
    }

    const artist = await prisma.artist.update({
      where: { id: req.params.id },
      data: {
        displayName: null,
        userSummary: null,
        userHeroUrl: null,
        userGenres: [],
        hasUserOverrides: false,
        // A reset clears displayName, so sortName has to file back under
        // the canonical name too -- same reason the PUT handler recomputes
        // it on clear.
        sortName: artistSortName(existingArtist.name),
      },
      include: {
        albums: {
          select: {
            id: true,
            title: true,
            year: true,
            coverUrl: true,
          },
        },
      },
    });

    // Invalidate Redis cache for artist hero image
    try {
      await redisClient.del(`hero:${req.params.id}`);
    } catch (err) {
      logger.warn("Failed to invalidate Redis cache:", err);
    }
    await releaseUserArtworkFile(existingArtist.userHeroUrl);

    res.json({
      message: "Artist metadata reset to original values",
      artist,
    });
  } catch (error) {
    if (!respondIfDeleted(res, error, "artist")) {
      safeError(res, "Reset artist metadata", error);
    }
  }
});

/**
 * POST /enrichment/albums/:id/reset
 * Reset album metadata to canonical values (clear all user overrides)
 */
router.post("/albums/:id/reset", requireAuth, requireAdmin, raisesLibraryRevision("album edit reset"), async (req, res) => {
  try {
    // Check if album exists first
    const existingAlbum = await prisma.album.findUnique({
      where: { id: req.params.id },
      select: { id: true, title: true, userCoverUrl: true },
    });

    if (!existingAlbum) {
      return res.status(404).json({
        error: "Album not found",
        message: "The album may have been deleted",
      });
    }

    const album = await prisma.album.update({
      where: { id: req.params.id },
      data: {
        displayTitle: null,
        displayYear: null,
        userCoverUrl: null,
        userGenres: [],
        hasUserOverrides: false,
        // A reset clears displayTitle, so sortName has to file back under
        // the canonical title too -- same reason the PUT handler recomputes
        // it on clear.
        sortName: artistSortName(existingAlbum.title),
      },
      include: {
        artist: {
          select: {
            id: true,
            name: true,
          },
        },
        tracks: {
          select: {
            id: true,
            title: true,
            trackNo: true,
            duration: true,
          },
        },
      },
    });

    try {
      await redisClient.del(`album-cover:${req.params.id}`);
    } catch (err) {
      logger.warn("Failed to invalidate Redis cache:", err);
    }
    await releaseUserArtworkFile(existingAlbum.userCoverUrl);

    res.json({
      message: "Album metadata reset to original values",
      album,
    });
  } catch (error) {
    if (!respondIfDeleted(res, error, "album")) {
      safeError(res, "Reset album metadata", error);
    }
  }
});

/**
 * POST /enrichment/tracks/:id/reset
 * Reset track metadata to canonical values (clear all user overrides)
 */
router.post("/tracks/:id/reset", requireAuth, requireAdmin, raisesLibraryRevision("track edit reset"), async (req, res) => {
  try {
    // Check if track exists first
    const existingTrack = await prisma.track.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });

    if (!existingTrack) {
      return res.status(404).json({
        error: "Track not found",
        message: "The track may have been deleted",
      });
    }

    const track = await prisma.track.update({
      where: { id: req.params.id },
      data: {
        displayTitle: null,
        displayTrackNo: null,
        hasUserOverrides: false,
      },
      include: {
        album: {
          select: {
            id: true,
            title: true,
            artist: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    res.json({
      message: "Track metadata reset to original values",
      track,
    });
  } catch (error) {
    if (!respondIfDeleted(res, error, "track")) {
      safeError(res, "Reset track metadata", error);
    }
  }
});

/**
 * GET /enrichment/concurrency
 * Get current enrichment concurrency configuration
 */
router.get("/concurrency", requireAuth, async (_req, res) => {
  try {
    const settings = await getSystemSettings();
    const concurrency = settings?.enrichmentConcurrency || 1;

    // Calculate estimated speeds based on concurrency
    const artistsPerMin = Math.round(10 * concurrency);
    const tracksPerMin = Math.round(60 * concurrency);

    res.json({
      concurrency,
      estimatedSpeed: `~${artistsPerMin} artists/min, ~${tracksPerMin} tracks/min`,
      artistsPerMin,
      tracksPerMin,
    });
  } catch (error) {
    logger.error("Failed to get enrichment settings:", error);
    res.status(500).json({ error: "Failed to get enrichment settings" });
  }
});

/**
 * PUT /enrichment/concurrency
 * Update enrichment concurrency configuration
 */
router.put("/concurrency", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { concurrency } = req.body;

    if (!concurrency || typeof concurrency !== "number") {
      return res
        .status(400)
        .json({ error: "Missing or invalid 'concurrency' parameter" });
    }

    // Clamp concurrency to 1-5
    const clampedConcurrency = Math.max(
      1,
      Math.min(5, Math.floor(concurrency)),
    );

    // Update system settings in database

    await prisma.systemSettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        enrichmentConcurrency: clampedConcurrency,
      },
      update: {
        enrichmentConcurrency: clampedConcurrency,
      },
    });

    // Invalidate cache so next read gets fresh value
    invalidateSystemSettingsCache();

    // Update rate limiter concurrency multiplier
    rateLimiter.updateConcurrencyMultiplier(clampedConcurrency);

    // Calculate estimated speeds
    const artistsPerMin = Math.round(10 * clampedConcurrency);
    const tracksPerMin = Math.round(60 * clampedConcurrency);

    logger.debug(
      `[Enrichment Settings] Updated concurrency to ${clampedConcurrency}`,
    );

    res.json({
      concurrency: clampedConcurrency,
      estimatedSpeed: `~${artistsPerMin} artists/min, ~${tracksPerMin} tracks/min`,
      artistsPerMin,
      tracksPerMin,
    });
  } catch (error) {
    logger.error("Failed to update enrichment settings:", error);
    res.status(500).json({ error: "Failed to update enrichment settings" });
  }
});

export default router;
