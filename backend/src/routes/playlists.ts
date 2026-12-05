import { Router, raw, type Response } from "express";
import sharp from "sharp";
import { logger } from "../utils/logger";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireAuthOrToken, requireMusicPermission } from "../middleware/auth";
import { prisma } from "../utils/db";
import { sessionLog } from "../utils/playlistLogger";
import { safeError } from "../utils/errors";
import { toAudioFeaturesDTO } from "../utils/audioFeatures";
import { TRACK_LIST_SELECT } from "../utils/trackSelects";
import {
    requirePlaylistOwner,
    requirePlaylistReader,
} from "../middleware/playlistOwner";
import * as playlistService from "../services/playlistService";
import { eventBus } from "../services/eventBus";
import { proxyPreviewStream } from "../utils/previewProxy";
import { soulseekConfigured } from "../utils/soulseekConfigured";
import {
    smartRulesSchema,
    previewSmartRules,
    refreshSmartPlaylist,
    takeManualRefreshSlot,
} from "../services/smartPlaylists";

const router = Router();

router.use(requireAuthOrToken);

/** Columns added for smart playlists; kept out of the pre-existing response shapes. */
function withoutSmartColumns<T extends { smartRules?: unknown; smartRefreshedAt?: unknown }>(
    playlist: T
): Omit<T, "smartRules" | "smartRefreshedAt"> {
    const { smartRules: _rules, smartRefreshedAt: _refreshed, ...rest } = playlist;
    return rest;
}

const SMART_READ_ONLY = {
    error: "Smart playlists are filled by their rules. Convert it to a regular playlist to edit its tracks.",
    code: "SMART_PLAYLIST_READ_ONLY",
} as const;

/** 409 for manual item edits on a smart playlist; true when the response was sent. */
function rejectSmartEdit(isSmart: boolean | undefined, res: Response): boolean {
    if (!isSmart) return false;
    res.status(409).json(SMART_READ_ONLY);
    return true;
}

async function getOwnedPendingTrack(
    userId: string,
    playlistId: string,
    pendingTrackId: string
) {
    const pendingTrack = await prisma.playlistPendingTrack.findUnique({
        where: { id: pendingTrackId },
        include: {
            playlist: {
                select: {
                    id: true,
                    userId: true,
                },
            },
        },
    });

    if (!pendingTrack) {
        return { error: "pending_not_found" as const };
    }

    if (pendingTrack.playlist.id !== playlistId) {
        return { error: "playlist_mismatch" as const };
    }

    if (pendingTrack.playlist.userId !== userId) {
        return { error: "forbidden" as const };
    }

    return { pendingTrack };
}

/** The first four items of a playlist, as the cover mosaic reads them. */
type CoverCandidate = { id: string; track: { album: { coverUrl: string | null } } };

/**
 * The first four items (by rank) of each playlist, for the cover mosaic, in one
 * query. A nested `items: { take: 4 }` include makes Prisma 5 load every item of
 * every listed playlist and cut the list in memory.
 */
async function coverCandidates(playlistIds: string[]): Promise<Map<string, CoverCandidate[]>> {
    const byPlaylist = new Map<string, CoverCandidate[]>();
    if (playlistIds.length === 0) return byPlaylist;
    const rows = await prisma.$queryRaw<
        Array<{ playlistId: string; id: string; coverUrl: string | null }>
    >`
        SELECT pl.id AS "playlistId", c.id, c."coverUrl"
        FROM unnest(${playlistIds}::text[]) AS pl(id)
        CROSS JOIN LATERAL (
            SELECT pi.id, pi.rank, a."coverUrl"
            FROM "PlaylistItem" pi
            JOIN "Track" t ON t.id = pi."trackId"
            JOIN "Album" a ON a.id = t."albumId"
            WHERE pi."playlistId" = pl.id
            ORDER BY pi.rank ASC, pi.id ASC
            LIMIT 4
        ) c
        ORDER BY pl.id, c.rank ASC, c.id ASC
    `;
    for (const row of rows) {
        const list = byPlaylist.get(row.playlistId) ?? [];
        list.push({ id: row.id, track: { album: { coverUrl: row.coverUrl } } });
        byPlaylist.set(row.playlistId, list);
    }
    return byPlaylist;
}

const createPlaylistSchema = z.object({
    name: z.string().min(1).max(200),
    isPublic: z.boolean().optional().default(false),
});

const updatePlaylistSchema = z.object({
    name: z.string().min(1).max(200).optional(),
    isPublic: z.boolean().optional(),
});

const addTracksSchema = z
    .object({
        trackId: z.string().optional(),
        trackIds: z.array(z.string()).min(1).max(1000).optional(),
    })
    .refine((d) => Boolean(d.trackId) !== Boolean(d.trackIds), {
        message: "Provide exactly one of trackId or trackIds",
    });

const removeTracksSchema = z.object({
    trackIds: z.array(z.string()).min(1).max(1000),
});

const moveItemSchema = z.object({
    afterItemId: z.string().nullable().optional(),
});

// GET /playlists/studio
// Dedicated, bounded server-side browsing for the playlist workspace.
// The original GET /playlists array contract remains unchanged for existing consumers.
const playlistStudioQuerySchema = z.object({
    q: z.string().trim().max(120).default(""),
    scope: z.enum(["visible", "hidden"]).default("visible"),
    owner: z.enum(["all", "mine", "shared"]).default("all"),
    sort: z.enum(["recent", "oldest", "name-asc", "name-desc"]).default("recent"),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(60).default(24),
}).strict();

