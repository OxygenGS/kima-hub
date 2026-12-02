/**
 * Artwork Studio: admin-only upload, candidate choice and reset of album and
 * artist images, plus the metadata editor's URL validation and admin-only
 * resets. Real auth middleware, real sharp, a temporary covers directory and
 * in-memory stand-ins for Postgres and Redis.
 */
jest.mock("../../config", () => {
    const path = require("path");
    const os = require("os");
    const root = path.join(os.tmpdir(), `kima-artwork-studio-${process.pid}`);
    return {
        config: {
            music: {
                transcodeCachePath: path.join(root, "transcode"),
                musicPath: path.join(root, "music"),
            },
        },
        USER_AGENT: "Kima/test",
    };
});
jest.mock("dns/promises", () => ({ lookup: jest.fn() }));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../utils/redis", () => {
    const store = new Map<string, string>();
    const redisClient = {
        store,
        get: jest.fn(async (key: string) => store.get(key) ?? null),
        setex: jest.fn(async (key: string, _ttl: number, value: string) => { store.set(key, value); return "OK"; }),
        del: jest.fn(async (...keys: string[]) => { keys.forEach((k) => store.delete(k)); return keys.length; }),
        multi: jest.fn(() => {
            const queued: Array<[string, string]> = [];
            const tx = {
                setex: (key: string, _ttl: number, value: string) => { queued.push([key, value]); return tx; },
                exec: async () => { queued.forEach(([k, v]) => store.set(k, v)); return []; },
            };
            return tx;
        }),
    };
    return { redisClient };
});
jest.mock("../../services/rateLimiter", () => ({
    INTERACTIVE_PRIORITY: 10,
    rateLimiter: { execute: (_service: string, fn: () => unknown) => fn() },
}));
jest.mock("../../services/coverArt", () => ({
    coverArtService: { listReleaseGroupImages: jest.fn(), getCoverArt: jest.fn() },
}));
jest.mock("../../services/fanart", () => ({
    fanartService: { listAlbumImages: jest.fn(), listArtistImages: jest.fn() },
}));
jest.mock("../../services/deezer", () => ({
    deezerService: { searchAlbumCovers: jest.fn(), searchArtistImages: jest.fn() },
}));
jest.mock("../../services/wikidata", () => ({
    wikidataService: { getArtistInfo: jest.fn() },
}));
// Enrichment router dependencies that are irrelevant here.
jest.mock("../../services/enrichment", () => ({ enrichmentService: {} }));
jest.mock("../../workers/unifiedEnrichment", () => ({
    getEnrichmentProgress: jest.fn(),
    invalidateEnrichmentProgress: jest.fn(),
    retryFailedAndBlocked: jest.fn(),
    redecideEverything: jest.fn(),
    startEnrichmentNow: jest.fn(),
}));
jest.mock("../../services/enrichmentRestart", () => ({ wipeEnrichment: jest.fn() }));
jest.mock("../../services/enrichmentState", () => ({ enrichmentStateService: {} }));
jest.mock("../../services/enrichmentFailureService", () => ({ enrichmentFailureService: {} }));
jest.mock("../../utils/systemSettings", () => ({
    getSystemSettings: jest.fn(),
    invalidateSystemSettingsCache: jest.fn(),
}));
jest.mock("../../services/mbidReassign", () => ({
    DuplicateMbidError: class DuplicateMbidError extends Error {},
    reassignAlbumRgMbid: jest.fn(),
    reassignArtistMbid: jest.fn(),
}));
jest.mock("../../utils/db", () => {
    const rows = { album: new Map<string, any>(), artist: new Map<string, any>() };
    const matches = (row: any, where: any): boolean => {
        if (!where) return true;
        return Object.entries(where).every(([key, value]: [string, any]) => {
            if (key === "OR") return value.some((w: any) => matches(row, w));
            if (key === "AND") return value.every((w: any) => matches(row, w));
            return row[key] === value;
        });
    };
    const model = (name: "album" | "artist") => ({
        findUnique: jest.fn(async ({ where }: any) => {
            const row = rows[name].get(where.id);
            return row ? { ...row } : null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
            const row = rows[name].get(where.id);
            if (!row) throw Object.assign(new Error("missing"), { code: "P2025" });
            Object.assign(row, data);
            return { ...row, albums: [], tracks: [] };
        }),
        count: jest.fn(async ({ where }: any) => [...rows[name].values()].filter((r) => matches(r, where)).length),
    });
    const prisma: any = {
        rows,
        album: model("album"),
        artist: model("artist"),
        track: { findMany: jest.fn(async () => []), findUnique: jest.fn(async () => null) },
        user: { findUnique: jest.fn() },
        apiKey: { findUnique: jest.fn(async () => null), update: jest.fn() },
    };
    prisma.$transaction = jest.fn(async (work: (tx: any) => unknown) => work(prisma));
    return { prisma };
});

