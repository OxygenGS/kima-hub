/**
 * An import that has to download creates its playlist before the downloads
 * start: what the library already holds is in it at once, the rest waits at
 * its own position and joins as scans find it, and the build after the last
 * download finishes that same playlist instead of making a second one.
 * Real database and Redis.
 */
jest.mock("../notificationService", () => ({
    notificationService: { create: jest.fn(), notifyImportComplete: jest.fn() },
}));
jest.mock("../deezer", () => ({
    deezerService: { getTrackPreview: jest.fn().mockResolvedValue(null) },
}));
jest.mock("../soulseek", () => ({
    soulseekService: { isConnected: () => false },
}));

import { prisma } from "../../utils/db";
import { redisClient, waitForRedisReady } from "../../utils/redis";
import { spotifyImportService, getImportJob } from "../spotifyImport";
import { notificationService } from "../notificationService";
import { rankForPosition } from "../../utils/lexoRank";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";

const P = "spearly";
const USER = `${P}usr`;

async function cleanup() {
    await prisma.$executeRawUnsafe(`DELETE FROM "SpotifyImportJob" WHERE id LIKE '${P}%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM "Playlist" WHERE "userId" LIKE '${P}%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM "User" WHERE id LIKE '${P}%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM "Track" WHERE id LIKE '${P}%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM "Album" WHERE id LIKE '${P}%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM "Artist" WHERE id LIKE '${P}%'`);
}

async function addTrack(key: string, title: string) {
    await prisma.track.create({
        data: {
            id: `${P}${key}`, albumId: `${P}alb`, title, trackNo: 1, duration: 200,
            filePath: `/tmp/${P}-${key}.flac`, fileModified: new Date(), fileSize: 1000,
        },
    });
}

const source = (title: string, preMatchedTrackId: string | null = null) => ({
    artist: "Earlybird Quartet", title, album: "Dawn", albumMbid: null, artistMbid: null, preMatchedTrackId, isrc: null,
});

async function startJob(id: string, pendingTracks: ReturnType<typeof source>[]) {
    await redisClient.del(`import:job:${id}`);
    await prisma.spotifyImportJob.create({
        data: {
            id, userId: USER, spotifyPlaylistId: "early-list", playlistName: `List ${id}`,
            status: "downloading", albumsTotal: 1, tracksTotal: pendingTracks.length, pendingTracks,
        },
    });
    const job = (await getImportJob(id))!;
    await (spotifyImportService as any).createPlaylistAtStart(job);
    return job;
}

async function entries(playlistId: string) {
    const items = await prisma.playlistItem.findMany({ where: { playlistId }, include: { track: true } });
    const waiting = await prisma.playlistPendingTrack.findMany({ where: { playlistId } });
    return [
        ...items.map((i) => ({ rank: i.rank, title: i.track.title, state: "track" })),
        ...waiting.map((w) => ({ rank: w.rank, title: w.spotifyTitle, state: "waiting" })),
    ].sort((a, b) => (a.rank < b.rank ? -1 : 1));
}

beforeAll(async () => {
    await waitForRedisReady();
    await cleanup();
    await prisma.artist.create({
        data: { id: `${P}art`, name: "Earlybird Quartet", normalizedName: "earlybird quartet", identityKey: `${P}-art` },
    });
    await prisma.album.create({
        data: { id: `${P}alb`, artistId: `${P}art`, rgMbid: `${P}-rg`, primaryType: "Album", title: "Dawn" },
    });
    await addTrack("t1", "Morning Opener");
    await prisma.user.create({ data: { id: USER, username: `${P}-user`, passwordHash: "x" } });
});

afterAll(async () => {
    await cleanup();
    await closeEngineConnections();
});

