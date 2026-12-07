import { Request, Router } from "express";
import { prisma, Prisma } from "../../utils/db";
import { subsonicOk, subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { wrap } from "./mappers";
import { overrideOr } from "../../utils/metadataOverrides";
import { announcePlaybackState } from "../../services/playbackStateEvents";

export const queueRouter = Router();

type QueueTrack = {
    id: string;
    title?: string;
    duration?: number;
    artist?: { id?: string; name?: string } | null;
    album?: { id?: string; title?: string; coverArt?: string | null } | null;
};

function getQueueFromPlaybackState(queue: unknown): QueueTrack[] {
    if (!Array.isArray(queue)) return [];
    return queue
        .map((item) => (item && typeof item === "object" ? (item as QueueTrack) : null))
        .filter((item): item is QueueTrack => Boolean(item?.id));
}

function mapQueueEntry(item: QueueTrack) {
    return {
        "@_id": item.id,
        "@_title": item.title || "Unknown",
        "@_isDir": false,
        "@_isVideo": false,
        "@_type": "music",
        "@_albumId": item.album?.id || undefined,
        "@_album": item.album?.title || undefined,
        "@_artistId": item.artist?.id || undefined,
        "@_artist": item.artist?.name || undefined,
        // coverArt is an id for getCoverArt. The web player stores the album's
        // cover URL ("native:..." or https) in album.coverArt, which getCoverArt
        // cannot look up, so the album id is used whenever there is one.
        "@_coverArt": item.album?.id || (item.album?.coverArt && !/^(native:|https?:\/\/|\/)/.test(item.album.coverArt) ? item.album.coverArt : undefined),
        "@_duration": item.duration || 0,
    };
}

/**
 * Track ids as the full queue items the web player stores and renders, in the
 * given order; unknown ids are dropped.
 */
async function hydrateQueue(ids: string[]): Promise<QueueTrack[]> {
    if (ids.length === 0) return [];

    const tracks = await prisma.track.findMany({
        where: { id: { in: ids } },
        select: {
            id: true,
            title: true,
            duration: true,
            album: {
                select: {
                    id: true,
                    title: true,
                    coverUrl: true,
                    artist: { select: { id: true, name: true, displayName: true } },
                },
            },
        },
    });

    const byId = new Map(tracks.map((t) => [t.id, t]));
    return ids
        .map((id) => byId.get(id))
        .filter((t): t is NonNullable<typeof t> => t != null)
        .map((t) => ({
            id: t.id,
            title: t.title,
            duration: t.duration ?? undefined,
            artist: t.album?.artist
                ? {
                      id: t.album.artist.id,
                      name: overrideOr(t.album.artist.displayName, t.album.artist.name),
                  }
                : null,
            album: t.album
                ? {
                      id: t.album.id,
                      title: t.album.title,
                      coverArt: t.album.coverUrl,
                  }
                : null,
        }));
}

/** The client writing the queue, stored so other devices see who changed it. */
function clientName(req: Request): string {
    const c = req.query.c as string | undefined;
    return c && c.trim() ? c.trim().slice(0, 64) : "Kima";
}

queueRouter.all("/getPlayQueue.view", wrap(async (req, res) => {
    const userId = req.user!.id;
    const state = await prisma.playbackState.findUnique({ where: { userId } });

    const queue = getQueueFromPlaybackState(state?.queue);
    const currentIndex = state?.currentIndex ?? 0;
    const currentId = queue.length > 0
        ? queue[Math.min(Math.max(currentIndex, 0), queue.length - 1)]?.id
        : undefined;

    const entry = queue.map(mapQueueEntry);

    return subsonicOk(req, res, {
        playQueue: {
            "@_current": currentId,
            "@_position": state?.position ?? 0,
            "@_username": req.user!.username,
            "@_changed": state?.updatedAt?.toISOString() || new Date().toISOString(),
            "@_changedBy": state?.changedBy || "Kima",
            ...(entry.length > 0 ? { entry } : {}),
        },
    });
}));

queueRouter.all("/getPlayQueueByIndex.view", wrap(async (req, res) => {
    const userId = req.user!.id;
    const state = await prisma.playbackState.findUnique({ where: { userId } });

    const queue = getQueueFromPlaybackState(state?.queue);
    const currentIndex = queue.length > 0
        ? Math.min(Math.max(state?.currentIndex ?? 0, 0), queue.length - 1)
        : 0;

    const entry = queue.map(mapQueueEntry);

    return subsonicOk(req, res, {
        playQueueByIndex: {
            "@_currentIndex": currentIndex,
            "@_position": state?.position ?? 0,
            "@_username": req.user!.username,
            "@_changed": state?.updatedAt?.toISOString() || new Date().toISOString(),
            "@_changedBy": state?.changedBy || "Kima",
            ...(entry.length > 0 ? { entry } : {}),
        },
    });
}));

queueRouter.all("/savePlayQueue.view", wrap(async (req, res) => {
    const userId = req.user!.id;

    const rawIds = req.query.id;
    const ids: string[] = (
        Array.isArray(rawIds)
            ? rawIds
            : rawIds !== undefined
            ? [rawIds]
            : []
    ).filter(Boolean) as string[];

    const current = req.query.current as string | undefined;
    const positionRaw = req.query.position as string | undefined;
    const position = positionRaw ? parseInt(positionRaw, 10) : 0;
    const safePosition = Number.isFinite(position) && position >= 0 ? position : 0;

    if (ids.length > 0 && (!current || !ids.includes(current))) {
        return subsonicError(
            req,
            res,
            SubsonicError.MISSING_PARAM,
            "current must be present and included in id list"
        );
    }

    const queueItems = await hydrateQueue(ids);
    // Unknown ids were dropped, so the index is taken in the stored queue.
    const currentIndex = current
        ? Math.max(0, queueItems.findIndex((item) => item.id === current))
        : 0;

    const saved = await prisma.playbackState.upsert({
        where: { userId },
        update: {
            playbackType: "track",
            trackId: current || null,
            audiobookId: null,
            podcastId: null,
            queue: queueItems.length > 0 ? (queueItems as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            currentIndex,
            isShuffle: false,
            position: safePosition,
            changedBy: clientName(req),
        },
        create: {
            userId,
            playbackType: "track",
            trackId: current || null,
            audiobookId: null,
            podcastId: null,
            queue: queueItems.length > 0 ? (queueItems as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            currentIndex,
            isShuffle: false,
            position: safePosition,
            changedBy: clientName(req),
        },
    });
    announcePlaybackState(userId, saved.updatedAt, saved.changedBy);

    return subsonicOk(req, res);
}));

queueRouter.all("/savePlayQueueByIndex.view", wrap(async (req, res) => {
    const userId = req.user!.id;

    const rawIds = req.query.id;
    const ids: string[] = (
        Array.isArray(rawIds)
            ? rawIds
            : rawIds !== undefined
            ? [rawIds]
            : []
    ).filter(Boolean) as string[];

    const currentIndexRaw = req.query.currentIndex as string | undefined;
    const positionRaw = req.query.position as string | undefined;
    const position = positionRaw === undefined || positionRaw === ""
        ? 0
        : parseInt(positionRaw, 10);
    const safePosition = Number.isFinite(position) && position >= 0 ? position : 0;

    if (ids.length === 0 && currentIndexRaw !== undefined) {
        return subsonicError(
            req,
            res,
            SubsonicError.MISSING_PARAM,
            "currentIndex must not be set when id is not provided"
        );
    }

    if (ids.length > 0 && currentIndexRaw === undefined) {
        return subsonicError(
            req,
            res,
            SubsonicError.MISSING_PARAM,
            "Required parameter is missing: currentIndex"
        );
    }

    const parsedIndex = currentIndexRaw !== undefined ? parseInt(currentIndexRaw, 10) : 0;
    if (ids.length > 0 && (!Number.isInteger(parsedIndex) || parsedIndex < 0 || parsedIndex >= ids.length)) {
        return subsonicError(
            req,
            res,
            SubsonicError.MISSING_PARAM,
            "currentIndex must be between 0 and queue length - 1"
        );
    }

    const queueItems = await hydrateQueue(ids);
    // Unknown ids were dropped: map the requested position onto the stored
    // queue (the same occurrence of that id, since a queue may repeat songs).
    let storedIndex = 0;
    if (ids.length > 0) {
        const knownIds = new Set(queueItems.map((item) => item.id));
        const kept = ids.slice(0, parsedIndex).filter((id) => knownIds.has(id)).length;
        storedIndex = knownIds.has(ids[parsedIndex]) ? kept : Math.min(kept, Math.max(0, queueItems.length - 1));
    }
    const currentTrackId = queueItems[storedIndex]?.id ?? null;

    const saved = await prisma.playbackState.upsert({
        where: { userId },
        update: {
            playbackType: "track",
            trackId: currentTrackId,
            audiobookId: null,
            podcastId: null,
            queue: queueItems.length > 0 ? (queueItems as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            currentIndex: storedIndex,
            isShuffle: false,
            position: safePosition,
            changedBy: clientName(req),
        },
        create: {
            userId,
            playbackType: "track",
            trackId: currentTrackId,
            audiobookId: null,
            podcastId: null,
            queue: queueItems.length > 0 ? (queueItems as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            currentIndex: storedIndex,
            isShuffle: false,
            position: safePosition,
            changedBy: clientName(req),
        },
    });
    announcePlaybackState(userId, saved.updatedAt, saved.changedBy);

    return subsonicOk(req, res);
}));