import fs from "fs";
import os from "os";
import path from "path";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import sharp from "sharp";
import { lookup } from "dns/promises";
import { prisma } from "../../utils/db";
import { redisClient } from "../../utils/redis";
import { deezerService } from "../../services/deezer";
import { coverArtService } from "../../services/coverArt";
import { fanartService } from "../../services/fanart";
import { wikidataService } from "../../services/wikidata";
import enrichmentRoutes from "../enrichment";

const ROOT = path.join(os.tmpdir(), `kima-artwork-studio-${process.pid}`);
const COVERS = path.join(ROOT, "covers");
const SECRET = process.env.JWT_SECRET!;
const db = (prisma as any).rows as { album: Map<string, any>; artist: Map<string, any> };
const store = (redisClient as any).store as Map<string, string>;
const resolveDns = lookup as unknown as jest.Mock;

const app = express();
app.use(express.json());
app.use("/enrichment", enrichmentRoutes);

const token = (id: string, role: string) =>
    jwt.sign({ userId: id, username: id, role, tokenVersion: 1 }, SECRET, { expiresIn: "1h" });
const ADMIN = `Bearer ${token("admin-1", "admin")}`;
const OTHER_ADMIN = `Bearer ${token("admin-2", "admin")}`;
const USER = `Bearer ${token("user-1", "user")}`;

async function image(format: "jpeg" | "png" | "webp", width = 800, height = 600): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } } })
        .toFormat(format)
        .toBuffer();
}

function userFile(value: string): string {
    return path.join(COVERS, value.slice("native:".length));
}

let fetchMock: jest.SpyInstance;

beforeAll(() => {
    fs.mkdirSync(COVERS, { recursive: true });
    fs.mkdirSync(path.join(ROOT, "music"), { recursive: true });
});
afterAll(() => {
    fs.rmSync(ROOT, { recursive: true, force: true });
});
beforeEach(() => {
    jest.clearAllMocks();
    store.clear();
    db.album.clear();
    db.artist.clear();
    db.album.set("album-1", {
        id: "album-1", title: "Record", displayTitle: null, displayYear: null, userGenres: [],
        rgMbid: "temp-1", coverUrl: "https://cdn.example.org/auto.jpg", userCoverUrl: null,
        hasUserOverrides: false, artist: { name: "Band" }, tracks: [],
    });
    db.artist.set("artist-1", {
        id: "artist-1", name: "Band", mbid: null, displayName: null, userSummary: null, userGenres: [],
        heroUrl: "native:artists/artist-1.jpg", userHeroUrl: null, hasUserOverrides: false,
    });
    (prisma.user.findUnique as jest.Mock).mockImplementation(async ({ where }: any) => ({
        id: where.id, username: where.id, role: where.id.startsWith("admin") ? "admin" : "user", tokenVersion: 1,
    }));
    (deezerService.searchAlbumCovers as jest.Mock).mockResolvedValue([]);
    (deezerService.searchArtistImages as jest.Mock).mockResolvedValue([]);
    (coverArtService.listReleaseGroupImages as jest.Mock).mockResolvedValue([]);
    (fanartService.listAlbumImages as jest.Mock).mockResolvedValue([]);
    (fanartService.listArtistImages as jest.Mock).mockResolvedValue([]);
    (wikidataService.getArtistInfo as jest.Mock).mockResolvedValue({});
    resolveDns.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    fetchMock = jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected fetch"));
});
afterEach(() => fetchMock.mockRestore());

function upload(kind: "albums" | "artists", id: string, bytes: Buffer, type: string, query = "") {
    return request(app)
        .post(`/enrichment/${kind}/${id}/artwork${query}`)
        .set("Authorization", ADMIN)
        .set("Content-Type", type)
        .send(bytes);
}

