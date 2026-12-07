import express from "express";
import { logger } from "../utils/logger";
import { prisma, Prisma } from "../utils/db";
import { requireAuth } from "../middleware/auth";
import { config } from "../config";
import { LiveQueueEntry, publicUserId, reportLive } from "../services/liveListening";
import { announcePlaybackState } from "../services/playbackStateEvents";

const router = express.Router();

/** Fallback when there is no settings row yet, and the ceiling on any setting. */
const QUEUE_LIMIT_DEFAULT = 10000;
const QUEUE_LIMIT_MIN = 100;
const QUEUE_LIMIT_MAX = 100000;

/** Cached for a minute: this is read on every queue write. */
let cachedLimit: { value: number; at: number } | null = null;

/** The operator's queue length limit, clamped on read in case the stored value was edited by hand. */
export async function queueLimit(): Promise<number> {
    if (cachedLimit && Date.now() - cachedLimit.at < 60_000) return cachedLimit.value;
    let value = QUEUE_LIMIT_DEFAULT;
    try {
        const settings = await prisma.systemSettings.findUnique({
            where: { id: "default" },
            select: { maxQueueLength: true },
        });
        if (settings?.maxQueueLength) value = settings.maxQueueLength;
    } catch {
        // A settings read that fails must not stop somebody's queue saving.
    }
    value = Math.min(QUEUE_LIMIT_MAX, Math.max(QUEUE_LIMIT_MIN, Math.floor(value)));
    cachedLimit = { value, at: Date.now() };
    return value;
}

/** The limit, for the client, so it does not have to guess. */
router.get("/limit", requireAuth, async (_req, res) => {
    res.json({ maxQueueLength: await queueLimit() });
});

/** The small fields of a saved state: everything but the (possibly very large) queue. */
const SUMMARY_SELECT = {
    playbackType: true,
    trackId: true,
    audiobookId: true,
    podcastId: true,
    currentIndex: true,
    isShuffle: true,
    position: true,
    changedBy: true,
    updatedAt: true,
} as const;

/** `position` is a 32-bit column: about 24 days in milliseconds, far beyond any track. */
const POSITION_MAX = 2_147_483_647;
const CHANGED_BY_MAX = 64;

/** A weak validator for one user's saved state; the user id keeps a shared browser cache apart. */
function stateTag(userId: string, updatedAt: Date): string {
    return `W/"pbs-${userId}-${updatedAt.getTime()}"`;
}

/** An ISO timestamp from the client (`since`, `baseUpdatedAt`); undefined when absent, null when malformed. */
function parseTimestamp(value: unknown): Date | null | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string" || value.length > 64) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
}

// Get current playback state for the authenticated user.
// `?since=<updatedAt>` (or If-None-Match with the ETag) answers with only
// `{ unchanged: true, updatedAt }` (or 304) while nothing changed, so a poll
// does not download the whole queue. Without either, the full state as before.
router.get("/", requireAuth, async (req, res) => {
    try {
        const userId = req.user!.id;
        const since = parseTimestamp(req.query.since);
        if (since === null) {
            return res.status(400).json({ error: "Invalid since timestamp" });
        }
        const conditional = since !== undefined || req.headers["if-none-match"] !== undefined;
        res.set("Cache-Control", "private, no-cache");

        if (conditional) {
            const current = await prisma.playbackState.findUnique({
                where: { userId },
                select: { updatedAt: true },
            });
            if (!current) {
                return res.json(null);
            }
            const tag = stateTag(userId, current.updatedAt);
            res.set("ETag", tag);
            if (req.headers["if-none-match"] === tag) {
                return res.status(304).end();
            }
            if (since && since.getTime() === current.updatedAt.getTime()) {
                return res.json({ unchanged: true, updatedAt: current.updatedAt });
            }
        }

        const playbackState = await prisma.playbackState.findUnique({
            where: { userId },
        });

        if (!playbackState) {
            return res.json(null);
        }

        res.set("ETag", stateTag(userId, playbackState.updatedAt));
        res.json(playbackState);
    } catch (error) {
        logger.error("Get playback state error:", error);
        res.status(500).json({ error: "Failed to get playback state" });
    }
});

