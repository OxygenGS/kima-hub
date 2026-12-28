/**
 * POST /downloads takes only a MusicBrainz id, refuses one MusicBrainz does not
 * know, and files an album under the artist its release group credits. Another
 * user's download of the same album is not a duplicate. An artist download
 * explains a refusal instead of failing with a server error.
 */

const mockJobCreate = jest.fn();
const mockQueryRaw = jest.fn();
const mockPermissionUser = jest.fn();
const mockAlbumFindFirst = jest.fn();
const mockJobFindUnique = jest.fn();
jest.mock("../../utils/db", () => ({
    prisma: {
        user: { findUnique: (...args: unknown[]) => mockPermissionUser(...args) },
        $transaction: (fn: (tx: unknown) => unknown) =>
            fn({
                $queryRaw: (...a: unknown[]) => mockQueryRaw(...a),
                downloadJob: { create: (...a: unknown[]) => mockJobCreate(...a) },
            }),
        downloadJob: { findUnique: (...args: unknown[]) => mockJobFindUnique(...args) },
        album: { findFirst: (...args: unknown[]) => mockAlbumFindFirst(...args) },
    },
}));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../middleware/auth", () => ({
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: "user-1" };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
    // Use the REAL permission middleware; only the authentication fixture is stubbed.
    requireMusicPermission: jest.requireActual("../../middleware/auth").requireMusicPermission,
}));
jest.mock("../../utils/systemSettings", () => ({
    getSystemSettings: jest.fn().mockResolvedValue({ musicPath: "/music" }),
}));
jest.mock("../../config", () => ({ config: { music: { musicPath: "/music" } } }));
const mockAddArtist = jest.fn();
const mockStartDownload = jest.fn();
jest.mock("../../services/lidarr", () => ({
    lidarrService: {
        isEnabled: jest.fn().mockResolvedValue(true),
        addArtist: (...a: unknown[]) => mockAddArtist(...a),
    },
}));
const mockGetReleaseGroup = jest.fn();
const mockGetArtist = jest.fn();
const mockGetAllReleaseGroups = jest.fn();
jest.mock("../../services/musicbrainz", () => ({
    musicBrainzService: {
        getAllReleaseGroups: (...a: unknown[]) => mockGetAllReleaseGroups(...a),
        getReleaseGroup: (...a: unknown[]) => mockGetReleaseGroup(...a),
        getArtist: (...a: unknown[]) => mockGetArtist(...a),
    },
}));
jest.mock("../../services/simpleDownloadManager", () => ({
    simpleDownloadManager: { startDownload: (...a: unknown[]) => mockStartDownload(...a) },
}));
// A queue that honours its concurrency, not the run-at-once stand-in the other suites map
// p-queue to (the package is pure ESM): the artist fan-out's bound is under test here.
jest.mock("p-queue", () => ({
    __esModule: true,
    default: class {
        private running = 0;
        private waiting: Array<() => void> = [];
        constructor(private options: { concurrency: number }) {}
        add<T>(fn: () => Promise<T>): Promise<T> {
            return new Promise<T>((resolve, reject) => {
                const run = () => {
                    this.running++;
                    fn().then(resolve, reject).finally(() => {
                        this.running--;
                        this.waiting.shift()?.();
                    });
                };
                if (this.running < this.options.concurrency) run();
                else this.waiting.push(run);
            });
        }
    },
}));
jest.mock("../../services/lidarrFailures", () => ({ sweepFailedDownloads: jest.fn() }));

import express from "express";
import request from "supertest";
import downloadsRouter, { ARTIST_START_CONCURRENCY } from "../downloads";
import { UserFacingError } from "../../utils/errors";

const app = express();
app.use(express.json());
app.use("/downloads", downloadsRouter);

const RG = "3a1b2c3d-1111-2222-3333-444455556666";
const post = (mbid: string) =>
    request(app).post("/downloads").send({
        type: "album",
        mbid,
        subject: "low - Things We Lost in the Fire",
        artistName: "low",
        albumTitle: "Things We Lost in the Fire",
    });