router.get("/studio", async (req, res) => {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const parsed = playlistStudioQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return res.status(400).json({ error: "Invalid playlist search parameters" });
    }
    const { q, scope, owner, sort, page, limit } = parsed.data;
    const userId = req.user.id;
    // Start from read permissions. A filter must NEVER expand access rights.
    const access: Prisma.PlaylistWhereInput = {
        OR: [{ userId }, { isPublic: true }],
    };
    const search: Prisma.PlaylistWhereInput = q
        ? { name: { contains: q, mode: "insensitive" } }
        : {};
    const ownership: Prisma.PlaylistWhereInput = owner === "mine"
        ? { userId }
        : owner === "shared"
            ? { userId: { not: userId }, isPublic: true }
            : {};
    const base: Prisma.PlaylistWhereInput = { AND: [access, search, ownership] };
    const withScope = (selected: "visible" | "hidden"): Prisma.PlaylistWhereInput => ({
        AND: [
            base,
            { hiddenByUsers: selected === "hidden" ? { some: { userId } } : { none: { userId } } },
        ],
    });

    const orderBy: Prisma.PlaylistOrderByWithRelationInput[] =
        sort === "name-asc" ? [{ name: "asc" }, { id: "asc" }] :
        sort === "name-desc" ? [{ name: "desc" }, { id: "asc" }] :
        sort === "oldest" ? [{ createdAt: "asc" }, { id: "asc" }] :
        [{ createdAt: "desc" }, { id: "desc" }];

    try {
        const [visible, hidden, playlists] = await Promise.all([
            prisma.playlist.count({ where: withScope("visible") }),
            prisma.playlist.count({ where: withScope("hidden") }),
            prisma.playlist.findMany({
                where: withScope(scope),
                orderBy,
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    id: true, name: true, userId: true, isPublic: true,
                    createdAt: true, updatedAt: true, smartRules: true,
                    user: { select: { username: true } },
                    customCover: { select: { updatedAt: true } },
                    _count: { select: { items: true } },
                },
            }),
        ]);
        const covers = await coverCandidates(playlists.map((playlist) => playlist.id));
        const total = scope === "hidden" ? hidden : visible;
        res.setHeader("Cache-Control", "private, no-store");
        return res.json({
            items: playlists.map(({ _count, customCover, smartRules, ...playlist }) => ({
                ...playlist,
                items: covers.get(playlist.id) ?? [],
                isSmart: smartRules !== null && smartRules !== undefined,
                coverUpdatedAt: customCover?.updatedAt.toISOString() ?? null,
                trackCount: _count.items,
                isOwner: playlist.userId === userId,
                isHidden: scope === "hidden",
            })),
            page,
            limit,
            total,
            pages: Math.max(1, Math.ceil(total / limit)),
            counts: { visible, hidden },
        });
    } catch (error) {
        logger.error("Playlist Studio search error:", error);
        return res.status(500).json({ error: "Could not search playlists" });
    }
});

// GET /playlists
// Preserve the legacy array response and 100-item cap while rejecting
// malformed offsets that previously caused Prisma errors or 500 responses.
const legacyPlaylistPageSchema = z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).default(50),
    // Optional: add-to-playlist pickers hide rule-based playlists, whose
    // items are read-only. The response shape is unchanged either way.
    excludeSmart: z.enum(["true", "false"]).optional(),
});
router.get("/", async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;

        if ((req.query.page !== undefined && typeof req.query.page !== "string")
            || (req.query.limit !== undefined && typeof req.query.limit !== "string")
            || (req.query.excludeSmart !== undefined && typeof req.query.excludeSmart !== "string")) {
            return res.status(400).json({ error: "Invalid playlist pagination" });
        }
        const parsed = legacyPlaylistPageSchema.safeParse(req.query);
        if (!parsed.success) {
            return res.status(400).json({ error: "Invalid playlist pagination" });
        }
        const { page } = parsed.data;
        const limit = Math.min(parsed.data.limit, 100);
        const excludeSmart = parsed.data.excludeSmart === "true";

        // Get user's hidden playlists
        const hiddenPlaylists = await prisma.hiddenPlaylist.findMany({
            where: { userId },
            select: { playlistId: true },
        });
        const hiddenPlaylistIds = new Set(
            hiddenPlaylists.map((h) => h.playlistId)
        );

        const playlists = await prisma.playlist.findMany({
            where: {
                OR: [{ userId }, { isPublic: true }],
                ...(excludeSmart ? { smartRules: { equals: Prisma.DbNull } } : {}),
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
            include: {
                user: {
                    select: {
                        username: true,
                    },
                },
                _count: {
                    select: { items: true },
                },
                customCover: { select: { updatedAt: true } },
            },
        });
        const covers = await coverCandidates(playlists.map((playlist) => playlist.id));

        const playlistsWithCounts = playlists.map(({ customCover, ...playlist }) => ({
            ...withoutSmartColumns(playlist),
            items: covers.get(playlist.id) ?? [],
            coverUpdatedAt: customCover?.updatedAt.toISOString() ?? null,
            trackCount: playlist._count.items,
            isOwner: playlist.userId === userId,
            isHidden: hiddenPlaylistIds.has(playlist.id),
        }));

        res.setHeader("Cache-Control", "private, no-store");
        res.json(playlistsWithCounts);
    } catch (error) {
        logger.error("Get playlists error:", error);
        res.status(500).json({ error: "Failed to get playlists" });
    }
});

// POST /playlists
router.post("/", async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;
        const data = createPlaylistSchema.parse(req.body);

        const playlist = await prisma.playlist.create({
            data: {
                userId,
                name: data.name,
                isPublic: data.isPublic,
            },
        });

        res.json(withoutSmartColumns(playlist));
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res
                .status(400)
                .json({ error: "Invalid request", details: error.issues });
        }
        logger.error("Create playlist error:", error);
        res.status(500).json({ error: "Failed to create playlist" });
    }
});

// ── Smart (rule-based) playlists ────────────────────────────────────────────
// Rules are validated by services/smartPlaylists; items are materialized into
// the ordinary playlist items on every refresh, so all readers keep working.
const createSmartPlaylistSchema = z.object({
    name: z.string().trim().min(1).max(200),
    isPublic: z.boolean().optional().default(false),
    rules: smartRulesSchema,
}).strict();
const updateSmartRulesSchema = z.object({ rules: smartRulesSchema }).strict();

const NOT_SMART = {
    error: "This is not a smart playlist",
    code: "NOT_A_SMART_PLAYLIST",
} as const;

function invalidRules(res: Response, error: z.ZodError) {
    return res.status(400).json({
        error: "Invalid smart playlist rules",
        code: "INVALID_SMART_RULES",
        details: error.issues,
    });
}

// POST /playlists/smart/preview  { rules }  — evaluates without saving anything.
router.post("/smart/preview", async (req, res) => {
    const parsed = updateSmartRulesSchema.safeParse(req.body ?? {});
    if (!parsed.success) return invalidRules(res, parsed.error);
    try {
        const preview = await previewSmartRules(req.user!.id, parsed.data.rules);
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(preview);
    } catch (error) {
        logger.error("Smart playlist preview error:", error);
        return res.status(500).json({ error: "Could not preview smart playlist" });
    }
});

