/**
 * Artwork Studio helpers and the local (embedded / folder) candidate sources.
 * Music files are only read; the tests check they are left byte-identical.
 */
jest.mock("../../config", () => {
    const path = require("path");
    const os = require("os");
    const root = path.join(os.tmpdir(), `kima-artwork-local-${process.pid}`);
    return {
        config: {
            music: { transcodeCachePath: path.join(root, "transcode"), musicPath: path.join(root, "music") },
        },
        USER_AGENT: "Kima/test",
    };
});
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../utils/redis", () => {
    const store = new Map<string, string>();
    return {
        redisClient: {
            store,
            get: jest.fn(async (key: string) => store.get(key) ?? null),
            del: jest.fn(async () => 1),
            multi: jest.fn(() => {
                const queued: Array<[string, string]> = [];
                const tx = {
                    setex: (key: string, _ttl: number, value: string) => { queued.push([key, value]); return tx; },
                    exec: async () => { queued.forEach(([k, v]) => store.set(k, v)); return []; },
                };
                return tx;
            }),
        },
    };
});
jest.mock("../rateLimiter", () => ({ INTERACTIVE_PRIORITY: 10, rateLimiter: { execute: (_s: string, fn: () => unknown) => fn() } }));
jest.mock("../coverArt", () => ({ coverArtService: { listReleaseGroupImages: jest.fn(async () => []) } }));
jest.mock("../fanart", () => ({ fanartService: { listAlbumImages: jest.fn(async () => []), listArtistImages: jest.fn(async () => []) } }));
jest.mock("../deezer", () => ({ deezerService: { searchAlbumCovers: jest.fn(async () => []), searchArtistImages: jest.fn(async () => []) } }));
jest.mock("../wikidata", () => ({ wikidataService: { getArtistInfo: jest.fn(async () => ({})) } }));
jest.mock("../../utils/db", () => ({
    prisma: {
        album: { findUnique: jest.fn() },
        artist: { findUnique: jest.fn() },
        track: { findMany: jest.fn(), findUnique: jest.fn() },
    },
}));

import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { parseFile } from "music-metadata";
import { prisma } from "../../utils/db";
import {
    ArtworkError,
    isOwnUserArtwork,
    listCandidates,
    parseCropQuery,
    previewCandidate,
    renderUserArtwork,
    validateCrop,
} from "../artworkStudio";

const ROOT = path.join(os.tmpdir(), `kima-artwork-local-${process.pid}`);
const MUSIC = path.join(ROOT, "music");
const ARTIST_DIR = path.join(MUSIC, "The Band");
const ALBUM_DIR = path.join(ARTIST_DIR, "Record");
const TRACK = path.join(ALBUM_DIR, "01.flac");

const solid = (width: number, height: number, background: string) =>
    sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();
const digest = (file: string) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

describe("crop helpers", () => {
    it("parses x,y,w,h query values strictly", () => {
        expect(parseCropQuery({})).toBeUndefined();
        expect(parseCropQuery({ x: "1", y: "2", w: "300", h: "400" })).toEqual({ x: 1, y: 2, width: 300, height: 400 });
        expect(() => parseCropQuery({ x: "1" })).toThrow(ArtworkError);
        expect(() => parseCropQuery({ x: "1", y: "2", w: "3e2", h: "400" })).toThrow(ArtworkError);
        expect(() => parseCropQuery({ x: "-1", y: "2", w: "300", h: "400" })).toThrow(ArtworkError);
        expect(() => parseCropQuery({ x: ["1"], y: "2", w: "300", h: "400" })).toThrow(ArtworkError);
    });

    it("validates bounds and the 200 px minimum", () => {
        expect(() => validateCrop({ x: 0, y: 0, width: 200, height: 200 }, 200, 200)).not.toThrow();
        expect(() => validateCrop({ x: 1, y: 0, width: 200, height: 200 }, 200, 200)).toThrow(/outside/);
        expect(() => validateCrop({ x: 0, y: 0, width: 199, height: 300 }, 400, 400)).toThrow(/at least/);
        expect(() => validateCrop({ x: 0.5, y: 0, width: 300, height: 300 }, 400, 400)).toThrow(/whole/);
    });

    it("recognises only this feature's files for this entity", () => {
        expect(isOwnUserArtwork("album", "a1", "native:user/albums/a1-0123abcd.jpg")).toBe(true);
        expect(isOwnUserArtwork("artist", "a1", "native:user/albums/a1-0123abcd.jpg")).toBe(false);
        expect(isOwnUserArtwork("album", "a2", "native:user/albums/a1-0123abcd.jpg")).toBe(false);
        expect(isOwnUserArtwork("album", "a1", "native:user/albums/../a1-0123abcd.jpg")).toBe(false);
        expect(isOwnUserArtwork("album", "a1", "native:albums/a1.jpg")).toBe(false);
    });
});

