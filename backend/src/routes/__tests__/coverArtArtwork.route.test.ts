/**
 * `/cover-art/native:<id>.jpg` (file missing on disk) and `/album-cover/:mbid`
 * go through `artwork.ts`; the latter looks up the album so Deezer can be
 * searched by artist and title. Failure and boundary paths first.
 */

jest.mock("../../utils/db", () => ({
    prisma: {
        album: {
            findUnique: jest.fn(),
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

jest.mock("../../utils/systemSettings", () => ({
    getSystemSettings: jest.fn().mockResolvedValue({}),
}));

jest.mock("../../utils/ssrf", () => ({
    validateUrlForFetch: jest.fn().mockResolvedValue(null),
}));

jest.mock("../../utils/colorExtractor", () => ({
    extractColorsFromImage: jest.fn().mockResolvedValue(null),
}));

jest.mock("../../config", () => ({
    config: { music: { transcodeCachePath: "/tmp/kima-test-cache/transcodes" } },
    USER_AGENT: "Kima/test",
}));

const mockFindAlbumArtwork = jest.fn();
jest.mock("../../services/artwork", () => ({
    findAlbumArtwork: (...a: unknown[]) => mockFindAlbumArtwork(...a),
}));

import express from "express";
import request from "supertest";
import fs from "fs";
import libraryCoverArtRoutes from "../library/coverArt";
import { prisma } from "../../utils/db";
import { redisClient } from "../../utils/redis";

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use("/library", libraryCoverArtRoutes);
    return app;
}

const FOUND = "https://e-cdns-images.dzcdn.net/images/cover/abc/500x500.jpg";

describe("the cover-art route asks every source", () => {
    let existsSpy: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        mockFindAlbumArtwork.mockResolvedValue(null);
        // The stored file is gone from disk -- the case that sends this route
        // looking for a replacement in the first place.
        existsSpy = jest.spyOn(fs, "existsSync").mockReturnValue(false);
    });

    afterEach(() => existsSpy.mockRestore());

    describe("GET /cover-art/:id when the stored file has gone", () => {
        it("gives up honestly when no source has a replacement", async () => {
            (prisma.album.findUnique as jest.Mock).mockResolvedValue({
                id: "a1",
                title: "Age Of Aquarius",
                rgMbid: "rg-1",
                artist: { name: "Perturbator" },
            });

            const res = await request(makeApp()).get(
                "/library/cover-art/" + encodeURIComponent("native:a1.jpg"),
            );

            expect(res.status).toBe(404);
        });

        it("asks with the release-group id as well as the name, not Deezer alone", async () => {
            (prisma.album.findUnique as jest.Mock).mockResolvedValue({
                id: "a1",
                title: "Age Of Aquarius",
                rgMbid: "rg-1",
                artist: { name: "Perturbator" },
            });
            mockFindAlbumArtwork.mockResolvedValue({ url: FOUND, source: "deezer" });

            await request(makeApp()).get(
                "/library/cover-art/" + encodeURIComponent("native:a1.jpg"),
            );

            expect(mockFindAlbumArtwork).toHaveBeenCalledWith({
                rgMbid: "rg-1",
                artistName: "Perturbator",
                albumTitle: "Age Of Aquarius",
            });
        });

        it("remembers the replacement against the album and sends the reader there", async () => {
            (prisma.album.findUnique as jest.Mock).mockResolvedValue({
                id: "a1",
                title: "Age Of Aquarius",
                rgMbid: "rg-1",
                artist: { name: "Perturbator" },
            });
            mockFindAlbumArtwork.mockResolvedValue({ url: FOUND, source: "deezer" });

            const res = await request(makeApp()).get(
                "/library/cover-art/" + encodeURIComponent("native:a1.jpg"),
            );

            expect(res.status).toBe(302);
            expect(res.headers.location).toBe(FOUND);
            expect(prisma.album.update).toHaveBeenCalledWith(
                expect.objectContaining({ data: { coverUrl: FOUND } }),
            );
        });
    });

    describe("GET /album-cover/:mbid", () => {
        it("still looks up an album whose id this app invented", async () => {
            (prisma.album.findFirst as jest.Mock).mockResolvedValue({
                title: "Reliance",
                artist: { name: "Soen" },
            });
            mockFindAlbumArtwork.mockResolvedValue({ url: FOUND, source: "deezer" });

            const res = await request(makeApp()).get("/library/album-cover/temp-9");

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ coverUrl: FOUND });
        });

        it("looks the album up so the sources can search Deezer by name", async () => {
            // Given only an MBID, the sources can ask the Cover Art Archive and
            // nothing else; the album's name lets them search Deezer too.
            (prisma.album.findFirst as jest.Mock).mockResolvedValue({
                title: "Age Of Aquarius",
                artist: { name: "Perturbator" },
            });

            await request(makeApp()).get("/library/album-cover/rg-1");

            expect(mockFindAlbumArtwork).toHaveBeenCalledWith({
                rgMbid: "rg-1",
                artistName: "Perturbator",
                albumTitle: "Age Of Aquarius",
            });
        });

        // Give busy CI hosts room to schedule the mocked HTTP handler;
        // keep the route result and source-selection assertions intact.
        it("still asks for an album the library does not have a row for", async () => {
            (prisma.album.findFirst as jest.Mock).mockResolvedValue(null);
            mockFindAlbumArtwork.mockResolvedValue({ url: FOUND, source: "coverartarchive" });

            const res = await request(makeApp()).get("/library/album-cover/rg-1");

            expect(mockFindAlbumArtwork).toHaveBeenCalledWith({
                rgMbid: "rg-1",
                artistName: "",
                albumTitle: "",
            });
            expect(res.status).toBe(200);
        }, 15_000);

        it("says so plainly when nobody has it", async () => {
            (prisma.album.findFirst as jest.Mock).mockResolvedValue({
                title: "Age Of Aquarius",
                artist: { name: "Perturbator" },
            });

            const res = await request(makeApp()).get("/library/album-cover/rg-1");

            expect(res.status).toBe(204);
        });

        it("hands back what any source found", async () => {
            (prisma.album.findFirst as jest.Mock).mockResolvedValue({
                title: "Age Of Aquarius",
                artist: { name: "Perturbator" },
            });
            mockFindAlbumArtwork.mockResolvedValue({ url: FOUND, source: "fanart" });

            const res = await request(makeApp()).get("/library/album-cover/rg-1");

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ coverUrl: FOUND });
        });
    });
});


