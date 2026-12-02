/**
 * Routes that change (or report on) server-wide state are for admins only:
 * connecting Soulseek for everyone, re-enriching an artist or album (which
 * reassigns MBIDs and overwrites shared metadata), syncing the shared
 * audiobook cache, and the scan / image-backfill status. Authentication is
 * synthetic (the role comes from a test header); requireAdmin is the real one.
 */
jest.mock("../../middleware/auth", () => {
    const actual = jest.requireActual("../../middleware/auth");
    const fromHeader = (req: any, _res: any, next: any) => {
        const role = req.headers["x-test-role"] === "admin" ? "admin" : "user";
        req.user = { id: `${role}-1`, username: role, role };
        next();
    };
    return {
        ...actual,
        requireAuth: fromHeader,
        requireAuthOrToken: fromHeader,
    };
});

jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock("../../utils/redis", () => ({
    redisClient: { get: jest.fn(), setex: jest.fn(), del: jest.fn() },
}));

const mockSoulseek = {
    isAvailable: jest.fn().mockResolvedValue(true),
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
};
jest.mock("../../services/soulseek", () => ({ soulseekService: mockSoulseek }));

const mockEnrichment = {
    getSettings: jest.fn().mockResolvedValue({ enabled: false }),
    enrichArtist: jest.fn(),
    enrichAlbum: jest.fn(),
    applyArtistEnrichment: jest.fn(),
    applyAlbumEnrichment: jest.fn(),
};
jest.mock("../../services/enrichment", () => ({ enrichmentService: mockEnrichment }));
jest.mock("../../workers/unifiedEnrichment", () => ({
    getEnrichmentProgress: jest.fn(),
    runFullEnrichment: jest.fn(),
    triggerEnrichmentNow: jest.fn(),
    startEnrichmentNow: jest.fn(),
    invalidateEnrichmentProgress: jest.fn(),
}));
jest.mock("../../services/enrichmentFailureService", () => ({ enrichmentFailureService: {} }));
jest.mock("../../services/rateLimiter", () => ({ rateLimiter: {} }));

const mockSettings = jest.fn().mockResolvedValue({ audiobookshelfEnabled: false });
jest.mock("../../utils/systemSettings", () => ({
    getSystemSettings: (...a: unknown[]) => mockSettings(...a),
    invalidateSystemSettingsCache: jest.fn(),
}));

const mockAudiobookSync = jest.fn();
jest.mock("../../services/audiobookCache", () => ({
    audiobookCacheService: { getAudiobook: jest.fn(), syncAll: (...a: unknown[]) => mockAudiobookSync(...a) },
}));
jest.mock("../../middleware/rateLimiter", () => ({
    apiLimiter: (_req: any, _res: any, next: any) => next(),
    imageLimiter: (_req: any, _res: any, next: any) => next(),
}));

const mockGetJob = jest.fn().mockResolvedValue({
    getState: jest.fn().mockResolvedValue("completed"),
    progress: 100,
    returnvalue: { tracksAdded: 1 },
});
jest.mock("../../workers/queues", () => ({
    scanQueue: { add: jest.fn(), getJob: (...a: unknown[]) => mockGetJob(...a) },
}));
jest.mock("../../workers/organizeSingles", () => ({ organizeSingles: jest.fn() }));

const mockBackfillNeeded = jest.fn().mockResolvedValue({ needed: false });
jest.mock("../../services/imageBackfill", () => ({
    isImageBackfillNeeded: (...a: unknown[]) => mockBackfillNeeded(...a),
    getImageBackfillProgress: jest.fn().mockResolvedValue({ done: 0 }),
    backfillAllImages: jest.fn(),
}));

import express from "express";
import request from "supertest";
import soulseekRouter from "../soulseek";
import enrichmentRouter from "../enrichment";
import audiobooksRouter from "../audiobooks";
import scanRouter from "../library/scan";
import backfillRouter from "../library/backfill";
import { requireAuthOrToken } from "../../middleware/auth";

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use("/soulseek", soulseekRouter);
    app.use("/enrichment", enrichmentRouter);
    app.use("/audiobooks", audiobooksRouter);
    // The library index authenticates before these sub-routers run.
    app.use("/library", requireAuthOrToken, scanRouter);
    app.use("/library", requireAuthOrToken, backfillRouter);
    return app;
}

const cases: Array<{
    name: string;
    method: "get" | "post";
    path: string;
    adminStatus: number;
    sideEffect?: () => jest.Mock;
}> = [
    { name: "POST /soulseek/connect", method: "post", path: "/soulseek/connect", adminStatus: 200, sideEffect: () => mockSoulseek.connect },
    { name: "POST /soulseek/disconnect", method: "post", path: "/soulseek/disconnect", adminStatus: 200, sideEffect: () => mockSoulseek.disconnect },
    // Enrichment is switched off in these settings; reaching that check is the point.
    { name: "POST /enrichment/artist/:id", method: "post", path: "/enrichment/artist/a1", adminStatus: 400, sideEffect: () => mockEnrichment.getSettings },
    { name: "POST /enrichment/album/:id", method: "post", path: "/enrichment/album/b1", adminStatus: 400, sideEffect: () => mockEnrichment.getSettings },
    // Audiobookshelf is disabled; reaching that check is the point.
    { name: "POST /audiobooks/sync", method: "post", path: "/audiobooks/sync", adminStatus: 400, sideEffect: () => mockSettings },
    { name: "GET /library/scan/status/:jobId", method: "get", path: "/library/scan/status/job-1", adminStatus: 200, sideEffect: () => mockGetJob },
    { name: "GET /library/image-backfill/status", method: "get", path: "/library/image-backfill/status", adminStatus: 200, sideEffect: () => mockBackfillNeeded },
];

describe.each(cases)("$name", ({ method, path, adminStatus, sideEffect }) => {
    beforeEach(() => jest.clearAllMocks());

    it("refuses a non-admin with 403 before doing anything", async () => {
        const res = await request(makeApp())[method](path).set("x-test-role", "user");
        expect(res.status).toBe(403);
        if (sideEffect) expect(sideEffect()).not.toHaveBeenCalled();
    });

    it("lets an admin through", async () => {
        const res = await request(makeApp())[method](path).set("x-test-role", "admin");
        expect(res.status).toBe(adminStatus);
        if (sideEffect) expect(sideEffect()).toHaveBeenCalled();
    });
});
