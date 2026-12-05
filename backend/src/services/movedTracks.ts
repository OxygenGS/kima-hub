import { prisma } from "../utils/db";
import { logger } from "../utils/logger";

/**
 * Re-attaches tracks whose file moved or was renamed.
 *
 * The scanner flags a track `missingSince` when its file is gone, and indexes the file at its new path as a
 * new track. Without this step the old row stays behind forever: playlists, likes, play history and
 * Subsonic bookmarks keep pointing at a file that no longer exists, so those songs cannot be played.
 *
 * For every missing track that has an unmistakable twin on disk, this moves the person's data (plays,
 * likes, playlist entries, bookmarks, feedback, party requests) to the twin and then deletes the old row.
 * Computed data on the old row (analysis, embeddings, stage answers) is dropped; the twin has its own.
 *
 * A twin is a present, readable track that is the same recording:
 *   1. the same MusicBrainz recording, or
 *   2. the same AcoustID fingerprint, or
 *   3. the same title, disc and track number, within 3 seconds, on the same album (or an album of the
 *      same artist with the same title).
 * The same album is preferred, then the order above. Missing tracks without a twin are left alone: their
 * file may come back (an unmounted share), and the next scan clears the flag.
 */

const MAX_ROUNDS = 20;

interface Pair {
    stale: string;
    live: string;
}

async function findPairs(): Promise<Pair[]> {
    // One twin per missing track, and one missing track per twin per round, so the user-keyed moves
    // below never collide with themselves; a later round takes the next missing copy.
    return prisma.$queryRaw<Pair[]>`
        WITH stale AS (
            SELECT t.id, t."albumId", t.title, t."trackNo", t."discNumber", t.duration,
                   t."recordingMbid", t."acoustidFingerprint", a."artistId", lower(a.title) AS album_title
            FROM "Track" t JOIN "Album" a ON a.id = t."albumId"
            WHERE t."missingSince" IS NOT NULL
        ),
        live AS (
            SELECT t.id, t."albumId", t.title, t."trackNo", t."discNumber", t.duration,
                   t."recordingMbid", t."acoustidFingerprint", a."artistId", lower(a.title) AS album_title
            FROM "Track" t JOIN "Album" a ON a.id = t."albumId"
            WHERE t."missingSince" IS NULL AND t.corrupt = false
        ),
        -- Three equality joins (each a hash join) rather than one OR condition over every pair.
        candidates AS (
            SELECT s.id AS stale, l.id AS live, (l."albumId" <> s."albumId")::int AS album_rank, 0 AS match_rank
            FROM stale s JOIN live l ON l."recordingMbid" = s."recordingMbid"
            WHERE s."recordingMbid" IS NOT NULL
            UNION ALL
            SELECT s.id, l.id, (l."albumId" <> s."albumId")::int, 1
            FROM stale s JOIN live l ON md5(l."acoustidFingerprint") = md5(s."acoustidFingerprint")
            WHERE s."acoustidFingerprint" IS NOT NULL
            UNION ALL
            SELECT s.id, l.id, (l."albumId" <> s."albumId")::int, 2
            FROM stale s JOIN live l ON lower(l.title) = lower(s.title) AND l."trackNo" = s."trackNo"
            WHERE COALESCE(s."discNumber", 1) = COALESCE(l."discNumber", 1)
              AND abs(s.duration - l.duration) <= 3
              AND (l."albumId" = s."albumId" OR (l."artistId" = s."artistId" AND l.album_title = s.album_title))
        ),
        best AS (
            SELECT DISTINCT ON (stale) stale, live, album_rank, match_rank
            FROM candidates
            ORDER BY stale, album_rank, match_rank, live
        )
        SELECT DISTINCT ON (live) stale, live
        FROM best
        ORDER BY live, album_rank, match_rank, stale
    `;
}