beforeEach(() => {
    // Existing acquisition tests exercise the post-authorization handler.
    // Route-level denial tests below override this persisted role/flag row.
    mockPermissionUser.mockReset().mockResolvedValue({
        role: "admin", canRequestAlbums: false, canDownloadTracks: false,
    });
    mockJobCreate.mockReset().mockImplementation(async ({ data }) => ({
        id: "job-1",
        status: "pending",
        ...data,
    }));
    mockQueryRaw.mockReset().mockResolvedValue([]);
    mockGetReleaseGroup.mockReset();
    mockGetArtist.mockReset();
    mockAddArtist.mockReset();
    mockGetAllReleaseGroups.mockReset();
    mockStartDownload.mockReset().mockResolvedValue({ success: true });
    mockAlbumFindFirst.mockReset().mockResolvedValue(null);
    mockJobFindUnique.mockReset().mockResolvedValue(null);
});

describe("POST /downloads", () => {
    it.each(["temp-abc", "clx0abcd0000abcd", ""])("refuses %p as an id", async (mbid) => {
        const res = await post(mbid);

        expect(res.status).toBe(400);
        expect(mockJobCreate).not.toHaveBeenCalled();
    });

    it.each([
        { kind: "absent", evidence: {} },
        { kind: "permanent", error: { code: "HTTP_400", message: "bad id" } },
    ])("refuses an album MusicBrainz does not know ($kind)", async (answer) => {
        mockGetReleaseGroup.mockResolvedValue(answer);

        const res = await post(RG);

        expect(res.status).toBe(404);
        expect(mockJobCreate).not.toHaveBeenCalled();
    });

    it("treats only the caller's own active job as a duplicate", async () => {
        mockGetReleaseGroup.mockResolvedValue({ kind: "answered", value: {} });

        await post(RG);

        const [sql, ...values] = mockQueryRaw.mock.calls[0];
        expect(sql.join("?")).toContain('"userId" =');
        expect(values).toEqual(expect.arrayContaining([RG, "user-1"]));
    });

    it("keeps the requested name when MusicBrainz is down", async () => {
        mockGetReleaseGroup.mockResolvedValue({
            kind: "transient",
            error: { code: "ETIMEDOUT", message: "timeout" },
        });

        const res = await post(RG);

        expect(res.status).toBe(200);
        expect(mockJobCreate.mock.calls[0][0].data.metadata.artistName).toBe("low");
    });

    it("files the album under the release group's credited artist", async () => {
        mockGetReleaseGroup.mockResolvedValue({
            kind: "answered",
            value: { "artist-credit": [{ artist: { id: "x", name: "Low" } }] },
            evidence: {},
        });

        const res = await post(RG);

        expect(res.status).toBe(200);
        expect(mockJobCreate.mock.calls[0][0].data.metadata.artistName).toBe("Low");
    });

    describe("artist", () => {
        const postArtist = () =>
            request(app).post("/downloads").send({ type: "artist", mbid: RG, subject: "low" });

        it("refuses an artist id MusicBrainz does not know", async () => {
            mockGetArtist.mockResolvedValue({ kind: "absent", evidence: {} });

            const res = await postArtist();

            expect(res.status).toBe(404);
            expect(mockAddArtist).not.toHaveBeenCalled();
        });

        it("tells the user where to set Lidarr profiles", async () => {
            mockGetArtist.mockResolvedValue({ kind: "answered", value: { name: "Low" } });
            mockAddArtist.mockRejectedValue(
                new UserFacingError("Lidarr's music folder /music has no default profiles. Set them in Lidarr, or choose them in Kima's Lidarr settings", 409)
            );

            const res = await postArtist();

            expect(res.status).toBe(409);
            expect(res.body.error).toMatch(/has no default profiles/);
            expect(mockAddArtist).toHaveBeenCalledWith(RG, "Low", "/music");
        });

        const groups = (count: number, extra: object = {}) =>
            Array.from({ length: count }, (_, i) => ({
                id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
                title: `Album ${i}`,
                "secondary-types": [],
                ...extra,
            }));
        const artistAnswers = (releaseGroups: unknown[]) => {
            mockGetArtist.mockResolvedValue({ kind: "answered", value: { name: "Low" } });
            mockAddArtist.mockResolvedValue({ id: 7 });
            mockGetAllReleaseGroups.mockResolvedValue({ kind: "answered", value: releaseGroups, evidence: {} });
        };

        it("queues the whole catalogue, past the first 100", async () => {
            artistAnswers(groups(130));

            const res = await postArtist();

            expect(res.status).toBe(200);
            expect(mockGetAllReleaseGroups).toHaveBeenCalledWith(RG, ["album", "ep"], { interactive: true });
            expect(mockJobCreate).toHaveBeenCalledTimes(130);
        });

        it("leaves out live, compilation and other non-studio releases", async () => {
            artistAnswers([
                ...groups(2),
                ...groups(1, { id: "11111111-0000-4000-8000-000000000001", "secondary-types": ["Live"] }),
                ...groups(1, { id: "11111111-0000-4000-8000-000000000002", "secondary-types": ["Compilation"] }),
                ...groups(1, { id: "11111111-0000-4000-8000-000000000003", "secondary-types": ["Remix"] }),
            ]);

            await postArtist();

            expect(mockJobCreate.mock.calls.map((c) => c[0].data.metadata.albumTitle)).toEqual(["Album 0", "Album 1"]);
        });

        it("starts the downloads a few at a time, and all of them in the end", async () => {
            artistAnswers(groups(12));
            mockJobFindUnique.mockResolvedValue({ id: "job-1" });
            let running = 0;
            let peak = 0;
            const release: Array<() => void> = [];
            mockStartDownload.mockImplementation(() => {
                running++;
                peak = Math.max(peak, running);
                return new Promise((ok) =>
                    release.push(() => {
                        running--;
                        ok({ success: true });
                    })
                );
            });

            const res = await postArtist();
            expect(res.status).toBe(200);

            for (let started = 0; started < 12; ) {
                await new Promise((ok) => setImmediate(ok));
                while (release.length) {
                    release.shift()!();
                    started++;
                }
            }
            expect(mockStartDownload).toHaveBeenCalledTimes(12);
            expect(peak).toBe(ARTIST_START_CONCURRENCY);
        });
    });
});