describe("a playlist that exists while its import downloads", () => {
    const JOB = `${P}job1`;
    let playlistId: string;

    it("holds the library's tracks at once and keeps a place for the rest", async () => {
        const job = await startJob(JOB, [
            source("Morning Opener", `${P}t1`),
            source("Second Sunrise Song"),
            source("Third Daybreak Tune"),
        ]);
        playlistId = job.createdPlaylistId!;
        expect(playlistId).toBeTruthy();
        expect((await getImportJob(JOB))!.createdPlaylistId).toBe(playlistId);
        expect(await entries(playlistId)).toEqual([
            { rank: rankForPosition(0), title: "Morning Opener", state: "track" },
            { rank: rankForPosition(1), title: "Second Sunrise Song", state: "waiting" },
            { rank: rankForPosition(2), title: "Third Daybreak Tune", state: "waiting" },
        ]);
    });

    it("is not created twice when the import resumes", async () => {
        const job = (await getImportJob(JOB))!;
        await (spotifyImportService as any).createPlaylistAtStart(job);
        expect(await prisma.playlist.count({ where: { userId: USER } })).toBe(1);
    });

    it("gets a downloaded track at its own position after a scan, without a notification per scan", async () => {
        await addTrack("t3", "Third Daybreak Tune");
        const result = await spotifyImportService.reconcilePendingTracks();
        expect(result.tracksAdded).toBe(1);
        expect(await entries(playlistId)).toEqual([
            { rank: rankForPosition(0), title: "Morning Opener", state: "track" },
            { rank: rankForPosition(1), title: "Second Sunrise Song", state: "waiting" },
            { rank: rankForPosition(2), title: "Third Daybreak Tune", state: "track" },
        ]);
        expect(notificationService.create).not.toHaveBeenCalled();
    });

    it("is finished, not duplicated, by the build after the last download", async () => {
        await addTrack("t2", "Second Sunrise Song");
        await spotifyImportService.buildPlaylistAfterScan(JOB);

        const job = (await getImportJob(JOB))!;
        expect(job.status).toBe("completed");
        expect(job.createdPlaylistId).toBe(playlistId);
        expect(job.tracksMatched).toBe(3);
        expect(await prisma.playlist.count({ where: { userId: USER } })).toBe(1);
        expect(await entries(playlistId)).toEqual([
            { rank: rankForPosition(0), title: "Morning Opener", state: "track" },
            { rank: rankForPosition(1), title: "Second Sunrise Song", state: "track" },
            { rank: rankForPosition(2), title: "Third Daybreak Tune", state: "track" },
        ]);
        expect(notificationService.notifyImportComplete).toHaveBeenCalledTimes(1);
    });
});

describe("a track that never arrives", () => {
    it("stays waiting in the finished playlist", async () => {
        const JOB = `${P}job2`;
        const job = await startJob(JOB, [source("Morning Opener", `${P}t1`), source("Never Found Anywhere")]);
        await spotifyImportService.buildPlaylistAfterScan(JOB);
        expect((await getImportJob(JOB))!.status).toBe("completed");
        expect((await entries(job.createdPlaylistId!)).map((e) => e.state)).toEqual(["track", "waiting"]);
    });
});

describe("cancelling an import that already has a playlist", () => {
    it("keeps the playlist when it holds tracks", async () => {
        const JOB = `${P}job3`;
        const job = await startJob(JOB, [source("Morning Opener", `${P}t1`), source("Cancelled Before Arrival")]);
        const result = await spotifyImportService.cancelJob(JOB);
        expect(result).toEqual({ playlistCreated: true, playlistId: job.createdPlaylistId, tracksMatched: 1 });
        expect(await prisma.playlist.count({ where: { id: job.createdPlaylistId! } })).toBe(1);
    });

    it("removes the playlist when it is still empty", async () => {
        const JOB = `${P}job4`;
        const job = await startJob(JOB, [source("Cancelled Before Arrival")]);
        const result = await spotifyImportService.cancelJob(JOB);
        expect(result).toEqual({ playlistCreated: false, playlistId: null, tracksMatched: 0 });
        expect(await prisma.playlist.count({ where: { id: job.createdPlaylistId! } })).toBe(0);
    });
});

describe("a playlist the user deleted during the import", () => {
    it("is not recreated when the import finishes", async () => {
        const JOB = `${P}job5`;
        const job = await startJob(JOB, [source("Morning Opener", `${P}t1`), source("Unwanted Later Song")]);
        await prisma.playlist.delete({ where: { id: job.createdPlaylistId! } });
        const before = await prisma.playlist.count({ where: { userId: USER } });

        await spotifyImportService.buildPlaylistAfterScan(JOB);

        const done = (await getImportJob(JOB))!;
        expect(done.status).toBe("completed");
        expect(done.createdPlaylistId).toBeNull();
        expect(await prisma.playlist.count({ where: { userId: USER } })).toBe(before);
    });
});
