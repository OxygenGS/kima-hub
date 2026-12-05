/**
 * Discover Weekly on a real database:
 * - Generation leaves a Lidarr job's state to simpleDownloadManager: a job held
 *   for Lidarr stays pending (so the health monitor resumes it), one completed
 *   as already owned stays completed, and lidarrRef is never set to Kima's own
 *   correlation id (the grab webhook only matches jobs whose lidarrRef is null).
 * - The stuck-batch sweep times a scanning batch from when scanning began (its
 *   last job settling), not from when the batch was created.
 */

jest.mock("../discoveryLogger", () => {
    const noop = () => undefined;
    return {
        discoveryLogger: {
            start: () => "test.log", info: noop, success: noop, warn: noop, error: noop,
            section: noop, table: noop, list: noop, write: noop, end: noop,
        },
    };
});
jest.mock("../../workers/scanRequest", () => ({
    requestScan: jest.fn().mockResolvedValue({ queued: true, jobId: "scan-test" }),
}));

import { prisma } from "../../utils/db";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import { acquisitionService } from "../acquisitionService";
import { discoveryAlbumLifecycle, discoverySeeding } from "../discovery";

jest.setTimeout(30_000);

const USER = "discover_generation_stuck_user";
const WEEK = new Date("2026-10-05T00:00:00.000Z");
const MIN = 60 * 1000;

let discoverWeeklyService: typeof import("../discoverWeekly").discoverWeeklyService;

beforeAll(async () => {
    ({ discoverWeeklyService } = await import("../discoverWeekly"));
    await prisma.user.deleteMany({ where: { id: USER } });
    await prisma.user.create({ data: { id: USER, username: USER, passwordHash: "x", role: "user", tokenVersion: 0 } });
    await prisma.userDiscoverConfig.create({ data: { userId: USER, playlistSize: 2, downloadRatio: 1 } });
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
    await prisma.downloadJob.deleteMany({ where: { userId: USER } });
    await prisma.user.deleteMany({ where: { id: USER } });
    await closeEngineConnections();
});

describe("generation does not overwrite a Lidarr job's state", () => {
    it("keeps a held job pending, an already-owned job completed, and lidarrRef unset", async () => {
        jest.spyOn(discoveryAlbumLifecycle, "processBeforeGeneration").mockResolvedValue(undefined as any);
        jest.spyOn(discoverySeeding, "getSeedArtists").mockResolvedValue([{ name: "Seed", mbid: undefined } as any]);
        jest.spyOn(discoverWeeklyService as any, "prefetchSimilarArtists").mockResolvedValue(new Map());
        jest.spyOn(discoverWeeklyService, "findRecommendedAlbumsMultiStrategy").mockResolvedValue([
            { artistName: "Held Artist", albumTitle: "Held Album", albumMbid: "11111111-1111-4111-8111-111111111111", similarity: 0.7, tier: "high" },
            { artistName: "Owned Artist", albumTitle: "Owned Album", albumMbid: "22222222-2222-4222-8222-222222222222", similarity: 0.7, tier: "high" },
        ] as any);
        jest.spyOn(discoverWeeklyService, "checkBatchCompletion").mockResolvedValue(undefined);
        // What startDownload does in each case: hold the job for Lidarr, or complete it.
        jest.spyOn(acquisitionService, "acquireAlbum").mockImplementation(async (request, context) => {
            const id = context.existingJobId!;
            if (request.albumTitle === "Held Album") {
                await prisma.downloadJob.update({
                    where: { id },
                    data: { status: "pending", metadata: { artistName: request.artistName, albumTitle: request.albumTitle, waitingForLidarr: true } },
                });
                return { success: true, source: "lidarr", downloadJobId: id };
            }
            await prisma.downloadJob.update({ where: { id }, data: { status: "completed", completedAt: new Date() } });
            return { success: true, source: "lidarr", downloadJobId: id, correlationId: "kima-correlation-id" };
        });

        const result = await discoverWeeklyService.generatePlaylist(USER);

        const jobs = await prisma.downloadJob.findMany({ where: { discoveryBatchId: result.batchId } });
        const byTitle = new Map(jobs.map((j) => [(j.metadata as any).albumTitle, j]));
        expect(byTitle.get("Held Album")).toMatchObject({ status: "pending", lidarrRef: null });
        expect(byTitle.get("Owned Album")).toMatchObject({ status: "completed", lidarrRef: null });
        expect(byTitle.get("Owned Album")!.completedAt).not.toBeNull();
    });
});

describe("the scanning timeout starts when scanning does", () => {
    async function scanningBatch(createdMinutesAgo: number, lastJobMinutesAgo: number) {
        const now = Date.now();
        const batch = await prisma.discoveryBatch.create({
            data: {
                userId: USER, weekStart: WEEK, targetSongCount: 1, totalAlbums: 1, status: "scanning",
                createdAt: new Date(now - createdMinutesAgo * MIN),
            },
        });
        await prisma.downloadJob.create({
            data: {
                userId: USER, discoveryBatchId: batch.id, type: "album", status: "completed",
                subject: "A - B", completedAt: new Date(now - lastJobMinutesAgo * MIN), metadata: {},
            },
        });
        return batch;
    }

    it("does not fail a batch that only just started scanning after long downloads", async () => {
        const batch = await scanningBatch(55, 2);
        await discoverWeeklyService.checkStuckBatches();
        expect((await prisma.discoveryBatch.findUniqueOrThrow({ where: { id: batch.id } })).status).toBe("scanning");
    });

    it("does not apply the 2-hour creation cap to a batch that is scanning", async () => {
        const batch = await scanningBatch(125, 3);
        await discoverWeeklyService.checkStuckBatches();
        expect((await prisma.discoveryBatch.findUniqueOrThrow({ where: { id: batch.id } })).status).toBe("scanning");
    });

    it("fails a batch that has been scanning for over 30 minutes", async () => {
        const batch = await scanningBatch(70, 40);
        await discoverWeeklyService.checkStuckBatches();
        expect((await prisma.discoveryBatch.findUniqueOrThrow({ where: { id: batch.id } })).status).toBe("failed");
    });
});
