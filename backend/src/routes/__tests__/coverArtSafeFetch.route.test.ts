/**
 * The cover-art routes fetch addresses a user hands them. A real HTTP server on
 * loopback plays both a "public" image host and an internal service; only
 * URLs under `/public` are let through the SSRF check (the rest of the check
 * is the real one, which refuses loopback), so a redirect from a public URL to
 * the internal one must be refused at the hop, before the secret is read.
 *
 * Native covers are served from a temporary covers folder to check the
 * Content-Type, the cache headers and the missing-file recovery.
 */
import http from "http";
import type { AddressInfo } from "net";

const mockAllowed: { prefix: string } = { prefix: "http://127.0.0.1:0/public/" };
jest.mock("../../utils/ssrf", () => {
    const actual = jest.requireActual("../../utils/ssrf");
    return {
        ...actual,
        validateUrlForFetch: jest.fn(async (url: string) =>
            url.startsWith(mockAllowed.prefix) ? null : actual.validateUrlForFetch(url),
        ),
    };
});

jest.mock("../../utils/db", () => ({
    prisma: {
        album: {
            findUnique: jest.fn().mockResolvedValue(null),
            findFirst: jest.fn(),
            update: jest.fn().mockResolvedValue({}),
        },
    },
}));

jest.mock("../../utils/logger", () => ({
    logger: { warn: jest.fn(), debug: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

jest.mock("../../middleware/rateLimiter", () => ({
    imageLimiter: (_req: any, _res: any, next: any) => next(),
    apiLimiter: (_req: any, _res: any, next: any) => next(),
}));

jest.mock("../../utils/redis", () => ({
    redisClient: {
        get: jest.fn().mockResolvedValue(null),
        setex: jest.fn().mockResolvedValue("OK"),
    },
}));

const mockSettings: { value: Record<string, string> | null } = { value: null };
jest.mock("../../utils/systemSettings", () => ({
    getSystemSettings: jest.fn(async () => mockSettings.value),
}));

jest.mock("../../services/artwork", () => ({
    findAlbumArtwork: jest.fn().mockResolvedValue(null),
}));

jest.mock("../../config", () => {
    const p = require("path");
    const o = require("os");
    return {
        config: {
            music: {
                transcodeCachePath: p.join(o.tmpdir(), `kima-cover-safe-${process.pid}`, "transcodes"),
            },
        },
        USER_AGENT: "Kima/test",
    };
});

import express from "express";
import request from "supertest";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import libraryCoverArtRoutes from "../library/coverArt";
import { prisma } from "../../utils/db";
import { redisClient } from "../../utils/redis";
import { config } from "../../config";

const SECRET = "internal-secret-do-not-leak";
const COVERS = path.resolve(config.music.transcodeCachePath, "../covers");

function makeApp() {
    const app = express();
    app.use("/library", libraryCoverArtRoutes);
    return app;
}

let server: http.Server;
let base: string;
let otherServer: http.Server;
let otherBase: string;
const hits: Record<string, number> = {};
const seenAuth: Array<string | undefined> = [];
let png: Buffer;
let bigPng: Buffer;

function hit(name: string) {
    hits[name] = (hits[name] ?? 0) + 1;
}

beforeAll(async () => {
    png = await sharp({
        create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 10, b: 10 } },
    }).png().toBuffer();
    bigPng = await sharp({
        create: { width: 400, height: 400, channels: 3, background: { r: 10, g: 200, b: 10 } },
    }).png().toBuffer();

    // A second origin, for redirects that leave the trusted Audiobookshelf.
    otherServer = http.createServer((req, res) => {
        hit("other");
        seenAuth.push(req.headers.authorization);
        res.writeHead(200, { "Content-Type": "image/png" });
        res.end(png);
    });
    await new Promise<void>((resolve) => otherServer.listen(0, "127.0.0.1", resolve));
    otherBase = `http://127.0.0.1:${(otherServer.address() as AddressInfo).port}`;

    server = http.createServer((req, res) => {
        const url = req.url ?? "";
        if (url === "/secret") {
            hit("secret");
            res.writeHead(200, { "Content-Type": "image/png" });
            res.end(SECRET);
        } else if (url === "/public/to-secret") {
            res.writeHead(302, { Location: `${base}/secret` });
            res.end();
        } else if (url === "/public/to-public") {
            res.writeHead(302, { Location: `${base}/public/cover.png` });
            res.end();
        } else if (url === "/public/cover.png") {
            res.writeHead(200, { "Content-Type": "image/png" });
            res.end(png);
        } else if (url === "/public/big.png") {
            res.writeHead(200, { "Content-Type": "image/png" });
            res.end(bigPng);
        } else if (url === "/public/huge") {
            // No Content-Length: the cap has to hold while reading.
            hit("huge");
            res.writeHead(200, { "Content-Type": "image/jpeg" });
            const chunk = Buffer.alloc(1024 * 1024, 0xab);
            let sent = 0;
            const pump = () => {
                while (sent < 20) {
                    sent++;
                    if (!res.write(chunk)) return res.once("drain", pump);
                }
                res.end();
            };
            res.on("error", () => undefined);
            pump();
        } else if (url === "/public/missing") {
            res.writeHead(404);
            res.end();
        } else if (url.startsWith("/api/items/ok/cover")) {
            seenAuth.push(req.headers.authorization);
            res.writeHead(200, { "Content-Type": "image/png" });
            res.end(png);
        } else if (url.startsWith("/api/items/away/cover")) {
            res.writeHead(302, { Location: `${otherBase}/cover` });
            res.end();
        } else {
            res.writeHead(404);
            res.end();
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    mockAllowed.prefix = `${base}/public/`;
});

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => otherServer.close(resolve));
    fs.rmSync(path.dirname(config.music.transcodeCachePath), { recursive: true, force: true });
});

beforeEach(() => {
    for (const key of Object.keys(hits)) delete hits[key];
    seenAuth.length = 0;
    mockSettings.value = null;
    (redisClient.get as jest.Mock).mockResolvedValue(null);
});

const coverUrl = (url: string, size?: number) =>
    `/library/cover-art?url=${encodeURIComponent(url)}${size ? `&size=${size}` : ""}`;

describe("remote cover fetches check every redirect hop", () => {
    it("refuses a public URL that redirects to an internal address", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/to-secret`));
        expect(res.status).toBe(400);
        expect(JSON.stringify(res.body)).not.toContain(SECRET);
        expect(hits.secret).toBeUndefined();
        expect(redisClient.setex).not.toHaveBeenCalled();
    });

    it("refuses the same redirect through the /cover-art/:id form", async () => {
        const res = await request(makeApp()).get(
            `/library/cover-art/${encodeURIComponent(`${base}/public/to-secret`)}`,
        );
        expect(res.status).toBe(400);
        expect(hits.secret).toBeUndefined();
    });

    it("refuses the redirect for colour extraction too", async () => {
        const res = await request(makeApp()).get(
            `/library/cover-art-colors?url=${encodeURIComponent(`${base}/public/to-secret`)}`,
        );
        expect(res.status).toBe(400);
        expect(hits.secret).toBeUndefined();
    });

    it("still follows a redirect between public addresses", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/to-public`));
        expect(res.status).toBe(200);
        expect(Buffer.compare(res.body, png)).toBe(0);
    });

    it("refuses an oversized body instead of buffering and caching it", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/huge`));
        expect(res.status).toBe(404);
        expect(hits.huge).toBe(1);
        expect(redisClient.setex).not.toHaveBeenCalled();
    });

    it("remembers an upstream 404 only briefly", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/missing`));
        expect(res.status).toBe(404);
        const [, ttl, body] = (redisClient.setex as jest.Mock).mock.calls[0];
        expect(JSON.parse(body)).toEqual({ notFound: true });
        expect(ttl).toBeLessThanOrEqual(60 * 60);
    });
});

