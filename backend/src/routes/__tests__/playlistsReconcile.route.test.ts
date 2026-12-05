/**
 * The reconcile endpoint runs a library-wide reconciliation. Concurrent calls
 * share one run, and the response counts only the caller's playlist, not other
 * users' playlists.
 */

const mockReconcile = jest.fn();
const pendingCounts: number[] = [];

jest.mock("../../utils/db", () => ({
    prisma: {
        playlist: { findUnique: jest.fn() },
        playlistPendingTrack: { count: jest.fn(async () => pendingCounts.shift() ?? 0) },
    },
}));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../utils/playlistLogger", () => ({ sessionLog: jest.fn() }));
jest.mock("../../middleware/auth", () => ({
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: "owner", username: "owner", role: "user" };
        next();
    },
    requireMusicPermission: () => (_req: any, _res: any, next: any) => next(),
}));
jest.mock("../../services/spotifyImport", () => ({
    spotifyImportService: { reconcilePendingTracks: mockReconcile },
}));

import express from "express";
import request from "supertest";
import playlistsRoutes from "../playlists";
import { prisma } from "../../utils/db";

const app = express().use(express.json()).use("/playlists", playlistsRoutes);

beforeEach(() => {
    mockReconcile.mockReset();
    pendingCounts.length = 0;
    (prisma.playlist.findUnique as jest.Mock).mockResolvedValue({ id: "pl-1", userId: "owner" });
});

it("reports only this playlist's gain, not the run's global totals", async () => {
    mockReconcile.mockResolvedValue({ playlistsUpdated: 7, tracksAdded: 40 });
    pendingCounts.push(5, 2);

    const res = await request(app).post("/playlists/pl-1/pending/reconcile");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tracksAdded: 3, playlistsUpdated: 1 });
});

it("shares one reconciliation between concurrent requests", async () => {
    let finish!: () => void;
    mockReconcile.mockImplementation(
        () => new Promise((resolve) => { finish = () => resolve({ playlistsUpdated: 0, tracksAdded: 0 }); }),
    );

    const calls = [1, 2, 3].map(() => request(app).post("/playlists/pl-1/pending/reconcile").then((r) => r));
    await new Promise((r) => setTimeout(r, 100));
    finish();
    const results = await Promise.all(calls);

    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(mockReconcile).toHaveBeenCalledTimes(1);
});

it("refuses a playlist the caller does not own", async () => {
    (prisma.playlist.findUnique as jest.Mock).mockResolvedValue({ id: "pl-1", userId: "someone-else" });

    const res = await request(app).post("/playlists/pl-1/pending/reconcile");

    expect(res.status).toBe(403);
    expect(mockReconcile).not.toHaveBeenCalled();
});
