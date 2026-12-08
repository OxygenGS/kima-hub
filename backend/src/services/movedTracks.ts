import type { Prisma } from "@prisma/client";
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
 * Answers already computed for the old row (fingerprint, recording, audio analysis, sound vector with its feel and
 * place on the vibe map, lyrics) move too wherever the twin has not answered that question itself, so a moved
 * library is not analysed again and the map keeps its layout. An answer the twin is computing right now, or one a
 * person decided, is left alone.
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

        await carryComputedAnswers(tx);

        await tx.$executeRaw`DELETE FROM "Track" t USING moved_pairs p WHERE t.id = p.stale`;
    });
    return pairs.length;
}

type Tx = Prisma.TransactionClient;

/**
 * Moves the old rows' answered stages to their twins when the twin's own record is missing or still owed (pending, or
 * failed and not decided by a person), with the data each answer wrote. Runs inside mergeRound on moved_pairs.
 */
async function carryComputedAnswers(tx: Tx): Promise<void> {
    await tx.$executeRaw`
        CREATE TEMP TABLE carried_stages (live text NOT NULL, stale text NOT NULL, stage text NOT NULL,
                                          PRIMARY KEY (live, stage)) ON COMMIT DROP`;
    await tx.$executeRaw`
        INSERT INTO carried_stages (live, stale, stage)
        SELECT p.live, p.stale, s.stage
        FROM moved_pairs p
        JOIN "TrackStage" s ON s."trackId" = p.stale AND s.status = 'done'
        LEFT JOIN "TrackStage" l ON l."trackId" = p.live AND l.stage = s.stage
        WHERE s.stage IN ('fingerprint', 'recording', 'analysis', 'embedding')
          AND (l.id IS NULL OR (l.status IN ('pending', 'failed') AND l."decidedAt" IS NULL))
          AND (s.stage <> 'embedding' OR EXISTS (SELECT 1 FROM track_embeddings e WHERE e.track_id = p.stale))`;

    // The answer records themselves: the twin's owed record gives way to the answered one.
    await tx.$executeRaw`
        DELETE FROM "TrackStage" t USING carried_stages c WHERE t."trackId" = c.live AND t.stage = c.stage`;
    await tx.$executeRaw`
        UPDATE "TrackStage" t SET "trackId" = c.live FROM carried_stages c
        WHERE t."trackId" = c.stale AND t.stage = c.stage`;

    await tx.$executeRaw`
        UPDATE "Track" l SET "acoustidFingerprint" = s."acoustidFingerprint"
        FROM carried_stages c JOIN "Track" s ON s.id = c.stale
        WHERE l.id = c.live AND c.stage = 'fingerprint'`;

    await tx.$executeRaw`
        UPDATE "Track" l
        SET "recordingMbid" = s."recordingMbid",
            isrc = CASE WHEN l.isrc IS NULL THEN s.isrc ELSE l.isrc END,
            "isrcSource" = CASE WHEN l.isrc IS NULL THEN s."isrcSource" ELSE l."isrcSource" END
        FROM carried_stages c JOIN "Track" s ON s.id = c.stale
        WHERE l.id = c.live AND c.stage = 'recording'`;
    await tx.$executeRaw`
        UPDATE "TrackGenre" t SET "trackId" = c.live FROM carried_stages c
        WHERE t."trackId" = c.stale AND c.stage = 'recording'
          AND NOT EXISTS (SELECT 1 FROM "TrackGenre" x WHERE x."trackId" = c.live AND x."genreId" = t."genreId")`;

    await tx.$executeRaw`
        UPDATE "Track" l
        SET bpm = s.bpm, "beatsCount" = s."beatsCount", key = s.key, "keyScale" = s."keyScale",
            "keyStrength" = s."keyStrength", energy = s.energy, loudness = s.loudness,
            "dynamicRange" = s."dynamicRange", danceability = s.danceability,
            "deamValence" = s."deamValence", "deamArousal" = s."deamArousal",
            instrumentalness = s.instrumentalness, acousticness = s.acousticness, speechiness = s.speechiness,
            "moodHappy" = s."moodHappy", "moodSad" = s."moodSad", "moodRelaxed" = s."moodRelaxed",
            "moodAggressive" = s."moodAggressive", "moodParty" = s."moodParty", "moodAcoustic" = s."moodAcoustic",
            "moodElectronic" = s."moodElectronic", "danceabilityMl" = s."danceabilityMl",
            "moodTags" = s."moodTags", "essentiaGenres" = s."essentiaGenres",
            "analysisStatus" = s."analysisStatus", "analysisVersion" = s."analysisVersion",
            "analysisMode" = s."analysisMode", "analyzedAt" = s."analyzedAt", "analysisError" = s."analysisError",
            "analysisRetryCount" = s."analysisRetryCount", "analysisStartedAt" = s."analysisStartedAt"
        FROM carried_stages c JOIN "Track" s ON s.id = c.stale
        WHERE l.id = c.live AND c.stage = 'analysis'`;

    // The sound vector carries its feel and map place with it (ON UPDATE CASCADE), so the twin keeps the
    // old track's position and the laid-out map stays whole.
    await tx.$executeRaw`
        DELETE FROM track_embeddings e USING carried_stages c WHERE e.track_id = c.live AND c.stage = 'embedding'`;
    await tx.$executeRaw`
        UPDATE track_embeddings e SET track_id = c.live FROM carried_stages c
        WHERE e.track_id = c.stale AND c.stage = 'embedding'`;
    await tx.$executeRaw`
        UPDATE "Track" l
        SET "clapValenceRaw" = s."clapValenceRaw", "clapArousalRaw" = s."clapArousalRaw",
            "vibeAnalysisStatus" = s."vibeAnalysisStatus", "vibeAnalysisStartedAt" = s."vibeAnalysisStartedAt",
            "vibeAnalysisError" = s."vibeAnalysisError", "vibeAnalysisRetryCount" = s."vibeAnalysisRetryCount",
            "vibeAnalysisStatusUpdatedAt" = s."vibeAnalysisStatusUpdatedAt"
        FROM carried_stages c JOIN "Track" s ON s.id = c.stale
        WHERE l.id = c.live AND c.stage = 'embedding'`;

    // The shared valence/arousal pair, as the analyzers write it (syncSharedValenceArousal).
    await tx.$executeRaw`
        UPDATE "Track" l
        SET valence = COALESCE(ROUND((0.7 * l."deamValence" + 0.3 * l."clapValenceRaw")::numeric, 3)::float8,
                               l."deamValence", l."clapValenceRaw"),
            arousal = COALESCE(ROUND((0.5 * l."deamArousal" + 0.5 * l."clapArousalRaw")::numeric, 3)::float8,
                               l."deamArousal", l."clapArousalRaw")
        WHERE l.id IN (SELECT live FROM carried_stages WHERE stage IN ('analysis', 'embedding'))`;

    // Lyrics belong to the recording, not the file.
    await tx.$executeRaw`
        UPDATE track_lyrics t SET track_id = p.live FROM moved_pairs p
        WHERE t.track_id = p.stale AND NOT EXISTS (SELECT 1 FROM track_lyrics x WHERE x.track_id = p.live)`;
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