describe("renderUserArtwork", () => {
    it("crops in EXIF-oriented pixels and strips metadata", async () => {
        // Stored 400x200 (left red, right blue), displayed rotated to 200x400 (red on top).
        const blue = await solid(200, 200, "blue");
        const stored = await sharp(await solid(400, 200, "red"))
            .composite([{ input: blue, left: 200, top: 0 }])
            .jpeg()
            .withMetadata({ orientation: 6 })
            .toBuffer();
        const out = await renderUserArtwork("artist", stored, { x: 0, y: 200, width: 200, height: 200 });
        const meta = await sharp(out).metadata();
        expect([meta.width, meta.height, meta.orientation, meta.exif]).toEqual([200, 200, undefined, undefined]);
        const { data } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
        expect(data[2]).toBeGreaterThan(200); // blue: the displayed bottom half
        expect(data[0]).toBeLessThan(60);
    });

    it("refuses oversized pixel counts and bytes", async () => {
        const huge = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: "black" } })
            .jpeg({ quality: 10 }).toBuffer();
        await expect(renderUserArtwork("album", huge)).rejects.toMatchObject({ status: 413 });
        await expect(renderUserArtwork("album", await solid(300, 300, "red"), undefined, 100)).rejects.toMatchObject({ status: 413 });
    });
});

describe("local candidates", () => {
    beforeAll(async () => {
        fs.mkdirSync(ALBUM_DIR, { recursive: true });
        fs.mkdirSync(path.join(ROOT, "covers"), { recursive: true });
        fs.writeFileSync(TRACK, "not really flac");
        await sharp(await solid(500, 500, "green")).toFile(path.join(ALBUM_DIR, "cover.jpg"));
        await sharp(await solid(600, 400, "yellow")).toFile(path.join(ARTIST_DIR, "folder.jpg"));
        await sharp(await solid(300, 300, "purple")).png().toFile(path.join(ALBUM_DIR, "back.png"));
        const secret = path.join(ROOT, "secret.jpg");
        await sharp(await solid(300, 300, "white")).toFile(secret);
        fs.symlinkSync(secret, path.join(ALBUM_DIR, "folder.jpg"));
        fs.symlinkSync(secret, path.join(ARTIST_DIR, "artist.jpg"));
    });
    afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

    beforeEach(async () => {
        (prisma.album.findUnique as jest.Mock).mockResolvedValue({
            title: "Record", rgMbid: "temp-1", coverUrl: null, userCoverUrl: null,
            artist: { name: "The Band" }, tracks: [{ id: "t1", filePath: "The Band/Record/01.flac" }],
        });
        (prisma.artist.findUnique as jest.Mock).mockResolvedValue({
            name: "The Band", mbid: null, heroUrl: null, userHeroUrl: null,
        });
        (prisma.track.findMany as jest.Mock).mockResolvedValue([{ id: "t1", filePath: "The Band/Record/01.flac" }]);
        (prisma.track.findUnique as jest.Mock).mockResolvedValue({ filePath: "The Band/Record/01.flac" });
        const front = await solid(700, 700, "red");
        const back = await solid(500, 400, "blue");
        (parseFile as jest.Mock).mockResolvedValue({
            format: {},
            common: { picture: [{ format: "image/jpeg", type: "Cover (front)", data: front }, { format: "image/jpeg", type: "Cover (back)", data: back }] },
        });
    });

    it("offers every embedded picture and the named folder images, never symlinks or paths", async () => {
        const before = digest(TRACK);
        const { candidates, failedSources } = await listCandidates("admin-1", "album", "album-1");
        expect(failedSources).toEqual([]);
        expect(candidates.map((c) => [c.source, c.label, c.width, c.height])).toEqual([
            ["embedded", "Cover (front)", 700, 700],
            ["embedded", "Cover (back)", 500, 400],
            ["folder", "cover.jpg", 500, 500],
        ]);
        expect(JSON.stringify(candidates)).not.toContain(ROOT);
        expect(digest(TRACK)).toBe(before);

        const preview = await previewCandidate("admin-1", candidates[0].candidateId);
        const meta = await sharp(preview).metadata();
        expect([meta.format, meta.width]).toEqual(["jpeg", 600]);
        const folder = await previewCandidate("admin-1", candidates[2].candidateId);
        expect((await sharp(folder).metadata()).width).toBe(500);
        await expect(previewCandidate("admin-2", candidates[0].candidateId)).rejects.toMatchObject({ status: 404 });
    });

    it("refuses an embedded picture that changed since it was listed", async () => {
        const { candidates } = await listCandidates("admin-1", "album", "album-1");
        (parseFile as jest.Mock).mockResolvedValue({ format: {}, common: { picture: [{ data: await solid(700, 700, "black") }] } });
        await expect(previewCandidate("admin-1", candidates[0].candidateId)).rejects.toMatchObject({ status: 404 });
    });

    it("accepts folder.jpg as an artist portrait only in the artist's own folder", async () => {
        const { candidates } = await listCandidates("admin-1", "artist", "artist-1");
        expect(candidates.map((c) => [c.source, c.label])).toEqual([["folder", "folder.jpg"]]);
    });
});
