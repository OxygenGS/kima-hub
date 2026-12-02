/**
 * Smart (rule-based) playlists.
 *
 * A playlist with non-null `smartRules` is smart. Its rules are evaluated into an
 * ordered list of track ids, which are MATERIALIZED into the ordinary
 * PlaylistItem rows on refresh, so every existing reader (detail page, share
 * links, OpenSubsonic, duplicate, covers) works unchanged.
 *
 * Evaluation is one parameterized SQL statement composed with `Prisma.sql`
 * (never string concatenation of user values). It is always restricted to
 * playable owned-library tracks (album.location = LIBRARY, not missing, not
 * corrupt), and play-history/like rules read only the playlist OWNER's rows.
 */

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../utils/db";
import { logger } from "../utils/logger";
import { eventBus } from "./eventBus";
import { effectiveAlbumCover } from "../utils/effectiveArtwork";
import { lockPlaylist, replaceItems } from "./playlistService";
import { spellingsOf } from "./stats/playable";
import { overrideOr } from "../utils/metadataOverrides";

// ── Rule schema (version 1) ─────────────────────────────────────────────────

export const SMART_SORTS = [
    "random",
    "most-played",
    "least-played",
    "recently-added",
    "bpm-asc",
    "bpm-desc",
    "title",
    "energy-desc",
] as const;

export const SMART_MOODS = [
    "happy",
    "sad",
    "relaxed",
    "aggressive",
    "party",
    "acoustic",
    "electronic",
] as const;

export const SMART_KEYS = [
    "C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb",
    "G", "G#", "Ab", "A", "A#", "Bb", "B",
] as const;

export const SMART_DEFAULT_LIMIT = 100;
export const SMART_MAX_LIMIT = 500;
export const SMART_MAX_CONDITIONS = 20;

const unit = z.number().finite().min(0).max(1);

/** A {min?, max?} range with at least one bound, and min <= max. */
function range<T extends z.ZodNumber>(bound: T) {
    return {
        min: bound.optional(),
        max: bound.optional(),
    };
}
function checkRange(value: { min?: number; max?: number }) {
    if (value.min === undefined && value.max === undefined) return false;
    if (value.min !== undefined && value.max !== undefined && value.min > value.max) return false;
    return true;
}
const RANGE_MESSAGE = "Provide min and/or max, with min <= max";

const genreCondition = z.strictObject({
    kind: z.literal("genre"),
    op: z.enum(["contains", "not-contains"]),
    value: z.string().trim().min(1).max(60),
});
const bpmCondition = z
    .strictObject({ kind: z.literal("bpm"), ...range(z.number().finite().min(0).max(400)) })
    .refine(checkRange, RANGE_MESSAGE);
const energyCondition = z
    .strictObject({ kind: z.literal("energy"), ...range(unit) })
    .refine(checkRange, RANGE_MESSAGE);
const danceabilityCondition = z
    .strictObject({ kind: z.literal("danceability"), ...range(unit) })
    .refine(checkRange, RANGE_MESSAGE);
const valenceCondition = z
    .strictObject({ kind: z.literal("valence"), ...range(unit) })
    .refine(checkRange, RANGE_MESSAGE);
const moodCondition = z.strictObject({
    kind: z.literal("mood"),
    mood: z.enum(SMART_MOODS),
    min: unit,
});
const keyCondition = z.strictObject({
    kind: z.literal("key"),
    key: z.enum(SMART_KEYS),
    scale: z.enum(["major", "minor"]).optional(),
});
const yearCondition = z
    .strictObject({ kind: z.literal("year"), ...range(z.number().int().min(1000).max(3000)) })
    .refine(checkRange, RANGE_MESSAGE);
const durationCondition = z
    .strictObject({
        kind: z.literal("duration"),
        minSeconds: z.number().int().min(0).max(86_400).optional(),
        maxSeconds: z.number().int().min(0).max(86_400).optional(),
    })
    .refine((v) => checkRange({ min: v.minSeconds, max: v.maxSeconds }), RANGE_MESSAGE);
const likedCondition = z.strictObject({ kind: z.literal("liked"), value: z.boolean() });
const playCountCondition = z
    .strictObject({ kind: z.literal("playCount"), ...range(z.number().int().min(0).max(1_000_000)) })
    .refine(checkRange, RANGE_MESSAGE);
const lastPlayedCondition = z
    .strictObject({
        kind: z.literal("lastPlayed"),
        op: z.enum(["within-days", "not-within-days", "never"]),
        days: z.number().int().min(1).max(3650).optional(),
    })
    .refine((v) => v.op === "never" || v.days !== undefined, "days is required for this operator");