/** Moves one round of pairs inside a transaction; returns how many missing tracks were merged. */
async function mergeRound(pairs: Pair[]): Promise<number> {
    const stale = pairs.map((p) => p.stale);
    const live = pairs.map((p) => p.live);
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
            CREATE TEMP TABLE moved_pairs (stale text PRIMARY KEY, live text NOT NULL) ON COMMIT DROP`;
        await tx.$executeRaw`
            INSERT INTO moved_pairs (stale, live) SELECT * FROM unnest(${stale}::text[], ${live}::text[])`;

        // History has no uniqueness: every play moves.
        await tx.$executeRaw`
            UPDATE "Play" t SET "trackId" = p.live FROM moved_pairs p WHERE t."trackId" = p.stale`;
        await tx.$executeRaw`
            UPDATE "party_requests" t SET "trackId" = p.live FROM moved_pairs p WHERE t."trackId" = p.stale`;
        await tx.$executeRaw`
            UPDATE "PlaybackState" t SET "trackId" = p.live FROM moved_pairs p WHERE t."trackId" = p.stale`;
        await tx.$executeRaw`
            UPDATE "DiscoveryTrack" t SET "trackId" = p.live FROM moved_pairs p WHERE t."trackId" = p.stale`;

        // Per-person rows move unless the person already has the same row for the twin; the leftover
        // duplicate goes with the old track.
        await tx.$executeRaw`
            UPDATE "LikedTrack" t SET "trackId" = p.live FROM moved_pairs p
            WHERE t."trackId" = p.stale
              AND NOT EXISTS (SELECT 1 FROM "LikedTrack" x WHERE x."userId" = t."userId" AND x."trackId" = p.live)`;
        await tx.$executeRaw`
            UPDATE "PlaylistItem" t SET "trackId" = p.live FROM moved_pairs p
            WHERE t."trackId" = p.stale
              AND NOT EXISTS (SELECT 1 FROM "PlaylistItem" x WHERE x."playlistId" = t."playlistId" AND x."trackId" = p.live)`;
        await tx.$executeRaw`
            UPDATE "subsonic_bookmarks" t SET "trackId" = p.live FROM moved_pairs p
            WHERE t."trackId" = p.stale
              AND NOT EXISTS (SELECT 1 FROM "subsonic_bookmarks" x WHERE x."userId" = t."userId" AND x."trackId" = p.live)`;
        await tx.$executeRaw`
            UPDATE "NovaFlowFeedback" t SET "trackId" = p.live FROM moved_pairs p
            WHERE t."trackId" = p.stale
              AND NOT EXISTS (SELECT 1 FROM "NovaFlowFeedback" x WHERE x."userId" = t."userId" AND x."trackId" = p.live)`;
        await tx.$executeRaw`
            UPDATE "PlayAuditIgnore" t SET "trackId" = p.live FROM moved_pairs p
            WHERE t."trackId" = p.stale
              AND NOT EXISTS (SELECT 1 FROM "PlayAuditIgnore" x WHERE x."userId" = t."userId" AND x."trackId" = p.live)`;

        // A title or number someone corrected by hand carries over when the twin has none of its own.
        await tx.$executeRaw`
            UPDATE "Track" l
            SET "displayTitle" = COALESCE(l."displayTitle", s."displayTitle"),
                "displayTrackNo" = COALESCE(l."displayTrackNo", s."displayTrackNo"),
                "hasUserOverrides" = l."hasUserOverrides" OR s."hasUserOverrides"
            FROM moved_pairs p JOIN "Track" s ON s.id = p.stale
            WHERE l.id = p.live AND s."hasUserOverrides" = true`;

        await tx.$executeRaw`DELETE FROM "Track" t USING moved_pairs p WHERE t.id = p.stale`;
    });
    return pairs.length;
}

let running: Promise<number> | null = null;

/** Merges every missing track that has a twin on disk; returns the number merged. Never throws. */
export function mergeMovedTracks(): Promise<number> {
    if (running) return running;
    running = (async () => {
        let merged = 0;
        try {
            for (let round = 0; round < MAX_ROUNDS; round++) {
                const pairs = await findPairs();
                if (pairs.length === 0) break;
                merged += await mergeRound(pairs);
            }
            if (merged > 0) logger.info(`[MovedTracks] Re-attached ${merged} moved or renamed track(s) to their new files`);
        } catch (err) {
            logger.error("[MovedTracks] Could not merge moved tracks:", err);
        }
        return merged;
    })().finally(() => {
        running = null;
    });
    return running;
}