// Update current playback state for the authenticated user
router.post("/", requireAuth, async (req, res) => {
    try {
        const userId = req.user!.id;
        const {
            playbackType,
            trackId,
            audiobookId,
            podcastId,
            queue,
            currentIndex,
            isShuffle,
            baseUpdatedAt,
            position,
            changedBy,
        } = req.body;
        // `?compact=1`: answer with the small fields only, not an echo of the
        // whole queue. Clients that do not ask still get the full row.
        const compact = req.query.compact === "1" || req.query.compact === "true";
        const base = parseTimestamp(baseUpdatedAt);
        if (base === null) {
            return res.status(400).json({ error: "Invalid baseUpdatedAt" });
        }

        if (!playbackType) {
            return res.status(400).json({ error: "playbackType is required" });
        }

        const validPlaybackTypes = ["track", "audiobook", "podcast"];
        if (!validPlaybackTypes.includes(playbackType)) {
            logger.warn(`[PlaybackState] Invalid playbackType: ${playbackType}`);
            return res.status(400).json({ error: "Invalid playbackType" });
        }

        // Optional, for resuming inside a track on another device: how far into the current item
        // playback is (milliseconds), and a name for the client that writes.
        const positionGiven = position !== undefined && position !== null;
        if (positionGiven && (typeof position !== "number" || !Number.isFinite(position) || position < 0)) {
            return res.status(400).json({ error: "Invalid position" });
        }
        const changedByGiven = changedBy !== undefined && changedBy !== null;
        if (changedByGiven && typeof changedBy !== "string") {
            return res.status(400).json({ error: "Invalid changedBy" });
        }
        const safePosition = positionGiven ? Math.min(Math.floor(position), POSITION_MAX) : 0;
        const safeChangedBy = changedByGiven ? changedBy.trim().slice(0, CHANGED_BY_MAX) || null : null;

        // A client that sends neither (the web app) leaves both alone, as before, with one
        // exception: when it moves to another item, the stored position and name described the
        // previous one, and keeping them would send another device into the new track at the old
        // track's second. Then they are reset.
        let itemChanged = false;
        if (!positionGiven || !changedByGiven) {
            const stored = await prisma.playbackState.findUnique({
                where: { userId },
                select: { playbackType: true, trackId: true, audiobookId: true, podcastId: true },
            });
            itemChanged =
                stored !== null &&
                (stored.playbackType !== playbackType ||
                    (trackId !== undefined && (trackId || null) !== stored.trackId) ||
                    (audiobookId !== undefined && (audiobookId || null) !== stored.audiobookId) ||
                    (podcastId !== undefined && (podcastId || null) !== stored.podcastId));
        }
        const positionUpdate = positionGiven ? { position: safePosition } : itemChanged ? { position: 0 } : {};
        const changedByUpdate = changedByGiven ? { changedBy: safeChangedBy } : itemChanged ? { changedBy: null } : {};

        let safeQueue: any[] | null = null;
        if (Array.isArray(queue) && queue.length > 0) {
            safeQueue = queue
                .slice(0, await queueLimit())
                .filter((item: any) => item && item.id)
                .map((item: any) => ({
                    id: String(item.id || ""),
                    title: String(item.title || "Unknown").substring(0, 500),
                    duration: Number(item.duration) || 0,
                    artist: item.artist ? {
                        id: String(item.artist.id || ""),
                        name: String(item.artist.name || "Unknown").substring(0, 200),
                    } : null,
                    album: item.album ? {
                        id: String(item.album.id || ""),
                        title: String(item.album.title || "Unknown").substring(0, 500),
                        coverArt: item.album.coverArt ? String(item.album.coverArt).substring(0, 1000) : null,
                    } : null,
                }));

            if (safeQueue.length === 0) {
                safeQueue = null;
            }
        }

        // A request without a `queue` is a partial update — a shuffle toggle, or a
        // track change within the queue the client already has. It must NOT clear
        // the stored queue: only an explicit array replaces it. Same for the fields
        // below; an omitted field is left alone rather than reset to its default.
        const queueProvided = Array.isArray(queue);
        const requestedIndex = Math.max(0, Math.floor(Number(currentIndex) || 0));

        // A partial update's index points into the queue already stored, so it
        // is clamped to that queue's length (read without loading the queue).
        let storedQueueLength: number | null = null;
        if (!queueProvided && typeof currentIndex === "number") {
            const rows = await prisma.$queryRaw<Array<{ length: number | null }>>`
                SELECT CASE WHEN jsonb_typeof("queue"::jsonb) = 'array'
                            THEN jsonb_array_length("queue"::jsonb) ELSE 0 END AS length
                FROM "PlaybackState" WHERE "userId" = ${userId}`;
            storedQueueLength = rows.length ? Number(rows[0].length ?? 0) : null;
        }

        const safeCurrentIndex = queueProvided
            ? Math.min(requestedIndex, safeQueue?.length ? safeQueue.length - 1 : 0)
            : storedQueueLength !== null
              ? Math.min(requestedIndex, Math.max(0, storedQueueLength - 1))
              : requestedIndex;

        const queueUpdate = queueProvided
            ? {
                  queue: safeQueue === null ? Prisma.DbNull : safeQueue,
                  currentIndex: safeCurrentIndex,
              }
            : typeof currentIndex === "number"
              ? { currentIndex: safeCurrentIndex }
              : {};

        const update = {
            playbackType,
            // Omitted fields are left alone: native clients send partial updates.
            ...(trackId !== undefined ? { trackId: trackId || null } : {}),
            ...(audiobookId !== undefined ? { audiobookId: audiobookId || null } : {}),
            ...(podcastId !== undefined ? { podcastId: podcastId || null } : {}),
            ...queueUpdate,
            ...(typeof isShuffle === "boolean" ? { isShuffle } : {}),
            ...positionUpdate,
            ...changedByUpdate,
        };
        const create = {
            userId,
            playbackType,
            trackId: trackId || null,
            audiobookId: audiobookId || null,
            podcastId: podcastId || null,
            queue: safeQueue === null ? Prisma.DbNull : safeQueue,
            currentIndex: safeCurrentIndex,
            isShuffle: isShuffle || false,
            position: safePosition,
            changedBy: safeChangedBy,
        };

        if (base) {
            // Compare-and-set: the write lands only on the state the client last
            // saw. A write from another device in between answers 409, and the
            // client fetches that state and merges instead of overwriting it.
            const written = await prisma.playbackState.updateMany({
                where: { userId, updatedAt: base },
                data: update,
            });
            if (written.count === 0) {
                const current = await prisma.playbackState.findUnique({
                    where: { userId },
                    select: { updatedAt: true },
                });
                if (current) {
                    return res.status(409).json({
                        error: "Playback state changed on another device",
                        updatedAt: current.updatedAt,
                    });
                }
                // The row is gone (cleared elsewhere): this save starts it again.
                await prisma.playbackState.upsert({ where: { userId }, update, create });
            }
            const saved = compact
                ? await prisma.playbackState.findUnique({ where: { userId }, select: SUMMARY_SELECT })
                : await prisma.playbackState.findUnique({ where: { userId } });
            if (saved) announcePlaybackState(userId, saved.updatedAt, saved.changedBy);
            return res.json(saved);
        }

        if (compact) {
            const saved = await prisma.playbackState.upsert({
                where: { userId }, update, create, select: SUMMARY_SELECT,
            });
            announcePlaybackState(userId, saved.updatedAt, saved.changedBy);
            return res.json(saved);
        }

        const playbackState = await prisma.playbackState.upsert({
            where: { userId },
            update,
            create,
        });

        announcePlaybackState(userId, playbackState.updatedAt, playbackState.changedBy);
        res.json(playbackState);
    } catch (error) {
        logger.error("Save playback state error:", error);
        res.status(500).json({ error: "Failed to save playback state" });
    }
});