describe("POST /downloads — persisted fork authorization after v1.11 merge", () => {
    it("rejects a normal user with album requests disabled before any lookup", async () => {
        mockPermissionUser.mockResolvedValue({
            role: "user", canRequestAlbums: false, canDownloadTracks: false,
        });
        const response = await post(RG);
        expect(response.status).toBe(403);
        expect(response.body.permission).toBe("canRequestAlbums");
        expect(mockJobCreate).not.toHaveBeenCalled();
        expect(mockGetReleaseGroup).not.toHaveBeenCalled();
    });

    it("allows an explicitly enabled user to reach normal request validation", async () => {
        mockPermissionUser.mockResolvedValue({
            role: "user", canRequestAlbums: true, canDownloadTracks: false,
        });
        const response = await post("not-a-valid-mbid");
        expect(response.status).toBe(400);
        expect(mockPermissionUser).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: "user-1" },
            select: { role: true, canRequestAlbums: true, canDownloadTracks: true },
        }));
    });

    it("denies a deleted account and does not start downloads", async () => {
        mockPermissionUser.mockResolvedValue(null);
        const response = await post(RG);
        expect(response.status).toBe(401);
        expect(mockJobCreate).not.toHaveBeenCalled();
    });

    it("fails closed when the current permission row cannot be loaded", async () => {
        mockPermissionUser.mockRejectedValue(new Error("database unavailable"));
        const response = await post(RG);
        expect(response.status).toBe(500);
        expect(mockJobCreate).not.toHaveBeenCalled();
    });
});