describe("POST /enrichment/:kind/:id/artwork (upload)", () => {
    it("stores a JPEG album cover as a new square file and sets the override", async () => {
        const res = await upload("albums", "album-1", await image("jpeg", 800, 600), "image/jpeg").expect(200);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.body.effectiveUrl).toMatch(/^native:user\/albums\/album-1-[a-f0-9]{8}\.jpg$/);
        expect(typeof res.body.updatedAt).toBe("string");
        const meta = await sharp(userFile(res.body.effectiveUrl)).metadata();
        expect(meta.format).toBe("jpeg");
        expect([meta.width, meta.height]).toEqual([600, 600]);
        expect(meta.exif).toBeUndefined();
        const row = db.album.get("album-1");
        expect(row.userCoverUrl).toBe(res.body.effectiveUrl);
        expect(row.hasUserOverrides).toBe(true);
        expect(row.coverUrl).toBe("https://cdn.example.org/auto.jpg");
        expect(redisClient.del).toHaveBeenCalledWith("album-cover:album-1");
    });

    it("accepts PNG and WebP artist images and keeps their shape", async () => {
        const png = await upload("artists", "artist-1", await image("png", 900, 500), "image/png").expect(200);
        expect(png.body.effectiveUrl).toMatch(/^native:user\/artists\/artist-1-[a-f0-9]{8}\.jpg$/);
        const pngMeta = await sharp(userFile(png.body.effectiveUrl)).metadata();
        expect([pngMeta.format, pngMeta.width, pngMeta.height]).toEqual(["jpeg", 900, 500]);
        expect(redisClient.del).toHaveBeenCalledWith("hero:artist-1");

        const webp = await upload("artists", "artist-1", await image("webp", 640, 480), "image/webp").expect(200);
        expect(webp.body.effectiveUrl).not.toBe(png.body.effectiveUrl);
        expect(db.artist.get("artist-1").userHeroUrl).toBe(webp.body.effectiveUrl);
    });

    it("applies a crop given in source pixels", async () => {
        const album = await upload("albums", "album-1", await image("jpeg", 800, 600), "image/jpeg", "?x=100&y=50&w=400&h=400").expect(200);
        const albumMeta = await sharp(userFile(album.body.effectiveUrl)).metadata();
        expect([albumMeta.width, albumMeta.height]).toEqual([400, 400]);

        const artist = await upload("artists", "artist-1", await image("jpeg", 800, 600), "image/jpeg", "?x=0&y=0&w=640&h=360").expect(200);
        const artistMeta = await sharp(userFile(artist.body.effectiveUrl)).metadata();
        expect([artistMeta.width, artistMeta.height]).toEqual([640, 360]);
    });

    it("refuses invalid crops with 400 and stores nothing", async () => {
        const bytes = await image("jpeg", 800, 600);
        await upload("albums", "album-1", bytes, "image/jpeg", "?x=0&y=0&w=100&h=100").expect(400);
        await upload("albums", "album-1", bytes, "image/jpeg", "?x=500&y=0&w=400&h=400").expect(400);
        await upload("albums", "album-1", bytes, "image/jpeg", "?x=0&y=0&w=400").expect(400);
        await upload("albums", "album-1", bytes, "image/jpeg", "?x=-1&y=0&w=400&h=400").expect(400);
        await upload("albums", "album-1", bytes, "image/jpeg", "?x=1.5&y=0&w=400&h=400").expect(400);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("rejects SVG, GIF and garbage uploads", async () => {
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
        await upload("albums", "album-1", svg, "image/svg+xml").expect(415);
        const gif = await sharp({ create: { width: 300, height: 300, channels: 3, background: "blue" } }).gif().toBuffer();
        await upload("albums", "album-1", gif, "image/png").expect(415);
        await upload("albums", "album-1", Buffer.from("definitely not an image"), "image/png").expect(400);
        await upload("albums", "album-1", Buffer.alloc(0), "image/jpeg").expect(400);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("rejects uploads over 10 MB with 413", async () => {
        await upload("albums", "album-1", Buffer.alloc(10 * 1024 * 1024 + 1), "image/jpeg").expect(413);
    });

    it("is admin only", async () => {
        const bytes = await image("jpeg");
        await request(app).post("/enrichment/albums/album-1/artwork").set("Content-Type", "image/jpeg").send(bytes).expect(401);
        await request(app).post("/enrichment/albums/album-1/artwork")
            .set("Authorization", USER).set("Content-Type", "image/jpeg").send(bytes).expect(403);
        await request(app).delete("/enrichment/artists/artist-1/artwork").set("Authorization", USER).expect(403);
        await request(app).get("/enrichment/albums/album-1/artwork/candidates").set("Authorization", USER).expect(403);
        await request(app).post("/enrichment/albums/album-1/artwork/select")
            .set("Authorization", USER).send({ candidateId: "a".repeat(32) }).expect(403);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("answers 404 for an unknown album or artist", async () => {
        await upload("albums", "nope", await image("jpeg"), "image/jpeg").expect(404);
        await upload("artists", "nope", await image("jpeg"), "image/jpeg").expect(404);
        expect(fs.readdirSync(path.join(COVERS, "user", "albums"))).not.toContainEqual(expect.stringMatching(/^nope-/));
    });

    it("deletes the replaced upload and its resized variants", async () => {
        const first = await upload("albums", "album-1", await image("jpeg"), "image/jpeg").expect(200);
        const firstFile = userFile(first.body.effectiveUrl);
        const variant = firstFile.replace(/\.jpg$/, "_w300.jpg");
        fs.writeFileSync(variant, "variant");
        await upload("albums", "album-1", await image("png"), "image/png").expect(200);
        expect(fs.existsSync(firstFile)).toBe(false);
        expect(fs.existsSync(variant)).toBe(false);
    });

    it("keeps a replaced file that another row still uses", async () => {
        const first = await upload("albums", "album-1", await image("jpeg"), "image/jpeg").expect(200);
        db.album.set("album-2", { id: "album-2", coverUrl: first.body.effectiveUrl, userCoverUrl: null });
        await upload("albums", "album-1", await image("png"), "image/png").expect(200);
        expect(fs.existsSync(userFile(first.body.effectiveUrl))).toBe(true);
    });
});

describe("DELETE /enrichment/:kind/:id/artwork (reset)", () => {
    it("clears the override, removes the file and returns the automatic image", async () => {
        const stored = await upload("artists", "artist-1", await image("jpeg"), "image/jpeg").expect(200);
        const file = userFile(stored.body.effectiveUrl);
        expect(fs.existsSync(file)).toBe(true);

        const res = await request(app).delete("/enrichment/artists/artist-1/artwork").set("Authorization", ADMIN).expect(200);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.body.effectiveUrl).toBe("native:artists/artist-1.jpg");
        expect(fs.existsSync(file)).toBe(false);
        const row = db.artist.get("artist-1");
        expect(row.userHeroUrl).toBeNull();
        expect(row.hasUserOverrides).toBe(false);
        expect(redisClient.del).toHaveBeenCalledWith("hero:artist-1");
    });

    it("keeps the override flag when other manual edits remain", async () => {
        await upload("albums", "album-1", await image("jpeg"), "image/jpeg").expect(200);
        db.album.get("album-1").displayTitle = "My title";
        await request(app).delete("/enrichment/albums/album-1/artwork").set("Authorization", ADMIN).expect(200);
        expect(db.album.get("album-1").hasUserOverrides).toBe(true);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("answers 404 for an unknown id", async () => {
        await request(app).delete("/enrichment/albums/nope/artwork").set("Authorization", ADMIN).expect(404);
    });
});

describe("candidates", () => {
    beforeEach(() => {
        (deezerService.searchAlbumCovers as jest.Mock).mockResolvedValue([
            { url: "https://cdn.example.org/deezer-xl.jpg", previewUrl: "https://cdn.example.org/deezer-big.jpg", label: "Band - Record", size: 1000 },
        ]);
        (coverArtService.listReleaseGroupImages as jest.Mock).mockRejectedValue(new Error("CAA down"));
    });

    async function list(auth = ADMIN) {
        return request(app).get("/enrichment/albums/album-1/artwork/candidates").set("Authorization", auth).expect(200);
    }

    it("lists opaque candidates with sources and never exposes source URLs or paths", async () => {
        db.album.get("album-1").rgMbid = "10e85e9b-0f07-33d4-a927-18a273f86eca";
        const res = await list();
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.body.candidates.map((c: any) => c.source)).toEqual(["current", "deezer"]);
        expect(res.body.failedSources).toEqual(["coverartarchive"]);
        for (const c of res.body.candidates) {
            expect(c.candidateId).toMatch(/^[a-f0-9]{32}$/);
            expect(c.previewUrl).toBe(`/api/enrichment/artwork/candidates/${c.candidateId}/preview`);
        }
        expect(JSON.stringify(res.body)).not.toMatch(/cdn\.example\.org|\/tmp|covers/);
        expect(res.body.candidates[1]).toMatchObject({ label: "Band - Record", width: 1000, height: 1000 });
    });

    it("serves a ≤600 px JPEG preview to the admin who listed it, and 404 to anyone else", async () => {
        const { body } = await list();
        const deezer = body.candidates.find((c: any) => c.source === "deezer");
        const big = await image("png", 1200, 1200);
        fetchMock.mockResolvedValue(new Response(new Uint8Array(big), { status: 200, headers: { "content-type": "image/png" } }));

        const preview = await request(app).get(deezer.previewUrl.replace("/api", ""))
            .set("Authorization", ADMIN).buffer(true).parse((res, cb) => {
                const chunks: Buffer[] = [];
                res.on("data", (c: Buffer) => chunks.push(c));
                res.on("end", () => cb(null, Buffer.concat(chunks)));
            }).expect(200);
        expect(preview.headers["content-type"]).toBe("image/jpeg");
        expect(preview.headers["cache-control"]).toBe("private, no-store");
        const meta = await sharp(preview.body as Buffer).metadata();
        expect(meta.width).toBeLessThanOrEqual(600);
        expect(fetchMock).toHaveBeenCalledWith("https://cdn.example.org/deezer-big.jpg", expect.objectContaining({ redirect: "manual" }));

        await request(app).get(deezer.previewUrl.replace("/api", "")).set("Authorization", OTHER_ADMIN).expect(404);
        await request(app).get(deezer.previewUrl.replace("/api", "")).set("Authorization", USER).expect(403);
    });

    it("select: unknown, malformed or foreign candidates are 404/400", async () => {
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: "0".repeat(32) }).expect(404);
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: "../../etc" }).expect(400);
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: "a".repeat(32), url: "https://evil.example/x.jpg" }).expect(400);

        const { body } = await list();
        const deezer = body.candidates.find((c: any) => c.source === "deezer");
        // Listed for album-1; not valid for another entity or another admin.
        db.album.set("album-2", { ...db.album.get("album-1"), id: "album-2" });
        await request(app).post("/enrichment/albums/album-2/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: deezer.candidateId }).expect(404);
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", OTHER_ADMIN)
            .send({ candidateId: deezer.candidateId }).expect(404);
        // Expired: the Redis entry is gone.
        store.clear();
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: deezer.candidateId }).expect(404);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("select: refuses a candidate whose host resolves to an internal address", async () => {
        const { body } = await list();
        const deezer = body.candidates.find((c: any) => c.source === "deezer");
        resolveDns.mockResolvedValue([{ address: "10.0.0.7", family: 4 }]);
        const res = await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: deezer.candidateId }).expect(400);
        expect(res.body.error).toMatch(/not allowed/);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("select: re-validates every redirect hop", async () => {
        const { body } = await list();
        const deezer = body.candidates.find((c: any) => c.source === "deezer");
        resolveDns.mockImplementation(async (host: string) =>
            host === "internal.example.org"
                ? [{ address: "fd00::5", family: 6 }]
                : [{ address: "93.184.216.34", family: 4 }]);
        fetchMock.mockResolvedValue(new Response(null, {
            status: 302, headers: { location: "http://internal.example.org/secret.jpg" },
        }));
        await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: deezer.candidateId }).expect(400);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
    });

    it("select: stores the full-size candidate with an optional crop", async () => {
        const { body } = await list();
        const deezer = body.candidates.find((c: any) => c.source === "deezer");
        const full = await image("jpeg", 1000, 1000);
        fetchMock.mockResolvedValue(new Response(new Uint8Array(full), { status: 200, headers: { "content-type": "image/jpeg" } }));
        const res = await request(app).post("/enrichment/albums/album-1/artwork/select").set("Authorization", ADMIN)
            .send({ candidateId: deezer.candidateId, crop: { x: 100, y: 100, width: 500, height: 500 } }).expect(200);
        expect(fetchMock).toHaveBeenCalledWith("https://cdn.example.org/deezer-xl.jpg", expect.anything());
        expect(res.body.effectiveUrl).toMatch(/^native:user\/albums\/album-1-[a-f0-9]{8}\.jpg$/);
        const meta = await sharp(userFile(res.body.effectiveUrl)).metadata();
        expect([meta.width, meta.height]).toEqual([500, 500]);
    });

    it("artist candidates include fanart, deezer and wikidata, and note failed sources", async () => {
        db.artist.get("artist-1").mbid = "9c070e4f-28c1-4b98-b371-d8514c31ba55";
        (fanartService.listArtistImages as jest.Mock).mockResolvedValue([
            { url: "https://assets.fanart.tv/fanart/music/x/artistthumb/a.jpg", kind: "artistthumb", likes: 3 },
        ]);
        (deezerService.searchArtistImages as jest.Mock).mockRejectedValue(new Error("down"));
        (wikidataService.getArtistInfo as jest.Mock).mockResolvedValue({ heroUrl: "https://upload.wikimedia.org/x.jpg" });
        const res = await request(app).get("/enrichment/artists/artist-1/artwork/candidates").set("Authorization", ADMIN).expect(200);
        expect(res.body.candidates.map((c: any) => c.source)).toEqual(["current", "fanart", "wikidata"]);
        expect(res.body.failedSources).toEqual(["deezer"]);
    });

    it("answers 404 when listing for an unknown entity", async () => {
        await request(app).get("/enrichment/artists/nope/artwork/candidates").set("Authorization", ADMIN).expect(404);
    });
});