// POST /playlists/smart  { name, isPublic?, rules }  — creates and fills it.
router.post("/smart", async (req, res) => {
    const parsed = createSmartPlaylistSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        const rulesIssue = parsed.error.issues.some((issue) => issue.path[0] === "rules");
        return rulesIssue
            ? invalidRules(res, parsed.error)
            : res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const userId = req.user!.id;
    const { name, isPublic, rules } = parsed.data;
    let playlistId: string | null = null;
    try {
        const created = await prisma.playlist.create({
            data: { userId, name, isPublic, smartRules: rules as Prisma.InputJsonValue },
            select: { id: true },
        });
        playlistId = created.id;
        const refreshed = await refreshSmartPlaylist(playlistId);
        const playlist = await prisma.playlist.findUniqueOrThrow({
            where: { id: playlistId },
            select: {
                id: true, name: true, userId: true, isPublic: true,
                createdAt: true, updatedAt: true, smartRules: true, smartRefreshedAt: true,
            },
        });
        return res.status(201).json({
            ...playlist,
            smartRefreshedAt: playlist.smartRefreshedAt?.toISOString() ?? null,
            isSmart: true,
            isOwner: true,
            trackCount: refreshed?.trackCount ?? 0,
        });
    } catch (error) {
        logger.error("Create smart playlist error:", error);
        // Do not leave an empty half-built playlist behind.
        if (playlistId) {
            await prisma.playlist.delete({ where: { id: playlistId } }).catch(() => undefined);
        }
        return res.status(500).json({ error: "Failed to create smart playlist" });
    }
});

// PUT /playlists/:id/smart  { rules }  — owner edits the rules; items are rebuilt.
router.put("/:id/smart", requirePlaylistOwner, async (req, res) => {
    if (!req.playlist?.isSmart) return res.status(409).json(NOT_SMART);
    const parsed = updateSmartRulesSchema.safeParse(req.body ?? {});
    if (!parsed.success) return invalidRules(res, parsed.error);
    try {
        await prisma.playlist.update({
            where: { id: req.params.id },
            data: { smartRules: parsed.data.rules as Prisma.InputJsonValue },
        });
        const refreshed = await refreshSmartPlaylist(req.params.id);
        return res.json({
            id: req.params.id,
            isSmart: true,
            smartRules: parsed.data.rules,
            smartRefreshedAt: refreshed?.refreshedAt.toISOString() ?? null,
            trackCount: refreshed?.trackCount ?? 0,
        });
    } catch (error) {
        logger.error("Update smart playlist rules error:", error);
        return res.status(500).json({ error: "Failed to update smart playlist" });
    }
});

// POST /playlists/:id/smart/refresh  — owner asks for a rebuild now (rate-limited).
router.post("/:id/smart/refresh", requirePlaylistOwner, async (req, res) => {
    if (!req.playlist?.isSmart) return res.status(409).json(NOT_SMART);
    const waitMs = takeManualRefreshSlot(req.params.id);
    if (waitMs > 0) {
        res.setHeader("Retry-After", String(Math.ceil(waitMs / 1000)));
        return res.status(429).json({
            error: "This smart playlist was refreshed moments ago. Try again shortly.",
            code: "SMART_REFRESH_RATE_LIMITED",
            retryAfterSeconds: Math.ceil(waitMs / 1000),
        });
    }
    try {
        const refreshed = await refreshSmartPlaylist(req.params.id);
        if (!refreshed) return res.status(409).json(NOT_SMART);
        return res.json({
            id: req.params.id,
            trackCount: refreshed.trackCount,
            smartRefreshedAt: refreshed.refreshedAt.toISOString(),
        });
    } catch (error) {
        logger.error("Refresh smart playlist error:", error);
        return res.status(500).json({ error: "Failed to refresh smart playlist" });
    }
});

// DELETE /playlists/:id/smart  — convert to a regular playlist, keeping its current tracks.
router.delete("/:id/smart", requirePlaylistOwner, async (req, res) => {
    try {
        if (req.playlist?.isSmart) {
            await prisma.$transaction(async (tx) => {
                await playlistService.lockPlaylist(tx, req.params.id);
                await tx.playlist.update({
                    where: { id: req.params.id },
                    data: { smartRules: Prisma.DbNull, smartRefreshedAt: null },
                });
            });
            eventBus.emit({
                type: "playlist:updated",
                userId: req.user!.id,
                payload: { playlistId: req.params.id },
            });
        }
        return res.json({ id: req.params.id, isSmart: false });
    } catch (error) {
        logger.error("Convert smart playlist error:", error);
        return res.status(500).json({ error: "Failed to convert smart playlist" });
    }
});

// Playlist Studio: upload only raster images. The API receives raw bytes, not
// data URLs or paths. Re-encoding strips metadata and prevents SVG/polyglot
// content being served as an image. Auth checks run before parsing the upload.
const MAX_COVER_INPUT_BYTES = 3 * 1024 * 1024;
const MAX_COVER_OUTPUT_BYTES = 256 * 1024;
const parseCoverUpload = raw({
    type: ["image/jpeg", "image/png", "image/webp"],
    limit: MAX_COVER_INPUT_BYTES,
});

router.post("/:id/cover", requirePlaylistOwner, (req, res, next) => {
    parseCoverUpload(req, res, (error) => {
        if (error) {
            const tooLarge = (error as { type?: string }).type === "entity.too.large";
            return res.status(tooLarge ? 413 : 400).json({
                error: tooLarge ? "Playlist cover exceeds 3 MB" : "Invalid playlist cover upload",
            });
        }
        next();
    });
}, async (req, res) => {
    const bytes: unknown = req.body;
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
        return res.status(400).json({ error: "Supply a JPEG, PNG or WebP image" });
    }
    let imageData: Buffer;
    try {
        const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "error", animated: false });
        const metadata = await image.metadata();
        if (!["jpeg", "png", "webp"].includes(metadata.format ?? "")) {
            return res.status(415).json({ error: "Unsupported playlist cover image" });
        }
        imageData = await sharp(bytes, {
            limitInputPixels: 16_000_000, failOn: "error", animated: false,
        }).rotate().resize(512, 512, { fit: "cover" }).webp({ quality: 80, effort: 4 }).toBuffer();
        if (imageData.length > MAX_COVER_OUTPUT_BYTES) {
            return res.status(413).json({ error: "Playlist cover cannot be compressed safely" });
        }
    } catch {
        return res.status(400).json({ error: "Invalid or oversized playlist cover image" });
    }
    try {
        const cover = await prisma.playlistCustomCover.upsert({
            where: { playlistId: req.params.id },
            create: { playlistId: req.params.id, imageData },
            update: { imageData },
            select: { updatedAt: true },
        });
        res.setHeader("Cache-Control", "no-store");
        return res.json({ coverUpdatedAt: cover.updatedAt.toISOString() });
    } catch (error) {
        logger.error("Update playlist cover error:", error);
        return res.status(500).json({ error: "Failed to update playlist cover" });
    }
});

router.get("/:id/cover", requirePlaylistReader, async (req, res) => {
    try {
        // Verify read rights again with the image read: a public playlist may
        // become private after requirePlaylistReader's initial authorization.
        const cover = await prisma.playlistCustomCover.findFirst({
            where: {
                playlistId: req.params.id,
                playlist: {
                    is: { OR: [{ userId: req.user!.id }, { isPublic: true }] },
                },
            },
            select: { imageData: true },
        });
        if (!cover) return res.status(404).end();
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "private, no-store");
        return res.send(Buffer.from(cover.imageData));
    } catch (error) {
        logger.error("Get playlist cover error:", error);
        return res.status(500).end();
    }
});