const LIVE_STATUSES = new Set(["playing", "paused", "stopped"]);

function millis(value: unknown): number | null {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

// The web player's play/pause/seek/track changes, for the public live trip.
// 404 for everyone but the public user, so other players stop reporting.
router.post("/live", requireAuth, async (req, res) => {
    if (!config.publicVibe || req.user!.id !== (await publicUserId())) {
        return res.status(404).json({ error: "Not available" });
    }
    const { status, trackId, position, duration, queue } = req.body ?? {};
    const positionMs = millis(position);
    const durationMs = millis(duration);
    if (!LIVE_STATUSES.has(status) || typeof trackId !== "string" || !trackId || positionMs === null || durationMs === null) {
        return res.status(400).json({ error: "status, trackId, position and duration are required" });
    }
    const upNext: LiveQueueEntry[] = Array.isArray(queue)
        ? queue
            .filter((e: any) => e && typeof e.trackId === "string" && millis(e.duration) !== null)
            .map((e: any) => ({ trackId: e.trackId, duration: millis(e.duration)! }))
        : [];
    reportLive({ status, trackId, position: positionMs, duration: durationMs, queue: upNext });
    res.json({ ok: true });
});

// Clear playback state (when user stops playback completely)
router.delete("/", requireAuth, async (req, res) => {
    try {
        const userId = req.user!.id;

        // deleteMany, so clearing state that is already gone succeeds; clients call
        // this to recover from state pointing at something deleted.
        const removed = await prisma.playbackState.deleteMany({
            where: { userId },
        });

        if (removed.count > 0) announcePlaybackState(userId, null, null);
        res.json({ success: true, cleared: removed.count });
    } catch (error) {
        logger.error("Delete playback state error:", error);
        res.status(500).json({ error: "Failed to delete playback state" });
    }
});

export default router;