describe("metadata editor safeguards", () => {
    it("PUT metadata accepts http(s) URLs and clears, but refuses other schemes and foreign native paths", async () => {
        const put = (kind: string, id: string, body: object) =>
            request(app).put(`/enrichment/${kind}/${id}/metadata`).set("Authorization", ADMIN).send(body);

        await put("albums", "album-1", { coverUrl: "javascript:alert(1)" }).expect(400);
        await put("albums", "album-1", { coverUrl: "native:../../etc/passwd" }).expect(400);
        await put("albums", "album-1", { coverUrl: "native:user/albums/album-2-abcdef12.jpg" }).expect(400);
        await put("albums", "album-1", { coverUrl: "https://x.example/" + "a".repeat(2050) }).expect(400);
        await put("albums", "album-1", { coverUrl: "https://x.example/a b.jpg" }).expect(400);
        await put("artists", "artist-1", { heroUrl: "data:image/png;base64,AAAA" }).expect(400);
        await put("artists", "artist-1", { heroUrl: 42 }).expect(400);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();

        await put("albums", "album-1", { coverUrl: "https://images.example.org/c.jpg" }).expect(200);
        expect(db.album.get("album-1").userCoverUrl).toBe("https://images.example.org/c.jpg");
        expect(redisClient.del).toHaveBeenCalledWith("album-cover:album-1");
        await put("albums", "album-1", { coverUrl: "" }).expect(200);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
        await put("albums", "album-1", { coverUrl: "native:user/albums/album-1-abcdef12.jpg" }).expect(200);
    });

    it("PUT metadata sending back the shown image leaves the override untouched", async () => {
        await request(app).put("/enrichment/artists/artist-1/metadata").set("Authorization", ADMIN)
            .send({ heroUrl: "native:artists/artist-1.jpg", bio: "Hello" }).expect(200);
        expect(db.artist.get("artist-1").userHeroUrl).toBeNull();
        expect(db.artist.get("artist-1").userSummary).toBe("Hello");
    });

    it("metadata reset routes are admin only and release uploaded artwork", async () => {
        await request(app).post("/enrichment/artists/artist-1/reset").set("Authorization", USER).expect(403);
        await request(app).post("/enrichment/albums/album-1/reset").set("Authorization", USER).expect(403);
        await request(app).post("/enrichment/tracks/track-1/reset").set("Authorization", USER).expect(403);
        await request(app).post("/enrichment/albums/album-1/reset").expect(401);

        const stored = await upload("albums", "album-1", await image("jpeg"), "image/jpeg").expect(200);
        await request(app).post("/enrichment/albums/album-1/reset").set("Authorization", ADMIN).expect(200);
        expect(db.album.get("album-1").userCoverUrl).toBeNull();
        expect(fs.existsSync(userFile(stored.body.effectiveUrl))).toBe(false);
    });
});