router.delete("/:id/cover", requirePlaylistOwner, async (req, res) => {
    try {
        await prisma.playlistCustomCover.deleteMany({
            where: { playlistId: req.params.id },
        });
        res.setHeader("Cache-Control", "no-store");
        return res.json({ coverUpdatedAt: null });
    } catch (error) {
        logger.error("Remove playlist cover error:", error);
        return res.status(500).json({ error: "Failed to remove playlist cover" });
    }
});

// POST /playlists/:id/duplicate
// Copy only playable local tracks into a NEW PRIVATE playlist. No pending
// downloads, Spotify links or background jobs are copied or started.
const duplicatePlaylistSchema = z.object({
    name: z.string().trim().min(1).max(200).optional(),
}).strict();
const MAX_DUPLICATE_TRACKS = 2000;

router.post("/:id/duplicate", requirePlaylistReader, async (req, res) => {
    const parsed = duplicatePlaylistSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "Invalid playlist copy name" });
    const userId = req.user!.id;
    try {
        const result = await prisma.$transaction(async (tx) => {
            // Recheck read access INSIDE the transaction. Public access can be
            // revoked between the middleware lookup and this query.
            const source = await tx.playlist.findFirst({
                where: { id: req.params.id, OR: [{ userId }, { isPublic: true }] },
                select: {
                    name: true,
                    _count: { select: { items: true, pendingTracks: true } },
                    items: {
                        where: {
                            track: {
                                missingSince: null,
                                corrupt: false,
                                album: { location: "LIBRARY" },
                            },
                        },
                        orderBy: [{ rank: "asc" }, { id: "asc" }],
                        take: MAX_DUPLICATE_TRACKS,
                        select: { trackId: true, sort: true, rank: true },
                    },
                },
            });
            if (!source) return { error: "not_found" as const };
            if (source._count.items > MAX_DUPLICATE_TRACKS) {
                return { error: "too_large" as const };
            }
            const name = parsed.data.name ?? `${source.name.slice(0, 193)} (copy)`;
            // An independent playlist: never inherit public access, Spotify
            // connection, mix identity, pending tracks, or hidden-by users.
            const target = await tx.playlist.create({
                data: { userId, name, isPublic: false },
                select: { id: true, name: true },
            });
            if (source.items.length > 0) {
                await tx.playlistItem.createMany({
                    data: source.items.map((item, index) => ({
                        playlistId: target.id,
                        trackId: item.trackId,
                        // rank is canonical. Source sort can be stale after
                        // drag-reorder; normalize it for legacy sort readers.
                        sort: index,
                        rank: item.rank,
                    })),
                });
            }
            return {
                target,
                copiedTrackCount: source.items.length,
                skippedTrackCount: source._count.items - source.items.length,
                skippedPendingCount: source._count.pendingTracks,
            };
        });
        if ("error" in result) {
            return result.error === "too_large"
                ? res.status(413).json({ error: "Playlist is too large to duplicate" })
                : res.status(404).json({ error: "Playlist not found" });
        }
        return res.status(201).json({
            id: result.target.id,
            name: result.target.name,
            copiedTrackCount: result.copiedTrackCount,
            skippedTrackCount: result.skippedTrackCount,
            skippedPendingCount: result.skippedPendingCount,
            isPublic: false,
        });
    } catch (error) {
        logger.error("Duplicate playlist error:", error);
        return res.status(500).json({ error: "Failed to duplicate playlist" });
    }
});

// GET /playlists/:id
router.get("/:id", requirePlaylistReader, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;

        // Recheck read permission in the content query itself: a shared
        // playlist may become private after requirePlaylistReader approved it.
        // Do not return tracks or pending metadata on a stale middleware grant.
        const playlist = await prisma.playlist.findFirst({
            where: {
                id: req.params.id,
                OR: [{ userId }, { isPublic: true }],
            },
            include: {
                user: {
                    select: {
                        username: true,
                    },
                },
                customCover: { select: { updatedAt: true } },
                hiddenByUsers: {
                    where: { userId },
                    select: { id: true },
                },
                items: {
                    include: {
                        track: {
                            select: {
                                ...TRACK_LIST_SELECT,
                                album: {
                                    include: {
                                        artist: {
                                            select: {
                                                id: true,
                                                name: true,
                                                mbid: true,
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    orderBy: { rank: "asc" },
                },
                pendingTracks: {
                    orderBy: { rank: "asc" },
                },
            },
        });

        if (!playlist) {
            return res.status(404).json({ error: "Playlist not found" });
        }

        // Format playlist items
        const formattedItems = playlist.items.map((item) => ({
            ...item,
            type: "track" as const,
            track: {
                ...item.track,
                album: {
                    ...item.track.album,
                    coverArt: item.track.album.coverUrl,
                },
                audioFeatures: toAudioFeaturesDTO(item.track),
            },
        }));

        // Format pending tracks
        const formattedPending = playlist.pendingTracks.map((pending) => ({
            id: pending.id,
            type: "pending" as const,
            sort: pending.sort,
            rank: pending.rank,
            pending: {
                id: pending.id,
                artist: pending.spotifyArtist,
                title: pending.spotifyTitle,
                album: pending.spotifyAlbum,
                previewUrl: pending.deezerPreviewUrl,
                missingFromDisk: pending.missingFromDisk,
            },
        }));

        const { customCover, smartRules, smartRefreshedAt, ...playlistFields } = playlist;
        const isOwner = playlist.userId === userId;
        const isSmart = smartRules !== null && smartRules !== undefined;
        res.setHeader("Cache-Control", "private, no-store");
        res.json({
            ...playlistFields,
            coverUpdatedAt: customCover?.updatedAt.toISOString() ?? null,
            isSmart,
            // The rules are the owner's; other readers only learn that it is smart.
            ...(isOwner && isSmart ? { smartRules } : {}),
            smartRefreshedAt: smartRefreshedAt ? smartRefreshedAt.toISOString() : null,
            isOwner,
            isHidden: playlist.hiddenByUsers.length > 0,
            trackCount: playlist.items.length,
            pendingCount: playlist.pendingTracks.length,
            // Each row is sent once. Items and pending tracks share one rank
            // space, so a client interleaves them by comparing `rank` strings;
            // the former `mergedItems` copy doubled the payload.
            items: formattedItems,
            pendingTracks: formattedPending,
        });
    } catch (error) {
        logger.error("Get playlist error:", error);
        res.status(500).json({ error: "Failed to get playlist" });
    }
});

// PUT /playlists/:id
router.put("/:id", requirePlaylistOwner, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const data = updatePlaylistSchema.parse(req.body);

        const playlist = await prisma.playlist.update({
            where: { id: req.params.id },
            data: {
                ...(data.name !== undefined && { name: data.name }),
                ...(data.isPublic !== undefined && { isPublic: data.isPublic }),
            },
        });

        res.json(withoutSmartColumns(playlist));
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res
                .status(400)
                .json({ error: "Invalid request", details: error.issues });
        }
        logger.error("Update playlist error:", error);
        res.status(500).json({ error: "Failed to update playlist" });
    }
});

// POST /playlists/:id/hide - Hide any playlist from your view
router.post("/:id/hide", requirePlaylistReader, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;
        const playlistId = req.params.id;

        // Create hidden record (upsert to handle re-hiding)
        await prisma.hiddenPlaylist.upsert({
            where: {
                userId_playlistId: { userId, playlistId },
            },
            create: { userId, playlistId },
            update: {},
        });

        res.json({ message: "Playlist hidden", isHidden: true });
    } catch (error) {
        logger.error("Hide playlist error:", error);
        res.status(500).json({ error: "Failed to hide playlist" });
    }
});

