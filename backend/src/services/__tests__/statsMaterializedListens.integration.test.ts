/**
 * The Stats page walks a user's plays once into a temp table and asks every
 * listening and signature question of it. The answers must equal those of the
 * per-query walk, and GET /stats must reflect a new play at once despite its
 * cache. Real database and Redis.
 */
import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { generateToken } from "../../middleware/auth";
import { listeningStats } from "../stats/listening";
import { signature } from "../stats/signature";
import { withMaterializedListens, type Period } from "../stats/listens";
import statsRouter from "../../routes/stats";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";

jest.setTimeout(30_000);

const P = "smat";
const USER = P + "user";
const KEYS = ["C", "D", "E", "F#", "Bb"];

async function cleanup() {
    await prisma.play.deleteMany({ where: { userId: USER } });
    await prisma.track.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.user.deleteMany({ where: { id: USER } });
}

beforeAll(async () => {
    await cleanup();
    await prisma.user.create({ data: { id: USER, username: USER, passwordHash: "x" } });
    for (let a = 0; a < 3; a++) {
        await prisma.artist.create({ data: { id: `${P}ar${a}`, name: `Stats Artist ${a}`, identityKey: `${P}ar${a}` } });
        await prisma.album.create({
            data: { id: `${P}al${a}`, artistId: `${P}ar${a}`, rgMbid: `${P}al${a}`, title: `Album ${a}`,
                    primaryType: "Album", year: 1990 + a * 15 },
        });
    }
    const tracks = Array.from({ length: 12 }, (_, i) => ({
        id: `${P}t${i}`, albumId: `${P}al${i % 3}`, title: `Track ${i}`, trackNo: 1 + Math.floor(i / 3),
        duration: 120 + i * 10, filePath: `${P}/${i}.flac`, fileModified: new Date(), fileSize: 1,
        energy: (i % 7) / 7, valence: (i % 5) / 5, bpm: 90 + i * 3, key: KEYS[i % 5],
        keyScale: i % 2 ? "minor" : "major", instrumentalness: (i % 3) / 3, acousticness: 0.2,
    }));
    await prisma.track.createMany({ data: tracks });

    // Plays over ~400 days: every track a different number of times (so the top
    // lists have no ties), some in bursts closer than the track's length (the
    // walk folds those into one listen), from two sources.
    const now = Date.now();
    const plays: Array<{ userId: string; trackId: string; playedAt: Date; source: "LIBRARY" | "SUBSONIC"; heard: boolean }> = [];
    for (let i = 0; i < 12; i++) {
        for (let k = 0; k <= i * 2; k++) {
            const at = now - ((i * 37 + k * 53) % 400) * 86_400_000 - k * 3_600_000;
            plays.push({ userId: USER, trackId: `${P}t${i}`, playedAt: new Date(at), source: k % 3 ? "LIBRARY" : "SUBSONIC", heard: true });
            if (k % 4 === 0) {
                plays.push({ userId: USER, trackId: `${P}t${i}`, playedAt: new Date(at + 30_000), source: "LIBRARY", heard: true });
            }
        }
    }
    await prisma.play.createMany({ data: plays });
});

afterAll(async () => {
    await cleanup();
    await closeClient(redisClient);
});

/** Unordered GROUP BY rows sorted, floats to 10 significant digits (summation order). */
function normalize(value: unknown): unknown {
    if (typeof value === "number" && !Number.isInteger(value)) return Number(value.toPrecision(10));
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            out[k] = k === "shape" && Array.isArray(v)
                ? normalize([...v].sort((a, b) => a.x - b.x || a.y - b.y))
                : normalize(v);
        }
        return out;
    }
    return value;
}

describe("materialized listens", () => {
    it.each(["all", "12mo", "30d"] as Period[])("answers like the per-query walk (period %s)", async (period) => {
        const tz = "America/New_York";
        const [liveListening, liveSignature] = await Promise.all([
            listeningStats(USER, tz, period),
            signature(USER, tz, period),
        ]);
        const [listening, sig] = await withMaterializedListens(USER, period, (listens) => Promise.all([
            listeningStats(USER, tz, period, listens),
            signature(USER, tz, period, listens),
        ]));
        expect(liveListening.plays).toBeGreaterThan(0);
        expect(normalize(listening)).toEqual(normalize(liveListening));
        expect(normalize(sig)).toEqual(normalize(liveSignature));
    });

    it("leaves no temp table behind on the pooled connection", async () => {
        await withMaterializedListens(USER, "all", async () => null);
        await withMaterializedListens(USER, "all", async () => null);
        const rows = await prisma.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_class WHERE relname = 'kima_stats_listens' AND relpersistence = 't'`;
        expect(rows[0].n).toBe(0);
    });
});

describe("GET /stats", () => {
    const app = express();
    app.use("/stats", statsRouter);
    const token = () => generateToken({ id: USER, username: USER, role: "user", tokenVersion: 0 } as never);
    const stats = async () =>
        (await request(app).get("/stats").query({ tz: "UTC" }).set("Authorization", "Bearer " + token()).expect(200)).body;

    it("serves a repeat view from cache and sees a new play at once", async () => {
        const first = await stats();
        const again = await stats();
        expect(again).toEqual(first);

        // t5 was last played months ago, so this is a listen of its own.
        await prisma.play.create({ data: { userId: USER, trackId: `${P}t5`, playedAt: new Date(), source: "LIBRARY", heard: true } });
        const after = await stats();
        expect(after.listening.plays).toBe(first.listening.plays + 1);
    });
});