describe("remote cover Content-Type follows the bytes served", () => {
    it("serves an unresized PNG as image/png", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/cover.png`));
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("image/png");
    });

    it("serves and caches a resized cover as image/jpeg, not the upstream type", async () => {
        const res = await request(makeApp()).get(coverUrl(`${base}/public/big.png`, 100));
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("image/jpeg");
        expect((await sharp(res.body).metadata()).format).toBe("jpeg");
        const cached = JSON.parse((redisClient.setex as jest.Mock).mock.calls[0][2]);
        expect(cached.contentType).toBe("image/jpeg");
    });
});

describe("audiobook covers from the configured Audiobookshelf", () => {
    it("fetches from a LAN Audiobookshelf with the API key", async () => {
        mockSettings.value = { audiobookshelfUrl: base, audiobookshelfApiKey: "abs-key" };
        const res = await request(makeApp()).get(
            coverUrl(`audiobook__items/ok/cover`),
        );
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("image/png");
        expect(seenAuth).toEqual(["Bearer abs-key"]);
    });

    it("refuses a redirect away from Audiobookshelf to an internal address", async () => {
        mockSettings.value = { audiobookshelfUrl: base, audiobookshelfApiKey: "abs-key" };
        const res = await request(makeApp()).get(
            coverUrl(`audiobook__items/away/cover`),
        );
        expect(res.status).toBe(404);
        expect(hits.other).toBeUndefined();
    });
});

describe("native covers", () => {
    beforeAll(() => {
        fs.mkdirSync(path.join(COVERS, "albums"), { recursive: true });
        fs.mkdirSync(path.join(COVERS, "user", "albums"), { recursive: true });
    });

    it("labels PNG bytes in a .jpg file as image/png", async () => {
        fs.writeFileSync(path.join(COVERS, "albums", "png-inside.jpg"), png);
        const res = await request(makeApp()).get(
            `/library/cover-art/${encodeURIComponent("native:albums/png-inside.jpg")}`,
        );
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("image/png");
        expect(res.headers["cache-control"]).toBe("private, no-cache");
    });

    it("serves a resized variant as JPEG with an ETag tied to the original's version", async () => {
        const original = path.join(COVERS, "albums", "versioned.jpg");
        fs.writeFileSync(original, await sharp(bigPng).jpeg().toBuffer());
        const url = `/library/cover-art/${encodeURIComponent("native:albums/versioned.jpg")}?size=100`;

        const first = await request(makeApp()).get(url);
        expect(first.status).toBe(200);
        expect(first.headers["content-type"]).toBe("image/jpeg");
        expect(first.headers.etag).toMatch(/^W\/".+-100"$/);

        const again = await request(makeApp()).get(url).set("If-None-Match", first.headers.etag);
        expect(again.status).toBe(304);

        // Replace the original in place, as enrichment does, a little later.
        const replacement = await sharp({
            create: { width: 300, height: 300, channels: 3, background: { r: 0, g: 0, b: 250 } },
        }).jpeg().toBuffer();
        fs.writeFileSync(original, replacement);
        const later = new Date(Date.now() + 5000);
        fs.utimesSync(original, later, later);

        const after = await request(makeApp()).get(url).set("If-None-Match", first.headers.etag);
        expect(after.status).toBe(200);
        expect(after.headers.etag).not.toBe(first.headers.etag);
        const { dominant } = await sharp(after.body).stats();
        expect(dominant.b).toBeGreaterThan(200);
    });

    it("lets the browser keep an Artwork Studio cover, whose name changes with its content", async () => {
        fs.writeFileSync(path.join(COVERS, "user", "albums", "alb1-0123abcd.jpg"), await sharp(png).jpeg().toBuffer());
        const res = await request(makeApp()).get(
            `/library/cover-art/${encodeURIComponent("native:user/albums/alb1-0123abcd.jpg")}?size=32`,
        );
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, max-age=86400");
        expect(res.headers["cache-control"]).not.toContain("public");
    });

    it("recovers a missing file by the album id, not by 'albums/<id>'", async () => {
        const res = await request(makeApp()).get(
            `/library/cover-art/${encodeURIComponent("native:albums/gone-album.jpg")}`,
        );
        expect(res.status).toBe(404);
        expect(prisma.album.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: "gone-album" } }),
        );
    });
});