// DELETE /playlists/:id/hide - Unhide a shared playlist
router.delete("/:id/hide", async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;
        const playlistId = req.params.id;

        // Delete hidden record if exists
        await prisma.hiddenPlaylist.deleteMany({
            where: { userId, playlistId },
        });

        res.json({ message: "Playlist unhidden", isHidden: false });
    } catch (error) {
        logger.error("Unhide playlist error:", error);
        res.status(500).json({ error: "Failed to unhide playlist" });
    }
});

// DELETE /playlists/:id
router.delete("/:id", requirePlaylistOwner, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        // Check ownership
        await prisma.playlist.delete({
            where: { id: req.params.id },
        });

        res.json({ message: "Playlist deleted" });
    } catch (error) {
        logger.error("Delete playlist error:", error);
        res.status(500).json({ error: "Failed to delete playlist" });
    }
});

// POST /playlists/:id/items
// Takes { trackId } or { trackIds: [...] }; adding an album should send one bulk request.
router.post("/:id/items", requirePlaylistOwner, async (req, res) => {
    if (rejectSmartEdit(req.playlist?.isSmart, res)) return;
    try {
        const parsed = addTracksSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                error: "Invalid request",
                details: parsed.error.issues,
            });
        }

        const trackIds = parsed.data.trackIds ?? [parsed.data.trackId!];
        const result = await playlistService.addTracks(req.params.id, trackIds);

        if (result.added === 0 && result.duplicates === 0) {
            return res.status(404).json({
                error: "No matching tracks in request",
                rejected: result.rejected,
            });
        }

        res.json({
            added: result.added,
            duplicated: result.duplicates > 0,
            duplicates: result.duplicates,
            rejected: result.rejected,
        });
    } catch (error: any) {
        if (error instanceof z.ZodError) {
            return res
                .status(400)
                .json({ error: "Invalid request", details: error.issues });
        }
        if (String(error?.message || "").includes("more than")) {
            return res.status(400).json({ error: error.message });
        }
        logger.error("Add tracks to playlist error:", error);
        res.status(500).json({ error: "Failed to add tracks to playlist" });
    }
});

// DELETE /playlists/:id/items  { trackIds: [...] }  — bulk removal
router.delete("/:id/items", requirePlaylistOwner, async (req, res) => {
    if (rejectSmartEdit(req.playlist?.isSmart, res)) return;
    try {
        const parsed = removeTracksSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                error: "Invalid request",
                details: parsed.error.issues,
            });
        }

        const removed = await playlistService.removeTracks(
            req.params.id,
            parsed.data.trackIds
        );
        if (removed === 0) {
            return res
                .status(404)
                .json({ error: "No matching tracks in playlist" });
        }
        res.json({ removed });
    } catch (error) {
        logger.error("Bulk remove from playlist error:", error);
        res.status(500).json({ error: "Failed to remove tracks from playlist" });
    }
});

// POST /playlists/:id/items/batch
// Appends many tracks in one call, in the submitted order.
const addTracksBatchSchema = z.object({
    trackIds: z.array(z.string()).min(1).max(500),
});
router.post("/:id/items/batch", async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: "Unauthorized" });
        const userId = req.user.id;

        const parsed = addTracksBatchSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                error: "Invalid request",
                details: parsed.error.issues,
            });
        }
        const { trackIds } = parsed.data;

        // Ownership check -- the service deliberately does not do this.
        const playlist = await prisma.playlist.findUnique({
            where: { id: req.params.id },
            select: { id: true, userId: true, smartRules: true },
        });
        if (!playlist) {
            return res.status(404).json({ error: "Playlist not found" });
        }
        if (playlist.userId !== userId) {
            return res.status(403).json({ error: "Access denied" });
        }
        if (rejectSmartEdit(playlist.smartRules !== null && playlist.smartRules !== undefined, res)) return;

        // addTracks assigns ranks under its advisory lock (rank is unique per
        // playlist, so an insert without one would drop the batch) and accepts only
        // LIBRARY tracks; others come back as skippedInvalid.
        const result = await playlistService.addTracks(req.params.id, trackIds);

        const items = await prisma.playlistItem.findMany({
            where: {
                playlistId: req.params.id,
                trackId: { in: [...new Set(trackIds)] },
            },
            include: {
                track: { include: { album: { include: { artist: true } } } },
            },
            orderBy: { rank: "asc" },
        });

        return res.json({
            added: result.added,
            skippedExisting: result.duplicates,
            skippedInvalid: result.rejected.length,
            items,
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res
                .status(400)
                .json({ error: "Invalid request", details: error.issues });
        }
        logger.error("Batch add tracks to playlist error:", error);
        res.status(500).json({ error: "Failed to add tracks to playlist" });
    }
});

// DELETE /playlists/:id/items/:trackId
// 404 when the item is already gone.
router.delete("/:id/items/:trackId", requirePlaylistOwner, async (req, res) => {
    if (rejectSmartEdit(req.playlist?.isSmart, res)) return;
    try {
        const removed = await playlistService.removeTracks(req.params.id, [
            req.params.trackId,
        ]);
        if (removed === 0) {
            return res.status(404).json({ error: "Track not in playlist" });
        }
        res.json({ success: true, removed });
    } catch (error) {
        logger.error("Remove track from playlist error:", error);
        res.status(500).json({ error: "Failed to remove track from playlist" });
    }
});