const addedWithinDaysCondition = z.strictObject({
    kind: z.literal("addedWithinDays"),
    days: z.number().int().min(1).max(3650),
});

export const smartConditionSchema = z.discriminatedUnion("kind", [
    genreCondition,
    bpmCondition,
    energyCondition,
    danceabilityCondition,
    valenceCondition,
    moodCondition,
    keyCondition,
    yearCondition,
    durationCondition,
    likedCondition,
    playCountCondition,
    lastPlayedCondition,
    addedWithinDaysCondition,
]);

export const smartRulesSchema = z.strictObject({
    version: z.literal(1),
    match: z.enum(["all", "any"]),
    conditions: z.array(smartConditionSchema).min(1).max(SMART_MAX_CONDITIONS),
    limit: z.number().int().min(1).max(SMART_MAX_LIMIT).default(SMART_DEFAULT_LIMIT),
    sort: z.enum(SMART_SORTS).default("random"),
});

export type SmartCondition = z.infer<typeof smartConditionSchema>;
export type SmartRules = z.infer<typeof smartRulesSchema>;

/** Parse stored or submitted rules; null when they do not validate. */
export function parseSmartRules(value: unknown): SmartRules | null {
    const parsed = smartRulesSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
}

// ── SQL composition ─────────────────────────────────────────────────────────

const MOOD_COLUMN: Record<(typeof SMART_MOODS)[number], Prisma.Sql> = {
    happy: Prisma.sql`t."moodHappy"`,
    sad: Prisma.sql`t."moodSad"`,
    relaxed: Prisma.sql`t."moodRelaxed"`,
    aggressive: Prisma.sql`t."moodAggressive"`,
    party: Prisma.sql`t."moodParty"`,
    acoustic: Prisma.sql`t."moodAcoustic"`,
    electronic: Prisma.sql`t."moodElectronic"`,
};

const ORDER_BY: Record<(typeof SMART_SORTS)[number], Prisma.Sql> = {
    random: Prisma.sql`random()`,
    "most-played": Prisma.sql`coalesce(pc.n, 0) DESC, pc.last DESC NULLS LAST`,
    "least-played": Prisma.sql`coalesce(pc.n, 0) ASC, pc.last ASC NULLS FIRST`,
    "recently-added": Prisma.sql`al."lastSynced" DESC, al.id, t."discNumber" ASC NULLS FIRST, t."trackNo" ASC`,
    "bpm-asc": Prisma.sql`t.bpm ASC NULLS LAST`,
    "bpm-desc": Prisma.sql`t.bpm DESC NULLS LAST`,
    title: Prisma.sql`lower(coalesce(t."displayTitle", t.title)) ASC`,
    "energy-desc": Prisma.sql`t.energy DESC NULLS LAST`,
};

/** The album's effective year: user override, then original release, then edition year
 * (the same precedence as utils/dateFilters getEffectiveYear). */
const EFFECTIVE_YEAR = Prisma.sql`coalesce(al."displayYear", al."originalYear", al.year)`;