describe("authenticated cover artwork cache policy", () => {
    const url = "/library/cover-art?url=" + encodeURIComponent(
        "https://cdn.example.invalid/cover.jpg",
    );
    const cachedImage = JSON.stringify({
        etag: "known-image-etag",
        contentType: "image/jpeg",
        // The bytes decide the type that is served, so these begin as a JPEG does.
        data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("synthetic-cover-content")]).toString("base64"),
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("does not expose a token-independent public cache of artist/album artwork", async () => {
        (redisClient.get as jest.Mock).mockResolvedValueOnce(cachedImage);
        const res = await request(makeApp()).get(url);
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-cache");
        expect(res.headers.vary).toContain("Authorization");
        expect(res.headers.vary).toContain("Cookie");
        expect(res.headers.etag).toBe("known-image-etag");
    });

    it("revalidates cached artwork on 304 rather than granting a public immutable cache", async () => {
        (redisClient.get as jest.Mock).mockResolvedValueOnce(cachedImage);
        const res = await request(makeApp()).get(url).set("If-None-Match", "known-image-etag");
        expect(res.status).toBe(304);
        expect(res.headers["cache-control"]).toBe("private, no-cache");
        expect(res.headers.vary).toContain("Authorization");
        expect(res.headers.vary).toContain("Cookie");
    });

    it("marks unauthorized or failed cover requests as non-public too", async () => {
        const res = await request(makeApp()).get("/library/cover-art");
        expect(res.status).toBe(400);
        expect(res.headers["cache-control"]).toBe("private, no-cache");
    });
});


describe("cover bytes that are not an image", () => {
    const url = "/library/cover-art?url=" + encodeURIComponent("https://cdn.example.invalid/cover.svg");

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("refuses a cached entry whose bytes are an SVG, whatever type was stored with it", async () => {
        (redisClient.get as jest.Mock).mockResolvedValueOnce(JSON.stringify({
            etag: "svg-etag",
            contentType: "image/svg+xml",
            data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64"),
        }));
        const res = await request(makeApp()).get(url);
        expect(res.status).toBe(415);
        expect(res.headers["content-type"]).not.toContain("svg");
    });

    it("sends served covers with a policy that runs nothing when opened as a page", async () => {
        (redisClient.get as jest.Mock).mockResolvedValueOnce(JSON.stringify({
            etag: "jpeg-etag",
            contentType: "text/html",
            data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("x")]).toString("base64"),
        }));
        const res = await request(makeApp()).get(url);
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toContain("image/jpeg");
        expect(res.headers["content-security-policy"]).toContain("sandbox");
    });
});