// PATCH /playlists/:id/items/:itemId/move  { afterItemId: string | null }
// Moves one item to sit directly after the anchor, or first when null.
router.patch("/:id/items/:itemId/move", requirePlaylistOwner, async (req, res) => {
    if (rejectSmartEdit(req.playlist?.isSmart, res)) return;
    try {
        const parsed = moveItemSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                error: "Invalid request",
                details: parsed.error.issues,
            });
        }

        const { rank } = await playlistService.moveItem(
            req.params.id,
            req.params.itemId,
            parsed.data.afterItemId ?? null
        );

        eventBus.emit({
            type: "playlist:updated",
            userId: req.user?.id ?? "*",
            payload: { playlistId: req.params.id },
        });

        res.json({ success: true, rank });
    } catch (error: any) {
        if (error?.code === "ITEM_NOT_FOUND") {
            return res.status(404).json({ error: "Item not in playlist" });
        }
        if (error?.code === "ANCHOR_NOT_FOUND") {
            return res.status(400).json({ error: "Anchor item not in playlist" });
        }
        logger.error("Move playlist item error:", error);
        res.status(500).json({ error: "Failed to move item" });
    }
});

/**
 * DELETE /playlists/:id/pending/:trackId
 * Remove a pending track (user decides they don't want to wait for it)
 */
router.delete("/:id/pending/:trackId", async (req, res) => {
    try {
        const userId = req.user!.id;
        const { id: playlistId, trackId: pendingTrackId } = req.params;

        const pendingResult = await getOwnedPendingTrack(
            userId,
            playlistId,
            pendingTrackId
        );
        // Return an identical 404 for both "missing" and "wrong playlist" to avoid
        // leaking existence of other users' pending track IDs via distinguishable messages.
        if (
            pendingResult.error === "pending_not_found" ||
            pendingResult.error === "playlist_mismatch"
        ) {
            return res.status(404).json({ error: "Pending track not found" });
        }
        if (pendingResult.error === "forbidden") {
            return res.status(403).json({ error: "Access denied" });
        }
        const { pendingTrack } = pendingResult;

        await prisma.playlistPendingTrack.delete({
            where: { id: pendingTrack.id },
        });

        res.json({ message: "Pending track removed" });
    } catch (error: any) {
        if (error.code === "P2025") {
            return res.status(404).json({ error: "Pending track not found" });
        }
        logger.error("Delete pending track error:", error);
        res.status(500).json({ error: "Failed to delete pending track" });
    }
});

/**
 * GET /playlists/:id/pending/:trackId/preview/stream
 * Stream pending track preview via backend proxy for strict ORB browsers
 */
router.get("/:id/pending/:trackId/preview/stream", async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        const userId = req.user.id;
        const { id: playlistId, trackId: pendingTrackId } = req.params;

        const pendingResult = await getOwnedPendingTrack(
            userId,
            playlistId,
            pendingTrackId
        );
        // Return an identical 404 for both "missing" and "wrong playlist" to avoid
        // leaking existence of other users' pending track IDs via distinguishable messages.
        if (
            pendingResult.error === "pending_not_found" ||
            pendingResult.error === "playlist_mismatch"
        ) {
            return res.status(404).json({ error: "Pending track not found" });
        }
        if (pendingResult.error === "forbidden") {
            return res.status(403).json({ error: "Access denied" });
        }
        const { pendingTrack } = pendingResult;

        const { deezerService } = await import("../services/deezer");
        const previewUrl = await deezerService.getFreshTrackPreview(
            pendingTrack.spotifyArtist,
            pendingTrack.spotifyTitle
        );

        if (!previewUrl) {
            return res
                .status(404)
                .json({ error: "No preview available on Deezer" });
        }

        await proxyPreviewStream(res, previewUrl, {
            notFoundMessage: "No preview available on Deezer",
            logLabel: "Pending preview stream",
        });
    } catch (error) {
        safeError(res, "Pending track preview stream", error);
    }
});

/**
 * POST /playlists/:id/pending/retry-all
 * Retry downloading ALL failed/pending tracks from Soulseek
 * Returns immediately and processes downloads sequentially in background
 */
router.post("/:id/pending/retry-all", requireMusicPermission("canDownloadTracks"), async (req, res) => {
    try {
        const userId = req.user!.id;
        const { id: playlistId } = req.params;

        sessionLog(
            "PENDING-RETRY-ALL",
            `Request: userId=${userId} playlistId=${playlistId}`
        );

        const playlist = await prisma.playlist.findUnique({
            where: { id: playlistId },
        });

        if (!playlist) {
            return res.status(404).json({ error: "Playlist not found" });
        }

        if (playlist.userId !== userId) {
            return res.status(403).json({ error: "Access denied" });
        }

        const pendingTracks = await prisma.playlistPendingTrack.findMany({
            where: { playlistId },
        });

        if (pendingTracks.length === 0) {
            return res.json({ success: true, queued: 0, message: "No pending tracks to retry" });
        }

        const { soulseekService } = await import("../services/soulseek");
        const { getSystemSettings } = await import("../utils/systemSettings");

        const settings = await getSystemSettings();
        if (!settings || !settings.musicPath) {
            return res.status(400).json({ error: "Music path not configured" });
        }
        if (!soulseekConfigured(settings)) {
            return res.status(400).json({ error: "Soulseek is not configured" });
        }
        const musicPath = settings.musicPath;

        // Create download jobs for all pending tracks
        const downloadJobs = [];
        for (const pt of pendingTracks) {
            const retryTargetId = pt.albumMbid || pt.artistMbid || `pendingTrack:${pt.id}`;
            const job = await prisma.downloadJob.create({
                data: {
                    userId,
                    subject: `${pt.spotifyArtist} - ${pt.spotifyTitle}`,
                    type: "track",
                    targetMbid: retryTargetId,
                    artistMbid: pt.artistMbid,
                    status: "processing",
                    attempts: 1,
                    startedAt: new Date(),
                    metadata: {
                        downloadType: "pending-track-retry",
                        source: "soulseek",
                        playlistId,
                        pendingTrackId: pt.id,
                        spotifyArtist: pt.spotifyArtist,
                        spotifyTitle: pt.spotifyTitle,
                        spotifyAlbum: pt.spotifyAlbum,
                        albumMbid: pt.albumMbid,
                        batchRetry: true,
                    },
                },
            });
            downloadJobs.push({ job, pendingTrack: pt });
        }

        sessionLog(
            "PENDING-RETRY-ALL",
            `Created ${downloadJobs.length} download jobs, starting background processing`
        );

        // Return immediately
        res.json({
            success: true,
            queued: downloadJobs.length,
            message: `Retrying ${downloadJobs.length} tracks`,
        });

        // Process sequentially in background to avoid flooding Soulseek
        (async () => {
            for (const { job, pendingTrack } of downloadJobs) {
                try {
                    const albumName =
                        pendingTrack.spotifyAlbum !== "Unknown Album"
                            ? pendingTrack.spotifyAlbum
                            : pendingTrack.spotifyArtist;

                    const searchResult = await soulseekService.searchTrack(
                        pendingTrack.spotifyArtist,
                        pendingTrack.spotifyTitle,
                        pendingTrack.spotifyAlbum !== "Unknown Album" ? pendingTrack.spotifyAlbum : undefined
                    );

                    if (!searchResult.found || searchResult.allMatches.length === 0) {
                        await prisma.downloadJob.update({
                            where: { id: job.id },
                            data: {
                                status: "failed",
                                error: "No matching files found",
                                completedAt: new Date(),
                            },
                        });
                        continue;
                    }

                    const result = await soulseekService.downloadBestMatch(
                        pendingTrack.spotifyArtist,
                        pendingTrack.spotifyTitle,
                        albumName,
                        searchResult.allMatches,
                        musicPath
                    );

                    if (result.success) {
                        await prisma.downloadJob.update({
                            where: { id: job.id },
                            data: {
                                status: "completed",
                                completedAt: new Date(),
                                metadata: {
                                    ...(job.metadata as any),
                                    filePath: result.filePath,
                                },
                            },
                        });

                        try {
                            const { requestScan } = await import("../workers/scanRequest");
                            await requestScan({
                                userId,
                                source: "retry-pending-track-batch",
                                albumMbid: pendingTrack.albumMbid || undefined,
                                artistMbid: pendingTrack.artistMbid || undefined,
                                priority: 1,
                                removeOnComplete: true,
                            });
                        } catch (scanError) {
                            logger.error(`[Retry-All] Failed to queue scan:`, scanError);
                        }
                    } else {
                        await prisma.downloadJob.update({
                            where: { id: job.id },
                            data: {
                                status: "failed",
                                error: result.error || "Download failed",
                                completedAt: new Date(),
                            },
                        });
                    }
                } catch (error: any) {
                    logger.error(`[Retry-All] Error processing ${pendingTrack.spotifyTitle}:`, error);
                    await prisma.downloadJob.update({
                        where: { id: job.id },
                        data: {
                            status: "failed",
                            error: error?.message || "Download exception",
                            completedAt: new Date(),
                        },
                    }).catch(() => {});
                }
            }
            sessionLog("PENDING-RETRY-ALL", `Background processing complete for ${downloadJobs.length} tracks`);
        })();
    } catch (error: any) {
        logger.error("Retry all pending tracks error:", error);
        res.status(500).json({ error: "Failed to retry pending tracks" });
    }
});

