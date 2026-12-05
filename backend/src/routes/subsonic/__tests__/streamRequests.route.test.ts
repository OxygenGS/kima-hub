/**
 * stream.view / getTranscodeStream / getCoverArt: maxBitRate and format choose
 * what is served, podcast episodes stream by their streamId, a missing ffmpeg
 * falls back to the original, and cover art honours `size`.
 * Prisma and the streaming service are mocked.
 */
jest.mock("../../../utils/db", () => ({
    prisma: {
        track: { findUnique: jest.fn() },
        podcastEpisode: { findFirst: jest.fn() },
        podcast: { findUnique: jest.fn() },
        album: { findUnique: jest.fn() },
        artist: { findUnique: jest.fn() },
    },
}));
jest.mock("../../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../../services/liveListening", () => ({
    publicUserId: jest.fn(), getLiveState: jest.fn(), reportLive: jest.fn(),
}));
jest.mock("../../library/trackPath", () => ({
    resolveExistingMusicFile: jest.fn(async (p: string) => `/music/${p}`),
}));
const mockGetStreamFilePath = jest.fn();
const mockStreamFile = jest.fn(async (_req: any, res: any, _file?: string, _mime?: string) => { res.status(200).end("audio"); });
jest.mock("../../../services/audioStreaming", () => ({
    getAudioStreamingService: () => ({
        getStreamFilePath: (...a: unknown[]) => mockGetStreamFilePath(...a),
        streamFileWithRangeSupport: (...a: unknown[]) => (mockStreamFile as any)(...a),
    }),
}));
const mockCachedPodcast = jest.fn();
jest.mock("../../../services/podcastDownload", () => ({
    getCachedFilePath: (...a: unknown[]) => mockCachedPodcast(...a),
}));
const mockLocalImage = jest.fn();
jest.mock("../../../services/imageStorage", () => ({
    getLocalImagePathAsync: (...a: unknown[]) => mockLocalImage(...a),
}));
const mockVariant = jest.fn();
jest.mock("../../../services/nativeCoverVariants", () => ({
    getOrCreateNativeCoverVariant: (...a: unknown[]) => mockVariant(...a),
}));

import fs from "fs";
import os from "os";
import path from "path";
import express from "express";
import request from "supertest";
import { prisma } from "../../../utils/db";
import { playbackRouter, resolveStreamRequest } from "../playback";
import { bitrateToQuality } from "../mappers";
import { AppError, ErrorCategory, ErrorCode } from "../../../utils/errors";

const app = express();
app.use((req: any, _res, next) => {
    req.user = { id: "u1", username: "tester", role: "user" };
    next();
});
app.use("/rest", playbackRouter);

const flac = { id: "t1", filePath: "a/song.flac", mime: "FLAC", fileModified: new Date(0) };

beforeEach(() => {
    jest.clearAllMocks();
    (prisma.track.findUnique as jest.Mock).mockResolvedValue(flac);
    (prisma.podcastEpisode.findFirst as jest.Mock).mockResolvedValue(null);
    mockGetStreamFilePath.mockResolvedValue({ filePath: "/x", mimeType: "audio/mpeg" });
    mockCachedPodcast.mockResolvedValue(null);
});

describe("bitrateToQuality stays within the cap", () => {
    it.each([
        [undefined, "original"], ["0", "original"], ["320", "high"], ["1000", "high"],
        ["256", "medium"], ["192", "medium"], ["160", "low"], ["128", "low"], ["64", "low"],
    ])("maxBitRate=%p -> %p", (raw, quality) => {
        expect(bitrateToQuality(raw as string | undefined)).toBe(quality);
    });
});

describe("resolveStreamRequest", () => {
    it("plays a requested format the source already is", () => {
        expect(resolveStreamRequest("x.flac", "FLAC", { quality: "original", format: "flac" }))
            .toEqual({ quality: "original", requireMp3: false });
    });
    it("transcodes to MP3 when the client asks for a format the source is not", () => {
        expect(resolveStreamRequest("x.flac", "FLAC", { quality: "original", format: "mp3" }))
            .toEqual({ quality: "high", requireMp3: true });
        expect(resolveStreamRequest("x.flac", "FLAC", { quality: "low", format: "opus" }))
            .toEqual({ quality: "low", requireMp3: true });
    });
    it("ignores raw", () => {
        expect(resolveStreamRequest("x.flac", "FLAC", { quality: "original", format: "raw" }))
            .toEqual({ quality: "original", requireMp3: false });
    });
});