/** `%value%` for ILIKE with the value's own wildcard characters escaped. */
function containsPattern(value: string): string {
    return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** A jsonb column read as a set of text elements, tolerating non-array JSON. */
function jsonGenresMatch(column: Prisma.Sql, pattern: string): Prisma.Sql {
    return Prisma.sql`EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(${column}) = 'array' THEN ${column} ELSE '[]'::jsonb END
        ) AS g(name) WHERE g.name ILIKE ${pattern}
    )`;
}

/** The user's genre list when it has entries (it replaces the enriched list), else the enriched one. */
function effectiveGenres(user: Prisma.Sql, enriched: Prisma.Sql): Prisma.Sql {
    return Prisma.sql`(CASE WHEN jsonb_typeof(${user}) = 'array' AND jsonb_array_length(${user}) > 0 THEN ${user} ELSE ${enriched} END)`;
}

/** Tag tables first, then album and artist genre lists (an edited list replaces the enriched one). */
function genreMatch(value: string): Prisma.Sql {
    const pattern = containsPattern(value);
    return Prisma.sql`(
        EXISTS (
            SELECT 1 FROM "TrackGenre" tg JOIN "Genre" gn ON gn.id = tg."genreId"
            WHERE tg."trackId" = t.id AND gn.name ILIKE ${pattern}
        )
        OR ${jsonGenresMatch(effectiveGenres(Prisma.sql`al."userGenres"`, Prisma.sql`al.genres`), pattern)}
        OR ${jsonGenresMatch(effectiveGenres(Prisma.sql`ar."userGenres"`, Prisma.sql`ar.genres`), pattern)}
    )`;
}

function rangeSql(column: Prisma.Sql, min?: number, max?: number): Prisma.Sql {
    const parts: Prisma.Sql[] = [];
    if (min !== undefined) parts.push(Prisma.sql`${column} >= ${min}`);
    if (max !== undefined) parts.push(Prisma.sql`${column} <= ${max}`);
    // The schema guarantees at least one bound; an empty range never matches.
    return parts.length ? Prisma.sql`(${Prisma.join(parts, " AND ")})` : Prisma.sql`FALSE`;
}

function daysAgo(days: number, now: Date): Date {
    return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** SQL for one condition. Uses aliases t (Track), al (Album), ar (Artist), pc (owner's plays). */
export function conditionSql(condition: SmartCondition, ownerId: string, now: Date): Prisma.Sql {
    switch (condition.kind) {
        case "genre":
            return condition.op === "contains"
                ? genreMatch(condition.value)
                : Prisma.sql`NOT ${genreMatch(condition.value)}`;
        case "bpm":
            return rangeSql(Prisma.sql`t.bpm`, condition.min, condition.max);
        case "energy":
            return rangeSql(Prisma.sql`t.energy`, condition.min, condition.max);
        case "danceability":
            return rangeSql(Prisma.sql`t.danceability`, condition.min, condition.max);
        case "valence":
            return rangeSql(Prisma.sql`t.valence`, condition.min, condition.max);
        case "mood":
            return Prisma.sql`${MOOD_COLUMN[condition.mood]} >= ${condition.min}`;
        case "key": {
            const spellings = spellingsOf(condition.key).map((s) => s.toLowerCase());
            const keyPart = Prisma.sql`lower(t.key) IN (${Prisma.join(spellings)})`;
            return condition.scale
                ? Prisma.sql`(${keyPart} AND lower(t."keyScale") = ${condition.scale})`
                : keyPart;
        }
        case "year":
            return rangeSql(EFFECTIVE_YEAR, condition.min, condition.max);
        case "duration":
            return rangeSql(Prisma.sql`t.duration`, condition.minSeconds, condition.maxSeconds);
        case "liked": {
            const liked = Prisma.sql`EXISTS (
                SELECT 1 FROM "LikedTrack" lt WHERE lt."userId" = ${ownerId} AND lt."trackId" = t.id
            )`;
            return condition.value ? liked : Prisma.sql`NOT ${liked}`;
        }
        case "playCount":
            return rangeSql(Prisma.sql`coalesce(pc.n, 0)`, condition.min, condition.max);
        case "lastPlayed":
            if (condition.op === "never") return Prisma.sql`pc.n IS NULL`;
            if (condition.op === "within-days") {
                return Prisma.sql`pc.last >= ${daysAgo(condition.days!, now)}`;
            }
            return Prisma.sql`(pc.last IS NULL OR pc.last < ${daysAgo(condition.days!, now)})`;
        case "addedWithinDays":
            return Prisma.sql`al."lastSynced" >= ${daysAgo(condition.days, now)}`;
    }
}

function needsPlays(rules: SmartRules): boolean {
    return (
        rules.sort === "most-played" ||
        rules.sort === "least-played" ||
        rules.conditions.some((c) => c.kind === "playCount" || c.kind === "lastPlayed")
    );
}

/**
 * FROM + WHERE shared by the evaluation and the preview count. `pc` is the
 * owner's per-track play aggregate (every Play row they own counts, as in the
 * listening stats' shelf figures), joined only when a rule or the sort needs it.
 */
function matchingTracksSql(ownerId: string, rules: SmartRules, now: Date): Prisma.Sql {
    const joiner = rules.match === "all" ? " AND " : " OR ";
    const conditions = Prisma.join(
        rules.conditions.map((c) => conditionSql(c, ownerId, now)),
        joiner
    );
    const plays = needsPlays(rules)
        ? Prisma.sql`LEFT JOIN (
              SELECT p."trackId", count(*)::int AS n, max(p."playedAt") AS last
              FROM "Play" p WHERE p."userId" = ${ownerId}
              GROUP BY p."trackId"
          ) pc ON pc."trackId" = t.id`
        : Prisma.sql`LEFT JOIN (SELECT NULL::text AS "trackId", NULL::int AS n, NULL::timestamp AS last) pc ON FALSE`;
    return Prisma.sql`FROM "Track" t
        JOIN "Album" al ON al.id = t."albumId"
        JOIN "Artist" ar ON ar.id = al."artistId"
        ${plays}
        WHERE al.location = 'LIBRARY' AND t."missingSince" IS NULL AND t.corrupt = false
          AND (${conditions})`;
}

type Db = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;

/** Bound one evaluation so a pathological rule set cannot pin a connection. */
const STATEMENT_TIMEOUT_MS = 20_000;

async function boundStatements(db: Db): Promise<void> {
    // set_config(..., true) is SET LOCAL: it ends with the transaction.
    await db.$queryRaw`SELECT set_config('statement_timeout', ${String(STATEMENT_TIMEOUT_MS)}, true)`;
}

/** Ordered track ids the rules select for this owner, at most `rules.limit`. */
export async function evaluateSmartRules(
    db: Db,
    ownerId: string,
    rules: SmartRules,
    now: Date = new Date()
): Promise<string[]> {
    const rows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT t.id
        ${matchingTracksSql(ownerId, rules, now)}
        ORDER BY ${ORDER_BY[rules.sort]}, t.id
        LIMIT ${rules.limit}`);
    return rows.map((r) => r.id);
}

/** How many library tracks match the rules, ignoring the limit. */
export async function countSmartMatches(
    db: Db,
    ownerId: string,
    rules: SmartRules,
    now: Date = new Date()
): Promise<number> {
    const rows = await db.$queryRaw<Array<{ n: number }>>(Prisma.sql`
        SELECT count(*)::int AS n
        ${matchingTracksSql(ownerId, rules, now)}`);
    return rows[0]?.n ?? 0;
}

export const PREVIEW_SAMPLE_SIZE = 20;

export interface SmartPreview {
    /** Tracks the playlist would hold (matches capped at the limit). */
    count: number;
    /** Every matching library track, before the limit. */
    matched: number;
    sample: Array<{
        id: string;
        title: string;
        duration: number;
        artist: { id: string; name: string };
        album: { id: string; title: string; coverArt: string | null };
    }>;
}

/** Non-persisting evaluation for the rule builder. */
export async function previewSmartRules(ownerId: string, rules: SmartRules): Promise<SmartPreview> {
    const now = new Date();
    const { ids, matched } = await prisma.$transaction(async (tx) => {
        await boundStatements(tx);
        const ids = await evaluateSmartRules(tx, ownerId, rules, now);
        const matched = await countSmartMatches(tx, ownerId, rules, now);
        return { ids, matched };
    }, { timeout: 2 * STATEMENT_TIMEOUT_MS + 5_000, maxWait: 10_000 });
    const sampleIds = ids.slice(0, PREVIEW_SAMPLE_SIZE);
    const tracks = sampleIds.length
        ? await prisma.track.findMany({
              where: { id: { in: sampleIds } },
              select: {
                  id: true,
                  title: true,
                  displayTitle: true,
                  duration: true,
                  album: {
                      select: {
                          id: true,
                          title: true,
                          displayTitle: true,
                          coverUrl: true,
                          userCoverUrl: true,
                          artist: { select: { id: true, name: true, displayName: true } },
                      },
                  },
              },
          })
        : [];
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const sample = sampleIds.flatMap((id) => {
        const t = byId.get(id);
        if (!t) return [];
        return [{
            id: t.id,
            title: overrideOr(t.displayTitle, t.title),
            duration: t.duration,
            artist: { id: t.album.artist.id, name: overrideOr(t.album.artist.displayName, t.album.artist.name) },
            album: {
                id: t.album.id,
                title: overrideOr(t.album.displayTitle, t.album.title),
                coverArt: effectiveAlbumCover(t.album),
            },
        }];
    });
    return { count: ids.length, matched, sample };
}

// ── Refresh ─────────────────────────────────────────────────────────────────

export interface SmartRefreshResult {
    playlistId: string;
    trackCount: number;
    refreshedAt: Date;
}

/**
 * Recompute one smart playlist and replace its items atomically, under the
 * playlist's advisory lock. Returns null when the playlist is gone, is not
 * smart, or its stored rules no longer validate.
 */
export async function refreshSmartPlaylist(playlistId: string): Promise<SmartRefreshResult | null> {
    const result = await prisma.$transaction(
        async (tx) => {
            await lockPlaylist(tx, playlistId);
            // Read the rules under the lock, so an edit that raced us wins.
            const playlist = await tx.playlist.findUnique({
                where: { id: playlistId },
                select: { id: true, userId: true, smartRules: true },
            });
            if (!playlist || playlist.smartRules === null) return null;
            const rules = parseSmartRules(playlist.smartRules);
            if (!rules) {
                logger.warn(`[SmartPlaylist] ${playlistId}: stored rules do not validate; skipped`);
                return null;
            }
            await boundStatements(tx);
            const trackIds = await evaluateSmartRules(tx, playlist.userId, rules);
            // Smart playlists hold no pending downloads; drop any so ranks cannot interleave.
            await tx.playlistPendingTrack.deleteMany({ where: { playlistId } });
            await replaceItems(tx, playlistId, trackIds);
            const refreshedAt = new Date();
            await tx.playlist.update({
                where: { id: playlistId },
                data: { smartRefreshedAt: refreshedAt, updatedAt: refreshedAt },
            });
            return { playlistId, ownerId: playlist.userId, trackCount: trackIds.length, refreshedAt };
        },
        { timeout: STATEMENT_TIMEOUT_MS + 10_000, maxWait: 10_000 }
    );
    if (!result) return null;

    eventBus.emit({
        type: "playlist:updated",
        userId: result.ownerId,
        payload: { playlistId },
    });
    return { playlistId, trackCount: result.trackCount, refreshedAt: result.refreshedAt };
}

/** Refresh every smart playlist, one at a time (least recently refreshed first). */
export async function refreshAllSmartPlaylists(reason: string): Promise<number> {
    const playlists = await prisma.playlist.findMany({
        where: { smartRules: { not: Prisma.DbNull } },
        select: { id: true },
        orderBy: [{ smartRefreshedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
    });
    let refreshed = 0;
    for (const { id } of playlists) {
        try {
            if (await refreshSmartPlaylist(id)) refreshed += 1;
        } catch (error) {
            logger.error(`[SmartPlaylist] refresh of ${id} failed (${reason}):`, error);
        }
    }
    if (playlists.length > 0) {
        logger.debug(`[SmartPlaylist] refreshed ${refreshed}/${playlists.length} smart playlists (${reason})`);
    }
    return refreshed;
}

// ── Scheduling: sequential, debounced, never overlapping ────────────────────

const SCAN_DEBOUNCE_MS = 60_000;
let debounceTimer: NodeJS.Timeout | null = null;
let running: Promise<void> | null = null;
let rerunReason: string | null = null;

async function runAll(reason: string): Promise<void> {
    if (running) {
        // One follow-up run covers any number of requests made meanwhile.
        rerunReason = reason;
        return running;
    }
    running = (async () => {
        let next: string | null = reason;
        while (next) {
            rerunReason = null;
            try {
                await refreshAllSmartPlaylists(next);
            } catch (error) {
                logger.error(`[SmartPlaylist] refresh-all failed (${next}):`, error);
            }
            next = rerunReason;
        }
    })().finally(() => {
        running = null;
    });
    return running;
}

/** Refresh every smart playlist now (still never overlapping another run). */
export function refreshAllSmartPlaylistsNow(reason: string): Promise<void> {
    return runAll(reason);
}

/** Refresh every smart playlist shortly, coalescing bursts (e.g. after a library scan). */
export function scheduleSmartPlaylistRefresh(reason: string, delayMs = SCAN_DEBOUNCE_MS): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void runAll(reason);
    }, delayMs);
    debounceTimer.unref?.();
}

/** Stop any pending debounced refresh (shutdown and tests). */
export function cancelScheduledSmartPlaylistRefresh(): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
}

// ── Manual refresh rate limit ───────────────────────────────────────────────

export const MANUAL_REFRESH_INTERVAL_MS = 10_000;
const lastManualRefresh = new Map<string, number>();

/**
 * Milliseconds until a manual refresh of this playlist is allowed again, or 0
 * when it is allowed now (and records the attempt).
 */
export function takeManualRefreshSlot(playlistId: string, now = Date.now()): number {
    const last = lastManualRefresh.get(playlistId);
    if (last !== undefined && now - last < MANUAL_REFRESH_INTERVAL_MS) {
        return MANUAL_REFRESH_INTERVAL_MS - (now - last);
    }
    lastManualRefresh.set(playlistId, now);
    if (lastManualRefresh.size > 10_000) {
        for (const [id, at] of lastManualRefresh) {
            if (now - at >= MANUAL_REFRESH_INTERVAL_MS) lastManualRefresh.delete(id);
        }
    }
    return 0;
}

/** Test hook. */
export function resetManualRefreshSlots(): void {
    lastManualRefresh.clear();
}