/**
 * POST /playlists/:id/pending/:trackId/retry
 * Retry downloading a failed/pending track from Soulseek
 * Returns immediately and downloads in background
 */
router.post("/:id/pending/:trackId/retry", requireMusicPermission("canDownloadTracks"), async (req, res) => {
    try {
        const userId = req.user!.id;
        const { id: playlistId, trackId: pendingTrackId } = req.params;

        sessionLog(
            "PENDING-RETRY",
            `Request: userId=${userId} playlistId=${playlistId} pendingTrackId=${pendingTrackId}`
        );

        // Verify the pending track exists and belongs to this playlist/user
        // (returns an identical 404 for "missing" and "wrong playlist" to avoid
        // leaking existence of other users' pending track IDs)
        const pendingResult = await getOwnedPendingTrack(
            userId,
            playlistId,
            pendingTrackId
        );

        if (
            pendingResult.error === "pending_not_found" ||
            pendingResult.error === "playlist_mismatch"
        ) {
            sessionLog(
                "PENDING-RETRY",
                `Pending track not found: ${pendingTrackId}`,
                "WARN"
            );
            return res.status(404).json({ error: "Pending track not found" });
        }

        if (pendingResult.error === "forbidden") {
            sessionLog(
                "PENDING-RETRY",
                `Access denied: playlistId=${playlistId} userId=${userId}`,
                "WARN"
            );
            return res.status(403).json({ error: "Access denied" });
        }

        const { pendingTrack } = pendingResult;

        sessionLog(
            "PENDING-RETRY",
            `Pending track: artist="${pendingTrack.spotifyArtist}" title="${pendingTrack.spotifyTitle}" album="${pendingTrack.spotifyAlbum}"`
        );

        // Create a DownloadJob so this retry appears in Activity (active/history)
        const retryTargetId =
            pendingTrack.albumMbid ||
            pendingTrack.artistMbid ||
            `pendingTrack:${pendingTrack.id}`;

        const downloadJob = await prisma.downloadJob.create({
            data: {
                userId,
                subject: `${pendingTrack.spotifyArtist} - ${pendingTrack.spotifyTitle}`,
                type: "track",
                targetMbid: retryTargetId,
                artistMbid: pendingTrack.artistMbid,
                status: "processing",
                attempts: 1,
                startedAt: new Date(),
                metadata: {
                    downloadType: "pending-track-retry",
                    source: "soulseek",
                    playlistId,
                    pendingTrackId,
                    spotifyArtist: pendingTrack.spotifyArtist,
                    spotifyTitle: pendingTrack.spotifyTitle,
                    spotifyAlbum: pendingTrack.spotifyAlbum,
                    albumMbid: pendingTrack.albumMbid,
                },
            },
        });

        sessionLog(
            "PENDING-RETRY",
            `Created download job: downloadJobId=${downloadJob.id} target=${retryTargetId}`
        );

        // Import soulseek service and try to download
        const { soulseekService } = await import("../services/soulseek");
        const { getSystemSettings } = await import("../utils/systemSettings");

        const settings = await getSystemSettings();
        if (!settings || !settings.musicPath) {
            sessionLog("PENDING-RETRY", `Music path not configured`, "WARN");
            await prisma.downloadJob.update({
                where: { id: downloadJob.id },
                data: {
                    status: "failed",
                    error: "Music path not configured",
                    completedAt: new Date(),
                },
            });
            return res.status(400).json({ error: "Music path not configured" });
        }

        if (!soulseekConfigured(settings)) {
            sessionLog(
                "PENDING-RETRY",
                `Soulseek is not configured`,
                "WARN"
            );
            await prisma.downloadJob.update({
                where: { id: downloadJob.id },
                data: {
                    status: "failed",
                    error: "Soulseek credentials not configured",
                    completedAt: new Date(),
                },
            });
            return res
                .status(400)
                .json({ error: "Soulseek credentials not configured" });
        }

        // Use a better album name if possible - extract from stored title or use artist name
        const albumName =
            pendingTrack.spotifyAlbum !== "Unknown Album"
                ? pendingTrack.spotifyAlbum
                : pendingTrack.spotifyArtist; // Use artist as fallback folder name

        logger.debug(
            `[Retry] Starting download for: ${pendingTrack.spotifyArtist} - ${pendingTrack.spotifyTitle}`
        );
        sessionLog(
            "PENDING-RETRY",
            `Search: ${pendingTrack.spotifyArtist} - ${pendingTrack.spotifyTitle}`
        );

        // First do a quick search to see if track is available (15s timeout)
        // This way we can tell the user immediately if it's not found
        const searchResult = await soulseekService.searchTrack(
            pendingTrack.spotifyArtist,
            pendingTrack.spotifyTitle,
            pendingTrack.spotifyAlbum !== "Unknown Album" ? pendingTrack.spotifyAlbum : undefined
        );

        if (!searchResult.found || searchResult.allMatches.length === 0) {
            logger.debug(`[Retry] No results found on Soulseek`);
            sessionLog("PENDING-RETRY", `No results found on Soulseek`, "INFO");

            await prisma.downloadJob.update({
                where: { id: downloadJob.id },
                data: {
                    status: "failed",
                    error: "No matching files found",
                    completedAt: new Date(),
                },
            });

            return res.status(200).json({
                success: false,
                message: "Track not found on Soulseek",
                error: "No matching files found",
            });
        }

        logger.debug(
            `[Retry] ✓ Found ${searchResult.allMatches.length} results, starting download in background`
        );
        sessionLog(
            "PENDING-RETRY",
            `Found ${searchResult.allMatches.length} candidate(s); starting background download`
        );

        // Return immediately - download happens in background
        res.json({
            success: true,
            message: "Download started",
            note: `Found ${searchResult.allMatches.length} sources. Downloading... Track will appear after scan.`,
            downloadJobId: downloadJob.id,
        });

        // Start download in background (don't await)
        soulseekService
            .downloadBestMatch(
                pendingTrack.spotifyArtist,
                pendingTrack.spotifyTitle,
                albumName,
                searchResult.allMatches,
                settings.musicPath
            )
            .then(async (result) => {
                if (result.success) {
                    logger.debug(
                        `[Retry] ✓ Download complete: ${result.filePath}`
                    );
                    sessionLog(
                        "PENDING-RETRY",
                        `Download complete: filePath=${result.filePath}`
                    );

                    await prisma.downloadJob.update({
                        where: { id: downloadJob.id },
                        data: {
                            status: "completed",
                            completedAt: new Date(),
                            metadata: {
                                ...(downloadJob.metadata as any),
                                filePath: result.filePath,
                            },
                        },
                    });

                    // Trigger a library scan to add the track and reconcile pending
                    try {
                        const { requestScan } = await import("../workers/scanRequest");
                        const scanResult = await requestScan({
                            userId,
                            source: "retry-pending-track",
                            albumMbid: pendingTrack.albumMbid || undefined,
                            artistMbid:
                                pendingTrack.artistMbid || undefined,
                            priority: 1, // High priority
                            removeOnComplete: true,
                        });
                        logger.debug(
                            `[Retry] Queued library scan to reconcile pending tracks`
                        );
                        sessionLog(
                            "PENDING-RETRY",
                            scanResult.queued
                                ? `Queued library scan (bullJobId=${scanResult.jobId})`
                                : `Library scan not re-queued: ${scanResult.reason}`
                        );
                    } catch (scanError) {
                        logger.error(
                            `[Retry] Failed to queue scan:`,
                            scanError
                        );
                        sessionLog(
                            "PENDING-RETRY",
                            `Failed to queue scan: ${
                                (scanError as any)?.message || scanError
                            }`,
                            "ERROR"
                        );
                    }
                } else {
                    logger.debug(`[Retry] Download failed: ${result.error}`);
                    sessionLog(
                        "PENDING-RETRY",
                        `Download failed: ${result.error || "unknown error"}`,
                        "WARN"
                    );

                    await prisma.downloadJob.update({
                        where: { id: downloadJob.id },
                        data: {
                            status: "failed",
                            error: result.error || "Download failed",
                            completedAt: new Date(),
                        },
                    });
                }
            })
            .catch((error) => {
                logger.error(`[Retry] Download error:`, error);
                sessionLog(
                    "PENDING-RETRY",
                    `Download exception: ${error?.message || error}`,
                    "ERROR"
                );

                prisma.downloadJob
                    .update({
                        where: { id: downloadJob.id },
                        data: {
                            status: "failed",
                            error: error?.message || "Download exception",
                            completedAt: new Date(),
                        },
                    })
                    .catch(() => undefined);
            });
    } catch (error) {
        logger.error("Retry pending track error:", error);
        sessionLog(
            "PENDING-RETRY",
            `Handler error: ${error instanceof Error ? error.message : String(error)}`,
            "ERROR"
        );
        safeError(res, "Retry pending track download", error);
    }
});