describe("stream.view", () => {
    it("transcodes a FLAC to MP3 for format=mp3 with no maxBitRate", async () => {
        await request(app).get("/rest/stream.view?id=t1&format=mp3").expect(200);
        expect(mockGetStreamFilePath).toHaveBeenCalledWith("t1", "high", flac.fileModified, "/music/a/song.flac", 0, { requireMp3: true });
    });

    it("keeps within maxBitRate=256", async () => {
        await request(app).get("/rest/stream.view?id=t1&maxBitRate=256").expect(200);
        expect(mockGetStreamFilePath.mock.calls[0][1]).toBe("medium");
    });

    it("falls back to the original file when ffmpeg is missing", async () => {
        mockGetStreamFilePath
            .mockRejectedValueOnce(new AppError(ErrorCode.FFMPEG_NOT_FOUND, ErrorCategory.FATAL, "no ffmpeg"))
            .mockResolvedValueOnce({ filePath: "/music/a/song.flac", mimeType: "audio/flac" });
        await request(app).get("/rest/stream.view?id=t1&maxBitRate=128").expect(200);
        expect(mockGetStreamFilePath.mock.calls[1][1]).toBe("original");
        expect(mockStreamFile.mock.calls[0][2]).toBe("/music/a/song.flac");
    });

    it("streams a podcast episode by its streamId (redirect when not downloaded)", async () => {
        (prisma.track.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.podcastEpisode.findFirst as jest.Mock).mockResolvedValue({ id: "ep1", audioUrl: "https://feed.example/ep1.mp3", mimeType: "audio/mpeg" });
        const res = await request(app).get("/rest/stream.view?id=ep1");
        expect(res.status).toBe(302);
        expect(res.headers.location).toBe("https://feed.example/ep1.mp3");
        expect(prisma.podcastEpisode.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: "ep1", podcast: { subscriptions: { some: { userId: "u1" } } } },
        }));
    });

    it("streams a downloaded podcast episode from disk", async () => {
        (prisma.track.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.podcastEpisode.findFirst as jest.Mock).mockResolvedValue({ id: "ep1", audioUrl: "https://feed.example/ep1.mp3", mimeType: "audio/mpeg" });
        mockCachedPodcast.mockResolvedValue("/cache/ep1.mp3");
        await request(app).get("/rest/stream.view?id=ep1").expect(200);
        expect(mockStreamFile.mock.calls[0][2]).toBe("/cache/ep1.mp3");
    });

    it("still answers not found for an unknown id", async () => {
        (prisma.track.findUnique as jest.Mock).mockResolvedValue(null);
        const res = await request(app).get("/rest/stream.view?id=nope&f=json");
        expect(res.body["subsonic-response"].error.code).toBe(70);
    });
});

describe("getTranscodeStream", () => {
    it("applies the transcodeParams getTranscodeDecision handed out", async () => {
        await request(app).get("/rest/getTranscodeStream.view?mediaId=t1&mediaType=song&transcodeParams=format%3Dmp3").expect(200);
        expect(mockGetStreamFilePath.mock.calls[0][5]).toEqual({ requireMp3: true });
    });
});

describe("getCoverArt", () => {
    let dir: string;
    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "kima-cover-"));
        fs.writeFileSync(path.join(dir, "orig.jpg"), "original");
        fs.writeFileSync(path.join(dir, "orig_w300.jpg"), "small");
    });
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

    it("serves a resized copy for `size`", async () => {
        (prisma.album.findUnique as jest.Mock).mockResolvedValue({ coverUrl: "native:albums/orig.jpg", userCoverUrl: null });
        mockLocalImage.mockResolvedValue(path.join(dir, "orig.jpg"));
        mockVariant.mockResolvedValue(path.join(dir, "orig_w300.jpg"));
        const res = await request(app).get("/rest/getCoverArt.view?id=al-1&size=300").buffer(true).parse((r, cb) => {
            let d = ""; r.on("data", (c: Buffer) => (d += c)); r.on("end", () => cb(null, d));
        });
        expect(res.status).toBe(200);
        expect(res.body).toBe("small");
        expect(mockVariant).toHaveBeenCalledWith(path.join(dir, "orig.jpg"), 300);
    });

    it("refuses a native path outside the covers directory", async () => {
        (prisma.album.findUnique as jest.Mock).mockResolvedValue({ coverUrl: "native:../../etc/passwd", userCoverUrl: null });
        mockLocalImage.mockResolvedValue(null);
        const res = await request(app).get("/rest/getCoverArt.view?id=al-1&f=json");
        expect(res.body["subsonic-response"].error.code).toBe(70);
    });

    it("finds a podcast's cover by its id", async () => {
        (prisma.album.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.artist.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.track.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.podcast.findUnique as jest.Mock).mockResolvedValue({ localCoverPath: null, imageUrl: "https://feed.example/cover.jpg" });
        const res = await request(app).get("/rest/getCoverArt.view?id=pod-1");
        expect(res.status).toBe(302);
        expect(res.headers.location).toBe("https://feed.example/cover.jpg");
    });
});
