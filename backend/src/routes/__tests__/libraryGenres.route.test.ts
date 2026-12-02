/**
 * GET /library/genres: owned-track counts per lower-cased artist genre, equal to
 * the original COUNT(DISTINCT track) query, cached in Redis until a scan
 * completes. Real database and Redis.
 */
import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { generateToken, requireAuthOrToken } from "../../middleware/auth";
import tracksRouter from "../library/tracks";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";
import { GENRES_CACHE_KEY, invalidateLibraryGenres } from "../../services/libraryGenres";

const P = "npg";
let token: string;

async function cleanup() {
    await prisma.track.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.user.deleteMany({ where: { id: { startsWith: P } } });
}

async function artistWithTracks(key: string, genres: string[] | null, library: number, discover: number, name = `Genre Artist ${key}`) {
    await prisma.artist.create({
        data: { id: `${P}ar${key}`, name, identityKey: `${P}ar${key}`, ...(genres ? { genres } : {}) },
    });
    for (const [location, count] of [["LIBRARY", library], ["DISCOVER", discover]] as const) {
        if (count === 0) continue;
        const albumId = `${P}al${key}${location}`;
        await prisma.album.create({
            data: { id: albumId, artistId: `${P}ar${key}`, rgMbid: albumId, identityKey: albumId,
                    title: albumId, primaryType: "Album", location },
        });
        await prisma.track.createMany({
            data: Array.from({ length: count }, (_, i) => ({
                id: `${albumId}t${i}`, albumId, title: `t${i}`, trackNo: i + 1, duration: 100,
                filePath: `${P}/${albumId}/${i}.flac`, fileModified: new Date(), fileSize: 1,
            })),
        });
    }
}

beforeAll(async () => {
    await cleanup();
    const user = await prisma.user.create({ data: { id: P + "user", username: P + "user", passwordHash: "x" } });
    token = generateToken(user);
    // Case variants and a repeat of one genre on one artist count its tracks once.
    await artistWithTracks("a", ["NPG-Rock", "npg-rock", "NPG-Jazz"], 20, 5);
    await artistWithTracks("b", ["npg-jazz", "NPG-Folk"], 16, 0);
    await artistWithTracks("c", null, 30, 0);
    await artistWithTracks("d", ["npg-small"], 14, 40);
    // A "genre" that is some artist's name is dropped from the shelf.
    await artistWithTracks("e", [], 0, 0, "npg-folk");
    await redisClient.del(GENRES_CACHE_KEY);
});

afterAll(async () => {
    await cleanup();
    await invalidateLibraryGenres();
    await closeClient(redisClient);
});

const app = express();
app.use("/api/library", requireAuthOrToken, tracksRouter);
const genres = async () =>
    (await request(app).get("/api/library/genres").set("Authorization", "Bearer " + token).expect(200)).body.genres as
        Array<{ genre: string; count: number }>;
const mine = (list: Array<{ genre: string; count: number }>) => list.filter((g) => g.genre.startsWith("npg-"));

/** The query /genres ran before the per-artist rewrite, kept as the oracle. */
async function originalQuery() {
    const rows = await prisma.$queryRaw<{ genre: string; track_count: bigint }[]>`
        SELECT LOWER(g.genre) as genre, COUNT(DISTINCT t.id) as track_count
        FROM "Artist" ar
        CROSS JOIN LATERAL jsonb_array_elements_text(ar.genres::jsonb) AS g(genre)
        JOIN "Album" a ON a."artistId" = ar.id
        JOIN "Track" t ON t."albumId" = a.id
        WHERE ar.genres IS NOT NULL
          AND a.location = 'LIBRARY'
        GROUP BY LOWER(g.genre)
        HAVING COUNT(DISTINCT t.id) >= 15
        ORDER BY track_count DESC
        LIMIT 20`;
    return rows.map((r) => ({ genre: r.genre, count: Number(r.track_count) }));
}

describe("GET /library/genres", () => {
    it("counts owned tracks per genre exactly as the original query did", async () => {
        const result = await genres();
        expect(mine(result)).toEqual([
            { genre: "npg-jazz", count: 36 },
            { genre: "npg-rock", count: 20 },
        ]);
        const byCount = (a: { genre: string; count: number }, b: { genre: string; count: number }) =>
            b.count - a.count || a.genre.localeCompare(b.genre);
        const oracle = (await originalQuery()).filter((g) => g.genre !== "npg-folk");
        expect([...result].sort(byCount)).toEqual(oracle.sort(byCount));
    });

    it("answers from the cache until a scan clears it", async () => {
        await genres();
        expect(await redisClient.get(GENRES_CACHE_KEY)).not.toBeNull();
        await artistWithTracks("f", ["npg-late"], 15, 0);
        expect(mine(await genres()).map((g) => g.genre)).not.toContain("npg-late");

        await invalidateLibraryGenres();
        expect(mine(await genres())).toContainEqual({ genre: "npg-late", count: 15 });
        // Redis may already be closed by afterAll; leave no fixture genres cached.
        await invalidateLibraryGenres();
    });
});