// reconcilePendingTracks() walks every user's pending tracks; it cannot be
// scoped to one playlist from here. Concurrent requests share a single run so
// repeated clicks (or a script) cannot stack full-library reconciliations.
let reconcileInFlight: Promise<unknown> | null = null;

function reconcileOnce(): Promise<unknown> {
    if (!reconcileInFlight) {
        reconcileInFlight = (async () => {
            const { spotifyImportService } = await import(
                "../services/spotifyImport"
            );
            return spotifyImportService.reconcilePendingTracks();
        })().finally(() => {
            reconcileInFlight = null;
        });
    }
    return reconcileInFlight;
}

/**
 * POST /playlists/:id/pending/reconcile
 * Manually trigger reconciliation for a specific playlist
 */
router.post("/:id/pending/reconcile", async (req, res) => {
    try {
        const userId = req.user!.id;
        const playlistId = req.params.id;

        // Check ownership
        const playlist = await prisma.playlist.findUnique({
            where: { id: playlistId },
        });

        if (!playlist) {
            return res.status(404).json({ error: "Playlist not found" });
        }

        if (playlist.userId !== userId) {
            return res.status(403).json({ error: "Access denied" });
        }

        // Matched pending rows are deleted by the reconciliation, so this
        // playlist's own drop is what it gained. The run's global totals
        // describe other users' playlists and are not reported.
        const pendingBefore = await prisma.playlistPendingTrack.count({
            where: { playlistId },
        });
        await reconcileOnce();
        const pendingAfter = await prisma.playlistPendingTrack.count({
            where: { playlistId },
        });
        const tracksAdded = Math.max(0, pendingBefore - pendingAfter);

        res.json({
            message: "Reconciliation complete",
            tracksAdded,
            playlistsUpdated: tracksAdded > 0 ? 1 : 0,
        });
    } catch (error) {
        logger.error("Reconcile pending tracks error:", error);
        res.status(500).json({ error: "Failed to reconcile pending tracks" });
    }
});

export default router;
