/**
 * An episode that is not cached is streamed from its enclosure URL, which
 * comes from a third-party feed. A loopback server plays the public host
 * (URLs under `/public`, let through the SSRF check) and an internal service
 * (refused by the real check): a redirect inward must not be streamed back.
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

jest.mock("../../services/podcastDownload", () => ({
    getCachedFilePath: jest.fn().mockResolvedValue(null),
    downloadInBackground: jest.fn(),
    isDownloading: jest.fn().mockReturnValue(true),
}));

jest.mock("../../utils/db", () => ({
    prisma: {
        podcastEpisode: { findUnique: jest.fn(), update: jest.fn().mockResolvedValue({}) },
        podcast: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
        podcastDownload: { deleteMany: jest.fn() },
        // The stream route serves subscribers only.
        podcastSubscription: { findUnique: jest.fn().mockResolvedValue({ userId: "user-123", podcastId: "pod-1" }) },
    },
}));

jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock("../../middleware/auth", () => ({
    // podcasts.ts pulls in the audiobooks router, whose sync route is admin-only.
    requireAdmin: jest.requireActual("../../middleware/auth").requireAdmin,
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "user-123" };
        next();
    },
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: "user-123" };
        next();
    },
}));

jest.mock("../../services/rss-parser", () => ({
    rssParserService: { parseFeed: jest.fn() },
}));

jest.mock("../../services/deezer", () => ({
    deezerService: { searchPodcasts: jest.fn() },
    mergeAndDedupePodcasts: jest.fn().mockReturnValue([]),
}));

import express from "express";
import request from "supertest";
import podcastRoutes from "../podcasts";
import { prisma } from "../../utils/db";

const SECRET = "internal-secret-audio";
let server: http.Server;
let base: string;
let secretHits = 0;

function makeApp() {
    const app = express();
    app.use("/podcasts", podcastRoutes);
    return app;
}

beforeAll(async () => {
    server = http.createServer((req, res) => {
        if (req.url === "/secret") {
            secretHits++;
            res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": String(SECRET.length) });
            res.end(req.method === "HEAD" ? undefined : SECRET);
        } else if (req.url === "/public/ep.mp3") {
            res.writeHead(302, { Location: `${base}/secret` });
            res.end();
        } else if (req.url === "/public/ok.mp3") {
            res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": "4" });
            res.end(req.method === "HEAD" ? undefined : "abcd");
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
});

beforeEach(() => {
    secretHits = 0;
});

const episode = (audioUrl: string, fileSize: number | null = null) => ({
    id: "ep-1",
    podcastId: "pod-1",
    title: "Episode 1",
    audioUrl,
    mimeType: "audio/mpeg",
    fileSize,
    guid: "ep-1-guid",
});

describe("podcast stream from the enclosure URL", () => {
    it("refuses an enclosure that redirects to an internal address", async () => {
        (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue(episode(`${base}/public/ep.mp3`));
        const res = await request(makeApp()).get("/podcasts/pod-1/episodes/ep-1/stream");
        expect(res.status).toBe(400);
        expect(res.text).not.toContain(SECRET);
        expect(secretHits).toBe(0);
    });

    it("refuses the redirect for a range request too", async () => {
        (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue(episode(`${base}/public/ep.mp3`, 100));
        const res = await request(makeApp())
            .get("/podcasts/pod-1/episodes/ep-1/stream")
            .set("Range", "bytes=0-9");
        expect(res.status).toBe(400);
        expect(res.text).not.toContain(SECRET);
        expect(secretHits).toBe(0);
    });

    it("still streams a public enclosure", async () => {
        (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue(episode(`${base}/public/ok.mp3`));
        const res = await request(makeApp()).get("/podcasts/pod-1/episodes/ep-1/stream").buffer(true)
            .parse((r, cb) => {
                const chunks: Buffer[] = [];
                r.on("data", (c: Buffer) => chunks.push(c));
                r.on("end", () => cb(null, Buffer.concat(chunks)));
            });
        expect(res.status).toBe(200);
        expect((res.body as Buffer).toString()).toBe("abcd");
    });
});
