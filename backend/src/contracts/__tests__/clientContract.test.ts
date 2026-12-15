// The client contract, held against the server. Each test signs in the way an installed app does, calls a
// real route on a real database with a small fixed library, checks the answer against its schema, and
// compares it with the example kept in apps/shared/contract/fixtures. The Android build parses those same
// files with the app's own models, so a change that would break an installed app fails here first.
//
// Only the outside world is replaced: Lidarr, Deezer, iTunes, a podcast's feed, the picture lookups for
// albums the library does not own, the analyser that turns words into a sound, and the download an album
// request starts. Audiobookshelf is a small server the tests start themselves, and so is the speaker that is
// cast to; looking for speakers on the network is replaced, so no real device is ever asked anything.

jest.mock("../../config", () => {
    const actual = jest.requireActual("../../config");
    const { mkdtempSync } = jest.requireActual("fs");
    const { join } = jest.requireActual("path");
    const { tmpdir } = jest.requireActual("os");
    const root = mkdtempSync(join(tmpdir(), "kima-contract-"));
    return {
        ...actual,
        config: {
            ...actual.config,
            music: {
                ...actual.config.music,
                musicPath: join(root, "music"),
                transcodeCachePath: join(root, "cache", "transcodes"),
            },
        },
    };
});
// What Lidarr's calendar holds; empty until the Release Radar tests fill it.
const mockLidarr: { calendar: unknown[]; monitored: unknown[] } = { calendar: [], monitored: [] };
jest.mock("../../services/lidarr", () => ({
    lidarrService: {
        getMissingTracksByAlbumMbid: jest.fn().mockResolvedValue([]),
        getCalendar: async () => mockLidarr.calendar,
        getMonitoredArtists: async () => mockLidarr.monitored,
    },
}));
const mockDeezer: { topPodcasts: unknown[] } = { topPodcasts: [] };
jest.mock("../../services/deezer", () => ({
    deezerService: {
        getTrackPreview: jest.fn().mockResolvedValue(null),
        getTopPodcasts: async () => mockDeezer.topPodcasts,
    },
    mergeAndDedupePodcasts: jest.requireActual("../../services/deezer").mergeAndDedupePodcasts,
}));
// A podcast's feed is read from its publisher. The tests say what it holds.
jest.mock("../../services/rss-parser", () => ({
    rssParserService: { parseFeed: jest.fn() },
}));
// The feeds of these tests live at a name that does not resolve; every other address is checked as always.
jest.mock("../../utils/ssrf", () => {
    const actual = jest.requireActual("../../utils/ssrf");
    return {
        ...actual,
        validateUrlForFetch: async (url: string) =>
            url.startsWith("https://feeds.example.org/") ? null : actual.validateUrlForFetch(url),
    };
});
// Release Radar looks for a better picture than Lidarr's at outside services; here it keeps Lidarr's.
jest.mock("../../services/artwork", () => ({
    ...jest.requireActual("../../services/artwork"),
    withAlbumArtwork: async (items: unknown[]) => items,
}));
// Asking for an album starts a download in the background, which is the outside world as well.
const mockAcquireAlbum = jest.fn();
jest.mock("../../services/acquisitionService", () => ({
    acquisitionService: { acquireAlbum: (...args: unknown[]) => mockAcquireAlbum(...args) },
}));
// Words are turned into a sound by the analyser. The tests say which sound, or that it did not answer;
// finding the tracks nearest to that sound is the server's own work and runs as it is.
const mockAnalyserHears: { sound: number[] | null } = { sound: null };
jest.mock("../../services/textEmbeddingBridge", () => {
    const actual = jest.requireActual("../../services/textEmbeddingBridge");
    return {
        ...actual,
        searchTracksByText: async (_query: string, limit: number) => {
            if (!mockAnalyserHears.sound) throw new Error("Text embedding request timed out");
            return actual.searchTracksByEmbedding(mockAnalyserHears.sound, limit);
        },
    };
});
// Whether an audio analyser is running is the outside world too. One test says there is one.
const mockAnalyser = { running: false };
jest.mock("../../services/featureDetection", () => {
    const actual = jest.requireActual("../../services/featureDetection");
    return {
        ...actual,
        featureDetection: {
            getFeatures: async () => {
                const features = await actual.featureDetection.getFeatures();
                return mockAnalyser.running ? { ...features, musicCNN: true, vibeEmbeddings: false } : features;
            },
            invalidateCache: () => actual.featureDetection.invalidateCache(),
        },
    };
});
// Which speakers are on the network is the outside world: what an mDNS question would be answered, and
// what answers on the Cast port of a home network. Empty until the cast tests say otherwise.
const mockNetwork: { announced: unknown[]; answering: unknown[] } = { announced: [], answering: [] };
jest.mock("../../services/cast/castDiscovery", () => ({
    ...jest.requireActual("../../services/cast/castDiscovery"),
    discoverCastDevices: async () => mockNetwork.announced,
}));
jest.mock("../../services/cast/castScan", () => ({
    ...jest.requireActual("../../services/cast/castScan"),
    // Only the network the request pointed to is looked at, as in the real thing.
    scanHomeNetworks: async (prefixes: string[]) => (prefixes.includes("192.168.1") ? mockNetwork.answering : []),
    scanCommonHomeNetworks: async () => [],
    castDeviceName: async () => null,
}));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import express from "express";
import request from "supertest";
import axios from "axios";
import fs from "fs";
import path from "path";
import { config } from "../../config";
import { prisma } from "../../utils/db";
import { getAudioStreamingService } from "../../services/audioStreaming";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import {
    CONTRACT_PASSWORD,
    COVER_FILE,
    IDS,
    seedAnalysis,
    seedContractLibrary,
    seedMoodLibrary,
    seedSmartPlaylist,
    silentWav,
    wipeContractLibrary,
} from "../../__tests__/helpers/contractLibrary";
import {
    HEARD_TRACKS,
    PHASE5,
    UNHEARD_TRACK,
    FakeAudiobookshelf,
    seedAudiobooks,
    seedDiscoverWeekly,
    seedNotifications,
    seedPodcasts,
    seedSoundLibrary,
    silentMp3,
    soundTrack,
    soundVector,
    startFakeAudiobookshelf,
    useAudiobookshelf,
    wipeAudiobooks,
    withoutIntegrations,
    wipePodcasts,
    wipeSoundLibrary,
} from "../../__tests__/helpers/contractPhase5";
import {
    ANNOUNCED_SPEAKERS,
    ANSWERING_SPEAKERS,
    PHASE6,
    FakeCastSpeaker,
    closedPort,
    seedSpeakers,
    speakerAnswersAt,
    wipeSpeakers,
} from "../../__tests__/helpers/contractPhase6";
import { holdToContract, keepManifest, keepOnlyKnownFiles, keepSchema, promisesOf } from "../../__tests__/helpers/contractFiles";
import { CLIENT_CONTRACT, ContractName } from "..";
import { CLIENT_API_LEVEL, MIN_CLIENT_API_LEVEL } from "../apiLevel";
import authRoutes from "../../routes/auth";
import clientRoutes from "../../routes/client";
import apiKeysRoutes from "../../routes/apiKeys";
import deviceLinkRoutes from "../../routes/deviceLink";
import libraryRoutes from "../../routes/library";
import playlistsRoutes from "../../routes/playlists";
import playsRoutes from "../../routes/plays";
import searchRoutes from "../../routes/search";
import playbackStateRoutes from "../../routes/playbackState";
import eventsTicketRoutes from "../../routes/eventsTicket";
import mixesRoutes from "../../routes/mixes";
import vibeRoutes from "../../routes/vibe";
import settingsRoutes from "../../routes/settings";
import podcastsRoutes from "../../routes/podcasts";
import audiobooksRoutes from "../../routes/audiobooks";
import notificationsRoutes from "../../routes/notifications";
import discoverRoutes from "../../routes/discover";
import releasesRoutes from "../../routes/releases";
import castRoutes from "../../routes/cast";
import { forgetScannedHosts } from "../../services/cast/castDevices";
import { endAllCastSessions } from "../../services/cast/castSessions";
import { redisClient } from "../../utils/redis";
import { rssParserService } from "../../services/rss-parser";
import { featureDetection } from "../../services/featureDetection";
import { notificationService } from "../../services/notificationService";
import { eventBus, SSEEvent } from "../../services/eventBus";

jest.setTimeout(60_000);

// Mounted as in index.ts.
const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client", clientRoutes);
app.use("/api/api-keys", apiKeysRoutes);
app.use("/api/device-link", deviceLinkRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api/playlists", playlistsRoutes);
app.use("/api/plays", playsRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/playback-state", playbackStateRoutes);
app.use("/api/events/ticket", eventsTicketRoutes);
app.use("/api/mixes", mixesRoutes);
app.use("/api/vibe", vibeRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/podcasts", podcastsRoutes);
app.use("/api/audiobooks", audiobooksRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/discover", discoverRoutes);
app.use("/api/releases", releasesRoutes);
app.use("/api/cast", castRoutes);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the owner's browser holds: a bearer token from the web sign-in. */
let browser: { Authorization: string };
/** What the app holds after linking: its own key, and nothing else. */
let device: { "X-API-Key": string };

const asDevice = (url: string) => request(app).get(url).set(device);

let restoreIntegrations: () => Promise<void>;

beforeAll(async () => {
    restoreIntegrations = await withoutIntegrations();
    featureDetection.invalidateCache();
    fs.mkdirSync(config.music.musicPath, { recursive: true });
    fs.mkdirSync(config.music.transcodeCachePath, { recursive: true });
    await seedContractLibrary(config.music.musicPath, path.resolve(config.music.transcodeCachePath, "../covers"));

    const login = await request(app)
        .post("/api/auth/login")
        .send({ username: "contract-listener", password: CONTRACT_PASSWORD });
    browser = { Authorization: `Bearer ${login.body.token}` };

    // Link a device the way the app does: the owner makes a code, the app sends it, the owner approves.
    const { body: link } = await request(app).post("/api/device-link/generate").set(browser);
    const held = request(app)
        .post("/api/device-link/verify")
        .send({ code: link.code, deviceName: "Contract phone", pairingNumber: "4821" })
        .then((res) => res);
    await sleep(800);
    await request(app).post(`/api/device-link/approve/${link.code}`).set(browser);
    const linked = await held;
    holdToContract("device-link.verify", linked, {
        request: {
            path: "/api/device-link/verify",
            body: { code: "ABC123", deviceName: "Contract phone", pairingNumber: "4821" },
        },
        replace: { apiKey: "<the device's key, shown once>", apiKeyId: "contract-key-1" },
    });
    device = { "X-API-Key": linked.body.apiKey };
});

afterAll(async () => {
    // Its cache clean-up timer would keep the test process alive.
    getAudioStreamingService(config.music.transcodeCachePath, config.music.transcodeCacheMaxGb).destroy();
    await wipeContractLibrary();
    await restoreIntegrations();
    featureDetection.invalidateCache();
    fs.rmSync(path.resolve(config.music.musicPath, ".."), { recursive: true, force: true });
    await closeEngineConnections();
});

describe("the contract itself", () => {
    it("keeps a JSON Schema for every answer, and never drops a promise from one", () => {
        for (const name of Object.keys(CLIENT_CONTRACT) as ContractName[]) keepSchema(name);
    });

    it("keeps the list of answers, and no file without an entry", () => {
        keepManifest();
        keepOnlyKnownFiles();
    });

    it("has no answer newer than the server's API level, and a floor no higher than that level", () => {
        for (const entry of Object.values(CLIENT_CONTRACT)) expect(entry.since).toBeLessThanOrEqual(CLIENT_API_LEVEL);
        expect(MIN_CLIENT_API_LEVEL).toBeLessThanOrEqual(CLIENT_API_LEVEL);
    });

    it("notices a dropped field, a changed type and a field that became optional", () => {
        const before = { type: "object", required: ["id", "year"], properties: { id: { type: "string" }, year: { type: ["integer", "null"] } } };
        const lost = (after: object) => {
            const now = new Set(promisesOf(after));
            return promisesOf(before).filter((line) => !now.has(line));
        };

        expect(lost({ ...before, properties: { ...before.properties, extra: { type: "string" } } })).toEqual([]);
        expect(lost({ ...before, properties: { id: { type: "string" } } })).toEqual([
            "(answer).year is always present",
            "(answer).year: integer|null",
        ]);
        expect(lost({ ...before, properties: { ...before.properties, id: { type: "integer" } } })).toEqual(["(answer).id: string"]);
        expect(lost({ ...before, required: ["id"] })).toEqual(["(answer).year is always present"]);
    });
});

describe("finding the server and signing in", () => {
    it("client.info: who the server is, without signing in", async () => {
        const res = await request(app).get("/api/client/info");

        holdToContract("client.info", res, { request: { path: "/api/client/info" }, replace: { version: "0.0.0" } });
    });

    it("auth.login: a password sign-in", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: "contract-listener", password: CONTRACT_PASSWORD });

        holdToContract("auth.login", res, {
            request: { path: "/api/auth/login", body: { username: "contract-listener", password: "<password>" } },
            replace: { token: "<access token>", refreshToken: "<refresh token>" },
        });
    });

    it("auth.login.second-factor: a right password on an account with two-factor sign-in", async () => {
        await prisma.user.create({
            data: {
                username: "contract-two-factor",
                passwordHash: (await prisma.user.findUniqueOrThrow({ where: { id: IDS.user } })).passwordHash,
                twoFactorEnabled: true,
                twoFactorSecret: "not read before a code is sent",
            },
        });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: "contract-two-factor", password: CONTRACT_PASSWORD });

        holdToContract("auth.login.second-factor", res, {
            request: { path: "/api/auth/login", body: { username: "contract-two-factor", password: "<password>" } },
        });
        expect(res.body.token).toBeUndefined();
    });

    it("api-keys.create: a key for an app that signed in with a password", async () => {
        const res = await request(app).post("/api/api-keys").set(browser).send({ deviceName: "Contract desktop" });

        holdToContract("api-keys.create", res, {
            request: { path: "/api/api-keys", body: { deviceName: "Contract desktop" } },
            replace: { id: "contract-key-2", apiKey: "<the new key, shown once>" },
        });
    });

    it("client.bootstrap: what a linked device learns about its user, itself and the server", async () => {
        const res = await asDevice("/api/client/bootstrap");

        const body = holdToContract("client.bootstrap", res, {
            request: { path: "/api/client/bootstrap" },
            replace: { version: "0.0.0", "apiKey.id": "contract-key-1" },
        });
        expect(body).toMatchObject({ user: { id: IDS.user }, apiKey: { name: "Contract phone" } });
    });

    it("client.bootstrap.administrator: a desktop app an administrator gave administrator rights when approving its link", async () => {
        await prisma.user.create({
            data: {
                id: "contract-admin",
                username: "contract-administrator",
                passwordHash: (await prisma.user.findUniqueOrThrow({ where: { id: IDS.user } })).passwordHash,
                role: "admin",
            },
        });
        const login = await request(app)
            .post("/api/auth/login")
            .send({ username: "contract-administrator", password: CONTRACT_PASSWORD });
        const administrator = { Authorization: `Bearer ${login.body.token}` };
        const desktop = "desktop; 0.3.0-beta.1; 2";
        const { body: link } = await request(app).post("/api/device-link/generate").set(administrator);
        const held = request(app)
            .post("/api/device-link/verify")
            .set("X-Kima-Client", desktop)
            .send({ code: link.code, deviceName: "Contract computer", pairingNumber: "4821" })
            .then((answer) => answer);
        await sleep(800);
        // The administrator's choice, made in the web app: the device asks for nothing.
        const approved = await request(app)
            .post(`/api/device-link/approve/${link.code}`)
            .set(administrator)
            .send({ adminRights: true, pairingNumber: "4821" });
        expect(approved.body).toEqual({ success: true, adminRights: true });
        const linked = await held;
        expect(linked.status).toBe(200);
        const computer = { "X-API-Key": linked.body.apiKey, "X-Kima-Client": desktop };
        // The key remembers what its app says it is at the app's first request, a moment after answering it.
        await request(app).get("/api/api-keys/current").set(computer);
        for (let i = 0; i < 100; i++) {
            if ((await prisma.apiKey.findUniqueOrThrow({ where: { id: linked.body.apiKeyId } })).clientType) break;
            await sleep(20);
        }

        const res = await request(app).get("/api/client/bootstrap").set(computer);

        const body = holdToContract("client.bootstrap.administrator", res, {
            request: { path: "/api/client/bootstrap" },
            replace: { version: "0.0.0", "apiKey.id": "contract-key-3" },
        });
        expect(body).toMatchObject({
            user: { id: "contract-admin", role: "admin" },
            permissions: { admin: true },
            apiKey: { name: "Contract computer", clientType: "desktop", scope: "full" },
        });
    });

    it("api-keys.current: the key the device is signed in with", async () => {
        const res = await asDevice("/api/api-keys/current");

        holdToContract("api-keys.current", res, { request: { path: "/api/api-keys/current" }, replace: { id: "contract-key-1" } });
    });
});

describe("browsing the library", () => {
    it("library.artists", async () => {
        const res = await asDevice("/api/library/artists?limit=50&offset=0");

        holdToContract("library.artists", res, { request: { path: "/api/library/artists?limit=50&offset=0" } });
    });

    it("library.artist-overview", async () => {
        const res = await asDevice(`/api/library/artists/${IDS.artist}/overview`);

        holdToContract("library.artist-overview", res, { request: { path: `/api/library/artists/${IDS.artist}/overview` } });
    });

    it("library.albums", async () => {
        const res = await asDevice("/api/library/albums?limit=100&offset=0");

        holdToContract("library.albums", res, { request: { path: "/api/library/albums?limit=100&offset=0" } });
    });

    it("library.album: one album with its tracks, a missing one among them", async () => {
        const res = await asDevice(`/api/library/albums/${IDS.album}`);

        const body = holdToContract("library.album", res, { request: { path: `/api/library/albums/${IDS.album}` } }) as {
            tracks: { isAvailable: boolean }[];
        };
        expect(body.tracks.map((track) => track.isAvailable)).toEqual([true, true, false]);
    });

    it("library.tracks", async () => {
        const res = await asDevice("/api/library/tracks?limit=100&offset=0");

        holdToContract("library.tracks", res, { request: { path: "/api/library/tracks?limit=100&offset=0" } });
    });

    it("library.tracks.loudness", async () => {
        const url = `/api/library/tracks/loudness?ids=${IDS.track},contract-track-2`;

        holdToContract("library.tracks.loudness", await asDevice(url), { request: { path: url } });
    });

    it("library.revision", async () => {
        const res = await asDevice("/api/library/revision");

        holdToContract("library.revision", res, {
            request: { path: "/api/library/revision" },
            replace: { revision: "4f1c2a9d0b7e6358" },
        });
        expect(res.headers["cache-control"]).toBe("private, no-store");
    });

    it("playlists.list", async () => {
        holdToContract("playlists.list", await asDevice("/api/playlists"), { request: { path: "/api/playlists" } });
    });

    it("playlists.detail", async () => {
        const url = `/api/playlists/${IDS.playlist}`;

        holdToContract("playlists.detail", await asDevice(url), { request: { path: url } });
    });
});

describe("searching", () => {
    it("search: artists, albums and tracks that match, each track with its number and its album's cover", async () => {
        const url = "/api/search?q=fields&type=all&limit=20";

        const body = holdToContract("search", await asDevice(url), { request: { path: url } }) as {
            tracks: { id: string; trackNo: number; album: { coverArt: string | null } }[];
        };
        expect(body.tracks[0]).toMatchObject({ id: "contract-track-2", trackNo: 2, album: { coverArt: `native:${COVER_FILE}` } });
    });
});

describe("likes", () => {
    const like = `/api/library/tracks/contract-track-2/like`;

    it("likes.set", async () => {
        holdToContract("likes.set", await request(app).put(like).set(device), { request: { path: like } });
    });

    it("likes.list: the liked tracks, in the shape of the track list", async () => {
        const url = "/api/library/liked?limit=100&offset=0";

        const body = holdToContract("likes.list", await asDevice(url), { request: { path: url } }) as { tracks: { id: string }[] };
        expect(body.tracks.map((track) => track.id)).toEqual(["contract-track-2"]);
    });

    it("likes.ids", async () => {
        holdToContract("likes.ids", await asDevice("/api/library/liked/ids"), { request: { path: "/api/library/liked/ids" } });
    });

    it("likes.remove", async () => {
        holdToContract("likes.remove", await request(app).delete(like).set(device), { request: { path: like } });
        expect((await asDevice("/api/library/liked/ids")).body).toEqual({ ids: [], total: 0 });
    });
});

describe("the queue an account shares between its devices", () => {
    const entry = (id: string, title: string, duration: number) => ({
        id,
        title,
        duration,
        artist: { id: IDS.artist, name: "Aurora Fields" },
        album: { id: IDS.album, title: "First Light", coverArt: `native:${COVER_FILE}` },
    });
    const state = {
        playbackType: "track",
        trackId: "contract-track-2",
        queue: [entry(IDS.track, "Daybreak", 1), entry("contract-track-2", "Fields", 245)],
        currentIndex: 1,
        isShuffle: false,
        position: 83000,
        changedBy: "Contract phone",
    };
    let savedAt = "";

    it("answers null while nothing is saved", async () => {
        const res = await asDevice("/api/playback-state");

        expect(res.status).toBe(200);
        expect(res.body).toBeNull();
    });

    it("playback-state.save: the queue, the place in it and how far into the track", async () => {
        const url = "/api/playback-state?compact=1";

        const res = await request(app).post(url).set(device).send(state);

        holdToContract("playback-state.save", res, { request: { path: url, body: state } });
        savedAt = res.body.updatedAt;
    });

    it("playback-state.read: what another device finds", async () => {
        const res = await asDevice("/api/playback-state");

        holdToContract("playback-state.read", res, { request: { path: "/api/playback-state" } });
        expect(res.body.updatedAt).toBe(savedAt);
        expect((await asDevice(`/api/playback-state?since=${encodeURIComponent(savedAt)}`)).body).toEqual({ unchanged: true, updatedAt: savedAt });
    });

    it("playback-state.conflict: a write on a state that is no longer the newest", async () => {
        const url = "/api/playback-state?compact=1";
        const body = { playbackType: "track", trackId: IDS.track, currentIndex: 0, position: 0, changedBy: "Contract tablet", baseUpdatedAt: "2020-01-01T00:00:00.000Z" };

        const res = await request(app).post(url).set(device).send(body);

        holdToContract("playback-state.conflict", res, { request: { path: url, body } });
        expect(res.body.updatedAt).toBe(savedAt);
    });

    it("events.ticket: what opens the stream of events", async () => {
        const res = await request(app).post("/api/events/ticket").set(device);

        holdToContract("events.ticket", res, { request: { path: "/api/events/ticket" }, replace: { ticket: "<valid once, for half a minute>" } });
    });
});

describe("changing playlists", () => {
    let playlist = "";
    const replace = { id: "contract-playlist-new", userId: IDS.user };
    const shown = (url: string) => url.replace(playlist, "contract-playlist-new");

    beforeAll(seedSmartPlaylist);

    it("playlists.create", async () => {
        const body = { name: "Evening" };

        const res = await request(app).post("/api/playlists").set(device).send(body);

        holdToContract("playlists.create", res, { request: { path: "/api/playlists", body }, replace });
        playlist = res.body.id;
    });

    it("playlists.add-tracks: several at once, one of them twice and one that is no track", async () => {
        const url = `/api/playlists/${playlist}/items`;
        await request(app).post(url).set(device).send({ trackId: IDS.track });
        const body = { trackIds: ["contract-track-4", IDS.track, "contract-track-5", "no-such-track"] };

        const res = await request(app).post(url).set(device).send(body);

        holdToContract("playlists.add-tracks", res, { request: { path: shown(url), body } });
        expect(res.body).toMatchObject({ added: 2, duplicates: 1, rejected: ["no-such-track"] });
    });

    it("playlists.move-item: the last entry becomes the first, and only its rank changes", async () => {
        const before = (await asDevice(`/api/playlists/${playlist}`)).body.items as { id: string; trackId: string; rank: string }[];
        expect(before.map((item) => item.trackId)).toEqual([IDS.track, "contract-track-4", "contract-track-5"]);
        const url = `/api/playlists/${playlist}/items/${before[2].id}/move`;
        const body = { afterItemId: null };

        const res = await request(app).patch(url).set(device).send(body);

        holdToContract("playlists.move-item", res, {
            request: { path: shown(url).replace(before[2].id, "contract-item-new"), body },
            replace: { rank: "<a string that sorts before the first entry's>" },
        });
        const after = (await asDevice(`/api/playlists/${playlist}`)).body.items as { id: string; trackId: string; rank: string }[];
        expect(after.map((item) => item.trackId)).toEqual(["contract-track-5", IDS.track, "contract-track-4"]);
        expect(after[0].rank).toBe(res.body.rank);
        expect(after.slice(1).map((item) => item.rank)).toEqual(before.slice(0, 2).map((item) => item.rank));
        // Ranks compare as plain strings, character by character.
        expect(after.map((item) => item.rank)).toEqual([...after.map((item) => item.rank)].sort());
    });

    it("playlists.remove-track: by the track's id", async () => {
        const url = `/api/playlists/${playlist}/items/contract-track-4`;

        holdToContract("playlists.remove-track", await request(app).delete(url).set(device), { request: { path: shown(url) } });
        expect((await request(app).delete(url).set(device)).status).toBe(404);
    });

    it("playlists.update: a new name", async () => {
        const url = `/api/playlists/${playlist}`;
        const body = { name: "Late evening" };

        holdToContract("playlists.update", await request(app).put(url).set(device).send(body), { request: { path: shown(url), body }, replace });
    });

    it("playlists.delete", async () => {
        const url = `/api/playlists/${playlist}`;

        holdToContract("playlists.delete", await request(app).delete(url).set(device), { request: { path: shown(url) } });
        expect((await asDevice(url)).status).toBe(404);
    });

    it("playlists.read-only: a playlist filled by rules refuses a track, with a code", async () => {
        const url = `/api/playlists/${IDS.smartPlaylist}/items`;
        const body = { trackId: IDS.track };

        const res = await request(app).post(url).set(device).send(body);

        holdToContract("playlists.read-only", res, { request: { path: url, body } });
        expect(res.body.code).toBe("SMART_PLAYLIST_READ_ONLY");
    });
});

describe("what to listen to next", () => {
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

    beforeAll(seedAnalysis);
    afterAll(() => {
        mockAnalyser.running = false;
    });

    it("radio.tracks: every playable track, in an order that differs each time", async () => {
        const url = "/api/library/radio?type=all&limit=100";

        const body = holdToContract("radio.tracks", await asDevice(url), {
            request: { path: url },
            settle: (answer) => ({ tracks: [...answer.tracks].sort(byId) }),
        }) as { tracks: { id: string }[] };
        // The track whose file is gone is never offered.
        expect(body.tracks.map((track) => track.id).sort()).toEqual([IDS.track, "contract-track-2", "contract-track-4", "contract-track-5"]);
    });

    it("flow.tracks: a session that starts at a chosen track", async () => {
        const body = { seedTrackId: "contract-track-2", limit: 10, excludeTrackIds: [] };

        const res = await request(app).post("/api/vibe/flow").set(device).send(body);

        const flow = holdToContract("flow.tracks", res, {
            request: { path: "/api/vibe/flow", body },
            settle: (answer) => ({ ...answer, tracks: [answer.tracks[0], ...answer.tracks.slice(1).sort(byId)] }),
        }) as { seedTrackId: string; tracks: { id: string; reason: string }[] };
        expect(flow.tracks[0]).toMatchObject({ id: "contract-track-2", reason: "seed" });
        expect(flow.tracks).toHaveLength(4);
    });

    it("flow.feedback: less of this, which keeps the track out of later sessions", async () => {
        const body = { trackId: "contract-track-5", choice: "less" };

        const res = await request(app).put("/api/vibe/flow/feedback").set(device).send(body);

        holdToContract("flow.feedback", res, { request: { path: "/api/vibe/flow/feedback", body } });
        const next = await request(app).post("/api/vibe/flow").set(device).send({ seedTrackId: "contract-track-2", limit: 10, excludeTrackIds: [] });
        expect(next.body.tracks.map((track: { id: string }) => track.id)).not.toContain("contract-track-5");
    });

    it("flow.feedback.remove", async () => {
        const url = "/api/vibe/flow/feedback/contract-track-5";

        holdToContract("flow.feedback.remove", await request(app).delete(url).set(device), { request: { path: url } });
    });

    it("similar.not-analysed: without an analyser there is nothing to compare", async () => {
        const url = `/api/vibe/similar/${IDS.track}?limit=10`;

        holdToContract("similar.not-analysed", await asDevice(url), { request: { path: url } });
    });

    it("similar.tracks: what sounds most like a track, nearest first", async () => {
        mockAnalyser.running = true;
        const url = `/api/vibe/similar/${IDS.track}?limit=10`;

        const body = holdToContract("similar.tracks", await asDevice(url), { request: { path: url } }) as {
            tracks: { id: string; similarity: number }[];
        };
        expect(body.tracks[0].id).toBe("contract-track-2");
        expect(body.tracks.map((track) => track.similarity)).toEqual([...body.tracks.map((track) => track.similarity)].sort((a, b) => b - a));
    });

    it("lyrics: words, and the same words set to the music", async () => {
        const url = `/api/library/tracks/${IDS.track}/lyrics`;

        holdToContract("lyrics", await asDevice(url), { request: { path: url } });
    });

    it("lyrics.none: a track without lyrics is an answer, not an error", async () => {
        const url = "/api/library/tracks/contract-track-2/lyrics";

        const body = holdToContract("lyrics.none", await asDevice(url), { request: { path: url } });
        expect(body).toEqual({ plainLyrics: null, syncedLyrics: null, source: "none" });
    });

    it("settings.language: the language follows the account", async () => {
        const body = { language: "nl" };

        const res = await request(app).put("/api/settings/language").set(device).send(body);

        holdToContract("settings.language", res, { request: { path: "/api/settings/language", body } });
        expect((await asDevice("/api/client/bootstrap")).body.settings.language).toBe("nl");
        await request(app).put("/api/settings/language").set(device).send({ language: null });
    });
});

describe("mixes and stations", () => {
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

    beforeAll(async () => {
        await seedMoodLibrary();
        // The mixes of an account are kept for an hour; an earlier run must not answer for this one.
        await redisClient.del(`mixes:${IDS.user}`);
    });

    it("mixes.moods: the moods a mix can be asked for", async () => {
        const url = "/api/mixes/mood/buckets/presets";

        const body = holdToContract("mixes.moods", await asDevice(url), { request: { path: url } }) as { id: string; trackCount: number }[];
        expect(body.find((mood) => mood.id === "chill")?.trackCount).toBe(15);
    });

    it("mixes.mood: a fresh mix for one mood", async () => {
        const url = "/api/mixes/mood/buckets/chill";

        const body = holdToContract("mixes.mood", await asDevice(url), {
            request: { path: url },
            settle: (answer) => {
                const tracks = [...answer.tracks].sort(byId).slice(0, 2);
                return { ...answer, id: "mood-chill-<when it was made>", trackIds: tracks.map((track) => track.id), coverUrls: [], trackCount: tracks.length, tracks };
            },
        }) as { trackIds: string[]; tracks: { id: string }[] };
        expect(body.tracks.map((track) => track.id)).toEqual(body.trackIds);
        expect(body.tracks).toHaveLength(15);
    });

    it("mixes.list and mixes.detail: the mixes made for the account, and one of them with its tracks", async () => {
        // Which mixes are made depends on the day; the example is the first of 1 January 2026.
        jest.useFakeTimers({
            now: new Date("2026-01-01T12:00:00.000Z"),
            doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
        });
        const list = await asDevice("/api/mixes").then(
            (res) => res,
            (error) => {
                jest.useRealTimers();
                throw error;
            },
        );
        jest.useRealTimers();
        // The tracks inside a mix are drawn at random: the example keeps the two lowest ids.
        const short = (mix: { trackIds: string[]; coverUrls: string[] }) => ({ ...mix, trackIds: [...mix.trackIds].sort().slice(0, 2), coverUrls: mix.coverUrls.slice(0, 1) });

        const mixes = holdToContract("mixes.list", list, {
            request: { path: "/api/mixes" },
            settle: (answer) => answer.slice(0, 1).map((mix: any) => ({ ...short(mix), id: "<names the mix until the mixes are made anew>" })),
        }) as { id: string; trackCount: number; trackIds: string[] }[];
        expect(mixes.length).toBeGreaterThan(0);

        const url = `/api/mixes/${encodeURIComponent(mixes[0].id)}`;
        const detail = holdToContract("mixes.detail", await asDevice(url), {
            request: { path: "/api/mixes/<id>" },
            settle: (answer) => ({ ...short(answer), id: "<names the mix until the mixes are made anew>", tracks: [...answer.tracks].sort(byId).slice(0, 2) }),
        }) as { tracks: { id: string }[] };
        expect(detail.tracks.map((track) => track.id)).toEqual(mixes[0].trackIds.slice(0, detail.tracks.length));
    });

    it("radio.genres and radio.decades: what a station can be started from", async () => {
        holdToContract("radio.genres", await asDevice("/api/library/genres"), { request: { path: "/api/library/genres" } });
        const decades = holdToContract("radio.decades", await asDevice("/api/library/decades"), { request: { path: "/api/library/decades" } });
        expect(decades).toEqual({ decades: [{ decade: 1990, count: 15 }] });
    });
});

describe("playing", () => {
    const stream = `/api/library/tracks/${IDS.track}/stream?quality=original`;
    const size = silentWav().length;

    it("playback.stream: the whole file, with what a player needs to seek and to cache", async () => {
        const res = await asDevice(stream).buffer(true).parse((incoming, done) => {
            const chunks: Buffer[] = [];
            incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
            incoming.on("end", () => done(null, Buffer.concat(chunks)));
        });

        holdToContract("playback.stream", res, { request: { path: stream }, replace: { etag: "<changes when the file does>" } });
        expect(res.headers["content-length"]).toBe(String(size));
        expect(Buffer.compare(res.body, silentWav())).toBe(0);
    });

    it("playback.stream.range: part of the file", async () => {
        const res = await asDevice(stream).set("Range", "bytes=100-199");

        holdToContract("playback.stream.range", res, {
            request: { path: stream, headers: { Range: "bytes=100-199" } },
            replace: { etag: "<changes when the file does>" },
        });
        expect(res.headers["content-range"]).toBe(`bytes 100-199/${size}`);
        expect(res.headers["content-length"]).toBe("100");
    });

    it("answers 304 with no body when the player already has this version of the file", async () => {
        const { headers } = await asDevice(stream);

        const res = await asDevice(stream).set("If-None-Match", headers.etag);

        expect(res.status).toBe(304);
    });

    it("answers 416 to a range past the end of the file", async () => {
        const res = await asDevice(stream).set("Range", `bytes=${size + 10}-`);

        expect(res.status).toBe(416);
        expect(res.headers["content-range"]).toBe(`bytes */${size}`);
    });

    it("refuses an unknown quality with 400, and a missing file with 404", async () => {
        expect((await asDevice(`/api/library/tracks/${IDS.track}/stream?quality=best`)).status).toBe(400);
        expect((await asDevice("/api/library/tracks/contract-track-3/stream?quality=original")).status).toBe(404);
    });

    it("playback.prewarm", async () => {
        const url = `/api/library/tracks/${IDS.track}/prewarm?quality=original`;

        holdToContract("playback.prewarm", await request(app).post(url).set(device), { request: { path: url } });
    });

    it("playback.cover-art: a picture by the reference an album carries", async () => {
        const { body } = await asDevice(`/api/library/albums/${IDS.album}`);
        expect(body.coverArt).toBe(`native:${COVER_FILE}`);
        const url = `/api/library/cover-art?url=${encodeURIComponent(body.coverArt)}`;

        const res = await asDevice(url);

        holdToContract("playback.cover-art", res, { request: { path: url }, replace: { etag: "<changes when the picture does>" } });
    });

    it("plays.report: enough of a track was heard, so it counts", async () => {
        const res = await request(app).post("/api/plays").set(device).send({ trackId: "contract-track-2", secondsListened: 240 });

        holdToContract("plays.report", res, {
            request: { path: "/api/plays", body: { trackId: "contract-track-2", secondsListened: 240 } },
            replace: { playId: "contract-play-1" },
        });
    });

    it("plays.report.later: heard without a connection and reported afterwards, at the time it was heard", async () => {
        const heard = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
        const res = await request(app).post("/api/plays").set(device).send({ trackId: "contract-track-2", secondsListened: 240, playedAt: heard });

        holdToContract("plays.report.later", res, {
            request: { path: "/api/plays", body: { trackId: "contract-track-2", secondsListened: 240, playedAt: "2026-01-01T12:00:00.000Z" } },
            replace: { playId: "contract-play-2" },
        });
        // The same report again, as after a lost answer: not counted twice.
        const again = await request(app).post("/api/plays").set(device).send({ trackId: "contract-track-2", secondsListened: 240, playedAt: heard });
        expect(again.body).toEqual({ recorded: false, reason: "duplicate" });
    });

    it("plays.report.not-counted: too little was heard, which is an answer and not an error", async () => {
        const res = await request(app).post("/api/plays").set(device).send({ trackId: "contract-track-4", secondsListened: 3 });

        holdToContract("plays.report.not-counted", res, {
            request: { path: "/api/plays", body: { trackId: "contract-track-4", secondsListened: 3 } },
        });
    });
});

describe("the home screen", () => {
    it("home.recently-listened: the artists of what was played last", async () => {
        const url = "/api/library/recently-listened?limit=10";

        const body = holdToContract("home.recently-listened", await asDevice(url), { request: { path: url } }) as { items: { id: string; type: string }[] };
        expect(body.items[0]).toMatchObject({ id: IDS.artist, type: "artist" });
    });

    it("home.recently-added: the artists whose albums came in last", async () => {
        const url = "/api/library/recently-added?limit=10";

        holdToContract("home.recently-added", await asDevice(url), {
            request: { path: url },
            // Every album of the fixed library came in at the same moment.
            settle: (answer) => ({ artists: [...answer.artists].sort((a, b) => a.id.localeCompare(b.id)) }),
        });
    });
});

// From here on the tests add what is not music: it would show up in the home screen's answers above.

/** Reads an answer that is audio or a picture as bytes. */
const asBytes = (incoming: { on(event: string, listener: (chunk: Buffer) => void): unknown }, done: (error: Error | null, body: unknown) => void) => {
    const chunks: Buffer[] = [];
    incoming.on("data", (chunk) => chunks.push(chunk));
    incoming.on("end", () => done(null, Buffer.concat(chunks)));
};

describe("podcasts", () => {
    const itunesShow = {
        collectionId: Number(PHASE5.itunesId),
        collectionName: "The Quiet Hours",
        artistName: "Mara Lind",
        artworkUrl600: "https://img.example.org/quiet-hours-600.jpg",
        feedUrl: PHASE5.feedUrl,
        genres: ["Society & Culture"],
        trackCount: 3,
    };
    const feedEpisode = (number: number, title: string) => ({
        guid: `night-shift-${number}`,
        title,
        description: `Episode ${number}.`,
        audioUrl: `https://media.example.org/night-shift/${number}.mp3`,
        duration: 1500 + number,
        publishedAt: new Date(Date.UTC(2025, 11, number, 6)),
        episodeNumber: number,
    });
    const nightShift = {
        notModified: false as const,
        podcast: { title: "Night Shift", author: "Jonas Vale", description: "Stories from people who work while others sleep.", imageUrl: "https://img.example.org/night-shift.jpg", language: "en" },
        episodes: [feedEpisode(2, "The Bakery"), feedEpisode(1, "The Ferry")],
    };
    const episodeUrl = `/api/podcasts/${PHASE5.podcast}/episodes/${PHASE5.episode}`;
    const size = silentMp3().length;
    let followed = "";
    const shown = (url: string) => url.replace(followed, "contract-podcast-new");

    beforeAll(() => seedPodcasts(path.resolve(config.music.transcodeCachePath, "..")));
    afterAll(wipePodcasts);
    afterEach(() => {
        jest.restoreAllMocks();
        mockDeezer.topPodcasts = [];
    });

    /** iTunes, which the routes ask directly: one show, whatever the question. */
    const itunesAnswers = () =>
        jest.spyOn(axios, "get").mockImplementation(async (url: string) => {
            if (!url.startsWith("https://itunes.apple.com/")) throw new Error(`An outside request the test did not expect: ${url}`);
            return { data: { resultCount: 1, results: [itunesShow] } };
        });

    it("podcasts.list: the followed shows, each with its newest episodes and where the listener stopped", async () => {
        const body = holdToContract("podcasts.list", await asDevice("/api/podcasts"), { request: { path: "/api/podcasts" } }) as {
            id: string;
            coverUrl: string | null;
            episodes: { id: string; coverUrl: string | null; progress: { currentTime: number; progress: number } | null }[];
        }[];

        expect(body.map((show) => show.id)).toEqual([PHASE5.podcast, PHASE5.podcastWithoutLocalCover]);
        // A picture the server holds is a path below /api; one it does not hold is the publisher's address.
        expect(body.map((show) => show.coverUrl)).toEqual([`/podcasts/${PHASE5.podcast}/cover`, "https://img.example.org/field-notes.jpg"]);
        expect(body[0].episodes[0]).toMatchObject({ id: PHASE5.episode, coverUrl: `/podcasts/episodes/${PHASE5.episode}/cover` });
        expect(body[0].episodes[0].progress?.currentTime).toBe(600);
        expect(body[0].episodes[0].progress?.progress).toBeCloseTo(100 / 3, 5);
        expect(body[0].episodes[1].progress).toBeNull();
    });

    it("podcasts.detail: one show with a page of its episodes", async () => {
        const url = `/api/podcasts/${PHASE5.podcast}`;

        const body = holdToContract("podcasts.detail", await asDevice(url), { request: { path: url } }) as {
            coverUrl: string | null;
            episodeTotal: number;
            episodes: { id: string; isDownloaded: boolean }[];
        };
        expect(body.coverUrl).toBe("https://img.example.org/quiet-hours.jpg");
        expect(body.episodeTotal).toBe(3);
        expect(body.episodes.map((episode) => episode.isDownloaded)).toEqual([true, false, false]);
        expect((await asDevice("/api/podcasts/no-such-podcast")).status).toBe(404);
    });

    it("podcasts.episodes: a page from the old end, by offset", async () => {
        const url = `/api/podcasts/${PHASE5.podcast}/episodes?limit=2&offset=1&order=oldest`;

        const body = holdToContract("podcasts.episodes", await asDevice(url), { request: { path: url } }) as {
            episodes: { id: string }[];
        };
        expect(body).toMatchObject({ total: 3, offset: 1, limit: 2 });
        expect(body.episodes.map((episode) => episode.id)).toEqual(["contract-episode-2", PHASE5.episode]);
    });

    it("podcasts.top: shows to follow, from outside catalogues", async () => {
        itunesAnswers();
        mockDeezer.topPodcasts = [{ id: 2002, title: "Night Shift", description: "", fans: 0, link: "", pictureUrl: "https://img.example.org/night-shift.jpg" }];
        const url = "/api/podcasts/discover/top?limit=20";

        const body = holdToContract("podcasts.top", await asDevice(url), { request: { path: url } }) as { id: string; feedUrl?: string | null }[];
        expect(body.map((show) => show.id)).toEqual([PHASE5.itunesId, "deezer:2002"]);
        expect(body.map((show) => show.feedUrl)).toEqual([PHASE5.feedUrl, null]);
    });

    it("podcasts.preview: a show from a catalogue, which this listener already follows", async () => {
        itunesAnswers();
        (rssParserService.parseFeed as jest.Mock).mockResolvedValue({
            notModified: false,
            podcast: { title: "The Quiet Hours", description: "Conversations recorded after midnight." },
            episodes: [3, 2, 1, 0].map((number) => ({ title: `Episode ${number}`, publishedAt: new Date(Date.UTC(2025, 11, 1 + number, 6)), duration: number ? 1800 : 0 })),
        });
        const url = `/api/podcasts/preview/${PHASE5.itunesId}`;

        const body = holdToContract("podcasts.preview", await asDevice(url), { request: { path: url } }) as { previewEpisodes: unknown[] };
        expect(body).toMatchObject({ isSubscribed: true, subscribedPodcastId: PHASE5.podcast, feedUrl: PHASE5.feedUrl });
        expect(body.previewEpisodes).toHaveLength(3);
    });

    it("podcasts.subscribe: by the address of a feed", async () => {
        (rssParserService.parseFeed as jest.Mock).mockResolvedValue(nightShift);
        const body = { feedUrl: PHASE5.newFeedUrl };

        const res = await request(app).post("/api/podcasts/subscribe").set(device).send(body);

        holdToContract("podcasts.subscribe", res, { request: { path: "/api/podcasts/subscribe", body }, replace: { "podcast.id": "contract-podcast-new" } });
        followed = res.body.podcast.id;
        expect((await asDevice(`/api/podcasts/${followed}`)).body).toMatchObject({ title: "Night Shift", episodeTotal: 2 });
        // Following it again is not an error.
        const again = await request(app).post("/api/podcasts/subscribe").set(device).send(body);
        expect(again.body).toMatchObject({ success: true, podcast: { id: followed }, message: "Already subscribed" });
    });

    it("podcasts.refresh: the feed is read again, and a new episode comes in", async () => {
        (rssParserService.parseFeed as jest.Mock).mockResolvedValue({ ...nightShift, episodes: [feedEpisode(3, "The Signal Box"), ...nightShift.episodes] });
        const url = `/api/podcasts/${followed}/refresh`;

        const body = holdToContract("podcasts.refresh", await asDevice(url), { request: { path: shown(url) } });
        expect(body).toMatchObject({ newEpisodesCount: 1, totalEpisodes: 3 });
    });

    it("podcasts.unsubscribe", async () => {
        const url = `/api/podcasts/${followed}/unsubscribe`;

        holdToContract("podcasts.unsubscribe", await request(app).delete(url).set(device), { request: { path: shown(url) } });
        expect((await request(app).delete(url).set(device)).status).toBe(404);
        expect((await asDevice(`/api/podcasts/${followed}`)).status).toBe(404);
    });

    it("podcasts.stream: an episode the server holds, whole, with what a player needs to seek and to resume", async () => {
        const url = `${episodeUrl}/stream`;

        const res = await asDevice(url).buffer(true).parse(asBytes);

        holdToContract("podcasts.stream", res, { request: { path: url }, replace: { etag: "<changes when the file does>" } });
        expect(res.headers["content-length"]).toBe(String(size));
        expect(Buffer.compare(res.body, silentMp3())).toBe(0);
    });

    it("podcasts.stream.range: part of it, under the same name for the file", async () => {
        const url = `${episodeUrl}/stream`;
        const whole = await asDevice(url);

        const res = await asDevice(url).set("Range", "bytes=100-199");

        holdToContract("podcasts.stream.range", res, {
            request: { path: url, headers: { Range: "bytes=100-199" } },
            replace: { etag: "<changes when the file does>" },
        });
        expect(res.headers["content-range"]).toBe(`bytes 100-199/${size}`);
        expect(res.headers["content-length"]).toBe("100");
        expect(res.headers.etag).toBe(whole.headers.etag);
        expect((await asDevice(url).set("Range", `bytes=${size + 10}-`)).status).toBe(416);
    });

    it("podcasts.progress.save: where the listener stopped, in seconds", async () => {
        const url = `${episodeUrl}/progress`;
        const body = { currentTime: 900, duration: 1800, isFinished: false };

        const res = await request(app).post(url).set(device).send(body);

        holdToContract("podcasts.progress.save", res, { request: { path: url, body } });
        expect(res.body.progress).toEqual({ currentTime: 900, progress: 50, isFinished: false });
        const listed = (await asDevice(`/api/podcasts/${PHASE5.podcast}`)).body.episodes[0];
        expect(listed.progress).toMatchObject({ currentTime: 900, progress: 50, isFinished: false });
    });

    it("refuses a place that is no number with 400, and an episode of another show with 404", async () => {
        const save = (url: string, body: object) => request(app).post(url).set(device).send(body);

        const wrong = await save(`${episodeUrl}/progress`, { currentTime: "900" });
        expect(wrong.status).toBe(400);
        expect(wrong.body.error).toBe("Invalid request");
        expect((await save(`${episodeUrl}/progress`, { currentTime: -1 })).status).toBe(400);

        const elsewhere = await save(`/api/podcasts/${PHASE5.podcastWithoutLocalCover}/episodes/${PHASE5.episode}/progress`, { currentTime: 10 });
        expect(elsewhere.status).toBe(404);
        expect(elsewhere.body).toEqual({ error: "Episode not found" });
    });

    it("podcasts.progress.clear: the episode reads as never started", async () => {
        const url = `${episodeUrl}/progress`;

        holdToContract("podcasts.progress.clear", await request(app).delete(url).set(device), { request: { path: url } });
        expect((await asDevice(`/api/podcasts/${PHASE5.podcast}`)).body.episodes[0].progress).toBeNull();
    });

    it("podcasts.cover and podcasts.episode-cover: the pictures the list points to, which need the key", async () => {
        const list = (await asDevice("/api/podcasts")).body;
        const show = `/api${list[0].coverUrl}`;
        const episode = `/api${list[0].episodes[0].coverUrl}`;

        holdToContract("podcasts.cover", await asDevice(show), { request: { path: show }, replace: { etag: "<changes when the picture does>" } });
        holdToContract("podcasts.episode-cover", await asDevice(episode), { request: { path: episode }, replace: { etag: "<changes when the picture does>" } });
        expect((await request(app).get(show)).status).toBe(401);
        // A show whose picture the server does not hold sends the app on to the publisher.
        const elsewhere = await asDevice(`/api/podcasts/${PHASE5.podcastWithoutLocalCover}/cover`);
        expect(elsewhere.status).toBe(302);
        expect(elsewhere.headers.location).toBe("https://img.example.org/field-notes.jpg");
    });
});

describe("audiobooks", () => {
    let audiobookshelf: FakeAudiobookshelf;
    let restoreSettings: () => Promise<void>;
    const book = `/api/audiobooks/${PHASE5.book}`;
    const size = silentMp3().length;

    it("audiobooks.off: without an Audiobookshelf the list is an object that says so", async () => {
        const res = await asDevice("/api/audiobooks");

        holdToContract("audiobooks.off", res, { request: { path: "/api/audiobooks" } });
        expect((await asDevice("/api/client/bootstrap")).body.capabilities.audiobooks).toBe(false);
    });

    describe("with an Audiobookshelf", () => {
        beforeAll(async () => {
            audiobookshelf = await startFakeAudiobookshelf();
            restoreSettings = await useAudiobookshelf(audiobookshelf.url);
            featureDetection.invalidateCache();
            await seedAudiobooks(config.music.musicPath);
        });
        afterAll(async () => {
            await restoreSettings();
            featureDetection.invalidateCache();
            await wipeAudiobooks();
            await audiobookshelf.close();
        });

        it("says so in the bootstrap", async () => {
            expect((await asDevice("/api/client/bootstrap")).body.capabilities.audiobooks).toBe(true);
        });

        it("audiobooks.list: every book, as a bare array", async () => {
            const body = holdToContract("audiobooks.list", await asDevice("/api/audiobooks"), { request: { path: "/api/audiobooks" } }) as {
                id: string;
                coverUrl: string | null;
                trackCount?: number;
            }[];

            // In the order of the title without its article.
            expect(body.map((entry) => entry.id)).toEqual([PHASE5.book, PHASE5.secondBook]);
            expect(body.map((entry) => entry.coverUrl)).toEqual([`/audiobooks/${PHASE5.book}/cover`, null]);
            expect(body.map((entry) => entry.trackCount)).toEqual([2, undefined]);
        });

        it("audiobooks.detail: one book with its files and its chapters", async () => {
            const body = holdToContract("audiobooks.detail", await asDevice(book), { request: { path: book } }) as {
                tracks: { index: number; startOffset: number }[];
                sections: { index: number; start: number }[];
                progress: { currentTime: number } | null;
            };

            expect(body.tracks.map((track) => track.startOffset)).toEqual([0, 3600]);
            expect(body.sections.map((section) => section.index)).toEqual([1, 2, 3]);
            expect(body.progress?.currentTime).toBe(1830);
            // The place, 1830 seconds into the book, lies in the first file and in the second chapter.
            expect(body.sections.filter((section) => section.start <= 1830).pop()?.index).toBe(2);
        });

        it("audiobooks.series: the books of one series", async () => {
            const url = `/api/audiobooks/series/${encodeURIComponent(PHASE5.series)}`;

            const body = holdToContract("audiobooks.series", await asDevice(url), { request: { path: url } }) as { series: { sequence: string } }[];
            expect(body.map((entry) => entry.series.sequence)).toEqual(["1", "2"]);
        });

        it("audiobooks.stream: one file of the book, passed through from Audiobookshelf", async () => {
            const url = `${book}/stream?trackIndex=2`;

            const res = await asDevice(url).buffer(true).parse(asBytes);

            holdToContract("audiobooks.stream", res, { request: { path: url } });
            expect(res.headers["content-length"]).toBe(String(size));
            expect(Buffer.compare(res.body, silentMp3())).toBe(0);
        });

        it("audiobooks.stream.range: part of that file", async () => {
            const url = `${book}/stream?trackIndex=2`;

            const res = await asDevice(url).set("Range", "bytes=100-199");

            holdToContract("audiobooks.stream.range", res, { request: { path: url, headers: { Range: "bytes=100-199" } } });
            expect(res.headers["content-range"]).toBe(`bytes 100-199/${size}`);
            expect(res.headers["content-length"]).toBe("100");
            expect((await asDevice(url).set("Range", `bytes=${size + 10}-`)).status).toBe(416);
        });

        it("audiobooks.progress.save: the place in the whole book, kept here and written to Audiobookshelf", async () => {
            const url = `${book}/progress`;
            const body = { currentTime: 3660, duration: 7200.5, isFinished: false };

            const res = await request(app).post(url).set(device).send(body);

            holdToContract("audiobooks.progress.save", res, { request: { path: url, body } });
            expect(audiobookshelf.progress.pop()).toEqual({ id: PHASE5.book, body });
            expect((await asDevice(book)).body.progress).toMatchObject({ currentTime: 3660, isFinished: false });
        });

        it("audiobooks.progress.clear: the book reads as never started, here and there", async () => {
            const url = `${book}/progress`;

            holdToContract("audiobooks.progress.clear", await request(app).delete(url).set(device), { request: { path: url } });
            expect(audiobookshelf.progress.pop()).toEqual({ id: PHASE5.book, body: { currentTime: 0, duration: 0, isFinished: false } });
            expect((await asDevice(book)).body.progress).toBeNull();
        });

        it("audiobooks.cover: the picture, which this one route gives without a sign-in", async () => {
            const url = `${book}/cover`;

            const res = await request(app).get(url);

            holdToContract("audiobooks.cover", res, { request: { path: url }, replace: { etag: "<changes when the picture does>" } });
            expect((await request(app).get(`/api/audiobooks/${PHASE5.secondBook}/cover`)).status).toBe(404);
        });
    });

    it("reads as off again once Audiobookshelf is taken away", async () => {
        expect((await asDevice("/api/audiobooks")).body).toEqual({ configured: false, enabled: false, audiobooks: [] });
        expect((await request(app).post(`${book}/progress`).set(device).send({ currentTime: 1 })).body.success).toBe(false);
    });
});

describe("notifications", () => {
    const heard: SSEEvent[] = [];
    let stopListening = () => {};

    beforeAll(async () => {
        await seedNotifications();
        // What a device with the event stream open is sent.
        stopListening = eventBus.subscribe(IDS.user, { send: (event) => heard.push(event) > 0 });
    });
    afterAll(() => stopListening());
    beforeEach(() => {
        heard.length = 0;
    });

    it("notifications.list: what the account has not dismissed, newest first", async () => {
        const body = holdToContract("notifications.list", await asDevice("/api/notifications"), { request: { path: "/api/notifications" } }) as {
            id: string;
            metadata: Record<string, unknown> | null;
        }[];

        expect(body.map((entry) => entry.id)).toEqual(["contract-notification-1", "contract-notification-2", "contract-notification-3"]);
        expect(body.map((entry) => entry.metadata)).toEqual([{ albumId: IDS.album, artistId: IDS.artist }, { playlistId: IDS.playlist }, null]);
    });

    it("notifications.unread-count", async () => {
        const url = "/api/notifications/unread-count";

        expect(holdToContract("notifications.unread-count", await asDevice(url), { request: { path: url } })).toEqual({ count: 2 });
    });

    it("notifications.read: one is read, and the event stream says which", async () => {
        const url = "/api/notifications/contract-notification-1/read";

        holdToContract("notifications.read", await request(app).post(url).set(device), { request: { path: url } });
        expect(heard).toEqual([{ type: "notification:read", userId: IDS.user, payload: { id: "contract-notification-1" } }]);
        expect((await asDevice("/api/notifications/unread-count")).body).toEqual({ count: 1 });
    });

    it("notifications.read-all", async () => {
        const url = "/api/notifications/read-all";

        holdToContract("notifications.read-all", await request(app).post(url).set(device), { request: { path: url } });
        expect(heard).toEqual([{ type: "notification:read", userId: IDS.user, payload: {} }]);
        expect((await asDevice("/api/notifications/unread-count")).body).toEqual({ count: 0 });
    });

    it("notifications.clear: one leaves the list", async () => {
        const url = "/api/notifications/contract-notification-2/clear";

        holdToContract("notifications.clear", await request(app).post(url).set(device), { request: { path: url } });
        expect(heard).toEqual([{ type: "notification:cleared", userId: IDS.user, payload: { id: "contract-notification-2" } }]);
        expect((await asDevice("/api/notifications")).body.map((entry: { id: string }) => entry.id)).toEqual(["contract-notification-1", "contract-notification-3"]);
    });

    it("notifications.clear-all", async () => {
        const url = "/api/notifications/clear-all";

        holdToContract("notifications.clear-all", await request(app).post(url).set(device), { request: { path: url } });
        expect(heard).toEqual([{ type: "notification:cleared", userId: IDS.user, payload: {} }]);
        expect((await asDevice("/api/notifications")).body).toEqual([]);
    });

    it("tells the event stream of a new notification, with enough to show it", async () => {
        const created = await notificationService.notifyDownloadComplete(IDS.user, "Aurora Fields - Low Tide", IDS.ep, IDS.artist);

        expect(heard).toEqual([
            {
                type: "notification",
                userId: IDS.user,
                payload: {
                    id: created.id,
                    notificationType: "download_complete",
                    title: "Download Complete",
                    message: "Aurora Fields - Low Tide has been downloaded and added to your library",
                },
            },
        ]);
        expect((await asDevice("/api/notifications")).body[0]).toMatchObject({ id: created.id, read: false, metadata: { albumId: IDS.ep } });
    });
});

describe("Discover Weekly and Release Radar", () => {
    const day = 24 * 60 * 60 * 1000;
    const release = `/api/releases/download/${PHASE5.releaseMbid}`;
    const wanted = { artistName: "Aurora Fields", albumTitle: "Tidewater" };

    beforeAll(seedDiscoverWeekly);
    afterEach(() => {
        mockLidarr.calendar = [];
        mockLidarr.monitored = [];
    });

    it("discover.current: a track that arrived, an album still on its way, and one that could not be had", async () => {
        const url = "/api/discover/current";

        const body = holdToContract("discover.current", await asDevice(url), { request: { path: url } }) as {
            stale: boolean;
            tracks: { id: string; available: boolean; isPending?: boolean; albumId: string }[];
            unavailable: { id: string }[];
        };
        expect(body.stale).toBe(false);
        expect(body.tracks.map((track) => [track.id, track.available, track.isPending])).toEqual([
            ["contract-track-2", true, undefined],
            ["pending-contract-discovery-2", false, true],
        ]);
        // A MusicBrainz id, where the library's own id for this album is IDS.album.
        expect(body.tracks[0].albumId).toBe("22222222-2222-4222-8222-222222222221");
        expect(body.tracks[0].albumId).not.toBe(IDS.album);
        expect(body.unavailable.map((album) => album.id)).toEqual(["unavailable-contract-unavailable-1"]);
    });

    it("answers with empty lists, not an error, while Lidarr is not configured", async () => {
        const res = await asDevice("/api/releases/radar");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ upcoming: [], recent: [], monitoredArtistCount: 0, similarArtistCount: 0 });
        expect((await asDevice("/api/client/bootstrap")).body.capabilities.releaseRadar).toBe(false);
    });

    it("releases.radar: what the followed artists release, and released lately", async () => {
        const artist = { artistName: "Aurora Fields", artistId: 12, artistMbid: "11111111-1111-4111-8111-111111111111", monitored: true, grabbed: false };
        mockLidarr.monitored = [{ id: 12, name: "Aurora Fields", mbid: artist.artistMbid }];
        mockLidarr.calendar = [
            { ...artist, id: 501, title: "Second Light", albumMbid: "44444444-4444-4444-8444-444444444441", releaseDate: new Date(Date.now() + 14 * day).toISOString(), hasFile: false, coverUrl: "https://img.example.org/second-light.jpg" },
            { ...artist, id: 502, title: "Tidewater", albumMbid: PHASE5.releaseMbid, releaseDate: new Date(Date.now() - 6 * day).toISOString(), hasFile: false, coverUrl: null },
            // Out, and already in the library.
            { ...artist, id: 503, title: "First Light", albumMbid: "22222222-2222-4222-8222-222222222221", releaseDate: new Date(Date.now() - 20 * day).toISOString(), hasFile: true, coverUrl: null },
        ];
        const url = "/api/releases/radar";

        const body = holdToContract("releases.radar", await asDevice(url), { request: { path: url } }) as {
            upcoming: { title: string; status: string; canDownload: boolean }[];
            recent: { title: string; status: string; canDownload: boolean }[];
        };
        expect(body.upcoming).toMatchObject([{ title: "Second Light", status: "upcoming", canDownload: false }]);
        expect(body.recent).toMatchObject([
            { title: "Tidewater", status: "released", canDownload: true },
            { title: "First Light", status: "available", canDownload: false },
        ]);
    });

    it("releases.download.refused: an account that may not request albums", async () => {
        const res = await request(app).post(release).set(device).send(wanted);

        holdToContract("releases.download.refused", res, { request: { path: release, body: wanted } });
        expect(res.body.permission).toBe("canRequestAlbums");
        expect(mockAcquireAlbum).not.toHaveBeenCalled();
    });

    it("releases.download: an account that may, and asking twice starts one download", async () => {
        await prisma.user.update({ where: { id: IDS.user }, data: { canRequestAlbums: true } });
        // A download that is still running when the second request comes.
        mockAcquireAlbum.mockReturnValue(new Promise(() => {}));
        try {
            const res = await request(app).post(release).set(device).send(wanted);

            holdToContract("releases.download", res, { request: { path: release, body: wanted }, replace: { jobId: "contract-download-1" } });
            expect(mockAcquireAlbum).toHaveBeenCalledWith(
                { albumTitle: "Tidewater", artistName: "Aurora Fields", mbid: PHASE5.releaseMbid },
                { userId: IDS.user, existingJobId: res.body.jobId },
            );
            const again = await request(app).post(release).set(device).send(wanted);
            expect(again.body.jobId).toBe(res.body.jobId);
            expect(mockAcquireAlbum).toHaveBeenCalledTimes(1);
        } finally {
            await prisma.user.update({ where: { id: IDS.user }, data: { canRequestAlbums: false } });
            await prisma.downloadJob.deleteMany({ where: { userId: IDS.user } });
        }
    });
});

describe("finding music by its sound", () => {
    const first = soundTrack(1);
    const last = soundTrack(HEARD_TRACKS);
    const rounded = (value: number) => Math.round(value * 1000) / 1000;

    beforeAll(seedSoundLibrary);
    afterAll(wipeSoundLibrary);

    it("vibe.search.unavailable: the analyser does not answer", async () => {
        mockAnalyserHears.sound = null;
        const body = { query: "slow piano at night", limit: 5 };

        const res = await request(app).post("/api/vibe/search").set(device).send(body);

        holdToContract("vibe.search.unavailable", res, { request: { path: "/api/vibe/search", body } });
    });

    it("vibe.search: tracks that sound like a description, best first", async () => {
        // What the analyser makes of the words: here, a sound close to the third heard track, on the side of the fourth.
        mockAnalyserHears.sound = JSON.parse(soundVector(3.3));
        const body = { query: "  slow piano at night ", limit: 5 };

        const res = await request(app).post("/api/vibe/search").set(device).send(body);

        const found = holdToContract("vibe.search", res, {
            request: { path: "/api/vibe/search", body },
            // The last digits of a similarity depend on the machine's arithmetic.
            settle: (answer) => ({ ...answer, tracks: answer.tracks.map((track: { similarity: number }) => ({ ...track, similarity: rounded(track.similarity) })) }),
        }) as { query: string; tracks: { id: string; similarity: number }[] };
        expect(found.query).toBe("slow piano at night");
        expect(found.tracks).toHaveLength(5);
        expect(found.tracks.map((track) => track.id)).toEqual([3, 4, 2, 5, 1].map(soundTrack));
        expect(found.tracks[0].similarity).toBeGreaterThan(0.99);
        expect(found.tracks.map((track) => track.similarity)).toEqual([...found.tracks.map((track) => track.similarity)].sort((a, b) => b - a));
        expect((await request(app).post("/api/vibe/search").set(device).send({ query: "a" })).status).toBe(400);
    });

    it("vibe.path.not-analysed: one of the two ends has not been heard by the analyser", async () => {
        const body = { startTrackId: first, endTrackId: UNHEARD_TRACK };

        const res = await request(app).post("/api/vibe/path").set(device).send(body);

        holdToContract("vibe.path.not-analysed", res, { request: { path: "/api/vibe/path", body } });
    });

    it("vibe.path: a journey from one track to another, through the tracks between them", async () => {
        const body = { startTrackId: first, endTrackId: last, length: 6, mode: "smooth" };

        const res = await request(app).post("/api/vibe/path").set(device).send(body);

        const journey = holdToContract("vibe.path", res, {
            request: { path: "/api/vibe/path", body },
            settle: (answer) => ({
                ...answer,
                metadata: { ...answer.metadata, embeddingDistance: rounded(answer.metadata.embeddingDistance), averageStepSize: rounded(answer.metadata.averageStepSize) },
            }),
        }) as { startTrack: { id: string }; endTrack: { id: string }; path: { id: string }[]; metadata: { totalTracks: number } };
        expect(journey.startTrack.id).toBe(first);
        expect(journey.endTrack.id).toBe(last);
        // The ends are not in the path, and the path walks from the first sound to the last.
        expect(journey.path.map((track) => track.id)).toEqual([2, 3, 4, 5, 6, 7].map(soundTrack));
        expect(journey.metadata.totalTracks).toBe(8);
    });

    it("holds the length of a journey to 5 at the least, and refuses a journey to the same track", async () => {
        const short = await request(app).post("/api/vibe/path").set(device).send({ startTrackId: first, endTrackId: last, length: 1 });
        expect(short.body.path).toHaveLength(5);

        const same = await request(app).post("/api/vibe/path").set(device).send({ startTrackId: first, endTrackId: first });
        expect(same.status).toBe(400);
    });
});

describe("casting to a speaker", () => {
    const speaker = new FakeCastSpeaker();
    const mediaUrlSetting = process.env.CAST_MEDIA_URL;
    const play = (body: object) => request(app).post("/api/cast/play").set(device).send(body);
    const control = (body: object) => request(app).post("/api/cast/control").set(device).send(body);
    const status = async () => (await asDevice("/api/cast/status")).body;
    const until = async (reached: (now: { active: boolean; state: string }) => boolean) => {
        for (let tries = 0; tries < 250; tries++) {
            if (reached(await status())) return;
            await sleep(20);
        }
        throw new Error("The cast status never got there");
    };
    // The second track is the one with a file; the first is known to the library but its file is gone.
    const queue = {
        deviceId: PHASE6.speaker,
        trackIds: ["contract-track-3", IDS.track, "contract-track-2"],
        startIndex: 1,
        position: 0.5,
        mediaBase: PHASE6.mediaBase,
    };

    beforeAll(async () => {
        delete process.env.CAST_MEDIA_URL;
        endAllCastSessions();
        forgetScannedHosts();
        await wipeSpeakers();
        await speaker.listen();
    });
    afterAll(async () => {
        endAllCastSessions();
        await speaker.close();
        await wipeSpeakers();
        mockNetwork.announced = [];
        mockNetwork.answering = [];
        if (mediaUrlSetting !== undefined) process.env.CAST_MEDIA_URL = mediaUrlSetting;
    });

    it("cast.devices.none: nothing was added and nothing was found, which is an empty list and not an error", async () => {
        const url = "/api/cast/devices";

        expect(holdToContract("cast.devices.none", await asDevice(url), { request: { path: url } })).toEqual({ devices: [] });
    });

    it("cast.devices: the added speaker first, then what was found on the network the app says it is on", async () => {
        await seedSpeakers();
        mockNetwork.announced = ANNOUNCED_SPEAKERS;
        mockNetwork.answering = ANSWERING_SPEAKERS;
        const url = `/api/cast/devices?refresh=1&near=${PHASE6.near}`;

        const body = holdToContract("cast.devices", await asDevice(url), { request: { path: url } }) as {
            devices: { id: string; name: string; source: string }[];
        };

        expect(body.devices.map((entry) => [entry.id, entry.name, entry.source])).toEqual([
            [PHASE6.speaker, PHASE6.speakerName, "added"],
            ["mdns:0123456789abcdef0123456789abcdef", "Living Room TV", "found"],
            ["lan:192.168.1.20", "Soundbar", "found"],
            // A speaker that does not tell its name is named after its address.
            ["lan:192.168.1.21", "Speaker 192.168.1.21", "found"],
        ]);
        // Without `near`, and from an address that is no home network, that network is not looked at.
        const elsewhere = (await asDevice("/api/cast/devices")).body.devices.map((entry: { id: string }) => entry.id);
        expect(elsewhere).toEqual([PHASE6.speaker, "mdns:0123456789abcdef0123456789abcdef"]);
    });

    it("cast.status.idle: nothing is being cast", async () => {
        const url = "/api/cast/status";

        expect(holdToContract("cast.status.idle", await asDevice(url), { request: { path: url } })).toMatchObject({
            active: false,
            state: "ENDED",
            device: null,
            track: null,
            error: null,
        });
    });

    it("cast.play.invalid: a request the route does not take, with a code that says so", async () => {
        const body = { ...queue, trackIds: [] };

        holdToContract("cast.play.invalid", await play(body), { request: { path: "/api/cast/play", body } });
        // The most a cast takes is 1000 tracks, however long the account's queue may be.
        const tooMany = await play({ ...queue, trackIds: Array.from({ length: 1001 }, () => IDS.track), startIndex: 0 });
        expect([tooMany.status, tooMany.body.code]).toEqual([400, "CAST_INVALID_REQUEST"]);
        const noAddress = await play({ ...queue, mediaBase: "ftp://192.168.1.10/music" });
        expect([noAddress.status, noAddress.body.code]).toEqual([400, "CAST_INVALID_MEDIA_ADDRESS"]);
        expect(speaker.received).toEqual([]);
    });

    it("cast.play.device-gone: a speaker the server does not know (any more)", async () => {
        // An address no search has found is not a speaker, whatever the id says.
        const body = { ...queue, deviceId: "lan:192.168.1.77" };

        holdToContract("cast.play.device-gone", await play(body), { request: { path: "/api/cast/play", body } });
    });

    it("cast.play.nothing-castable: none of the tracks has a file, so the speaker is never asked", async () => {
        // The speaker's address still leads nowhere: an attempt to reach it would not answer like this.
        const body = { ...queue, trackIds: ["contract-track-3", "no-such-track"], startIndex: 0 };

        const refused = holdToContract("cast.play.nothing-castable", await play(body), { request: { path: "/api/cast/play", body } });

        expect(refused).toEqual({ error: "None of these songs can be cast", code: "CAST_NOTHING_CASTABLE" });
    });

    it("cast.play.unreachable: the speaker is switched off", async () => {
        await speakerAnswersAt(await closedPort());

        const refused = holdToContract("cast.play.unreachable", await play(queue), { request: { path: "/api/cast/play", body: queue } });

        expect(refused).toEqual({
            error: "Could not reach Kitchen. Check that it is on and on the same network as Kima.",
            code: "CAST_UNREACHABLE",
        });
        expect(await status()).toMatchObject({ active: false, error: null });
    });

    it("cast.play: the queue goes to the speaker, which fetches the audio itself with a ticket of its own", async () => {
        await speakerAnswersAt(speaker.port);

        const body = holdToContract("cast.play", await play(queue), { request: { path: "/api/cast/play", body: queue } });

        // The track whose file is gone was left out, so the start track is first of two.
        expect(body).toMatchObject({
            active: true,
            device: { id: PHASE6.speaker, name: PHASE6.speakerName },
            state: "BUFFERING",
            index: 0,
            queueLength: 2,
            track: { id: IDS.track, title: "Daybreak", artist: "Aurora Fields", album: "First Light", coverUrl: `native:${COVER_FILE}` },
            position: 0.5,
            volume: 0.4,
        });
        const [load] = speaker.asked("LOAD");
        expect(load.currentTime).toBe(0.5);
        expect(load.queueData.items.map((item: { media: { customData: { trackId: string } } }) => item.media.customData.trackId)).toEqual([
            IDS.track,
            "contract-track-2",
        ]);
        // What the speaker was given works without a key, and only for audio and pictures.
        const { contentUrl, contentType, metadata } = load.queueData.items[0].media;
        expect(contentUrl.startsWith(`${PHASE6.mediaBase}/api/library/tracks/${IDS.track}/stream?quality=original&token=`)).toBe(true);
        expect(contentType).toBe("audio/wav");
        const audio = await request(app).get(contentUrl.slice(PHASE6.mediaBase.length));
        expect([audio.status, audio.headers["content-type"]]).toEqual([200, "audio/wav"]);
        const picture = await request(app).get(metadata.images[0].url.slice(PHASE6.mediaBase.length));
        expect([picture.status, picture.headers["content-type"]]).toEqual([200, "image/png"]);
        const ticket = new URL(contentUrl).searchParams.get("token");
        expect((await request(app).get(`/api/cast/status?token=${ticket}`)).status).toBe(401);
    });

    it("cast.status: what the speaker plays, the same for every device of the account", async () => {
        speaker.report("PLAYING", 12);
        await until((now) => now.state === "PLAYING");
        const url = "/api/cast/status";
        const res = await asDevice(url);

        // While it plays the place moves on with the clock, so the example holds the place the speaker named.
        expect(res.body.position).toBeGreaterThanOrEqual(12);
        expect(res.body.position).toBeLessThan(14);
        expect(holdToContract("cast.status", res, { request: { path: url }, replace: { position: 12 } })).toMatchObject({
            active: true,
            state: "PLAYING",
            track: { id: IDS.track },
        });
        // The owner's browser is another remote for the same session.
        expect((await request(app).get(url).set(browser)).body).toMatchObject({ active: true, device: { id: PHASE6.speaker } });
    });

    it("cast.control: a command is carried out by the speaker, and the answer is the status after it", async () => {
        const body = { action: "pause" };

        expect(holdToContract("cast.control", await control(body), { request: { path: "/api/cast/control", body } })).toMatchObject({
            state: "PAUSED",
            position: 12,
        });
        expect((await control({ action: "next" })).body).toMatchObject({ index: 1, track: { id: "contract-track-2", title: "Fields (Morning Version)" }, position: 0 });
        expect((await control({ action: "seek", value: 30 })).body).toMatchObject({ index: 1, position: 30 });
        expect((await control({ action: "previous" })).body).toMatchObject({ index: 1, position: 0 });
        expect((await control({ action: "previous" })).body).toMatchObject({ index: 0, track: { id: IDS.track } });
        expect((await control({ action: "volume", value: 0.25 })).body).toMatchObject({ volume: 0.25 });
        // A level outside 0 to 1 is brought back into it.
        expect((await control({ action: "volume", value: 7 })).body).toMatchObject({ volume: 1 });
        expect((await control({ action: "play" })).body).toMatchObject({ state: "PLAYING" });
    });

    it("cast.queue: other songs after the playing one, and repeat, without a break in that song", async () => {
        const loads = speaker.asked("LOAD").length;
        const body = { trackIds: ["contract-track-2", IDS.track], repeat: "all" };

        const answer = holdToContract("cast.queue", await request(app).post("/api/cast/queue").set(device).send(body), {
            request: { path: "/api/cast/queue", body },
            replace: { position: 12 },
        });

        // The playing song is second in the new list, so it is the last of the queue now.
        expect(answer).toMatchObject({ active: true, index: 1, queueLength: 2, track: { id: IDS.track }, repeat: "all" });
        expect(speaker.asked("LOAD")).toHaveLength(loads);
        for (const wrong of [{}, { repeat: "sometimes" }, { trackIds: [] }, { trackIds: [IDS.track], extra: true }]) {
            const res = await request(app).post("/api/cast/queue").set(device).send(wrong);
            expect([res.status, res.body.code]).toEqual([400, "CAST_INVALID_REQUEST"]);
        }
        const none = await request(app).post("/api/cast/queue").set(device).send({ trackIds: ["no-such-track"] });
        expect([none.status, none.body.code]).toEqual([409, "CAST_NOTHING_CASTABLE"]);
        // Back to the queue the next examples expect.
        const back = await request(app).post("/api/cast/queue").set(device).send({ trackIds: [IDS.track, "contract-track-2"], repeat: "off" });
        expect(back.body).toMatchObject({ index: 0, queueLength: 2, repeat: "off" });
    });

    it("cast.control.invalid: a seek without a place is refused before the speaker hears of it", async () => {
        const before = speaker.received.length;
        const body = { action: "seek" };

        const refused = holdToContract("cast.control.invalid", await control(body), { request: { path: "/api/cast/control", body } });

        expect(refused).toEqual({ error: "Invalid position", code: "CAST_INVALID_REQUEST" });
        for (const wrong of [{ action: "seek", value: -1 }, { action: "volume" }, { action: "explode" }, { action: "pause", extra: true }]) {
            const res = await control(wrong);
            expect([res.status, res.body.code]).toEqual([400, "CAST_INVALID_REQUEST"]);
        }
        expect(speaker.received.length).toBe(before);
        expect(await status()).toMatchObject({ active: true, state: "PLAYING" });
    });

    it("cast.stop: the speaker is told to stop, and stopping twice is the same answer", async () => {
        const url = "/api/cast/stop";

        const body = holdToContract("cast.stop", await request(app).post(url).set(device), { request: { path: url } });

        expect(body).toMatchObject({ active: false, state: "ENDED", device: null, track: null, position: 0, error: null });
        expect(speaker.asked("STOP")).toHaveLength(1);
        const again = await request(app).post(url).set(device);
        expect([again.status, again.body.active]).toEqual([200, false]);
        expect(speaker.asked("STOP")).toHaveLength(1);
    });

    it("cast.control.not-casting: a command without a session, answered with the status as it is", async () => {
        const body = { action: "pause" };

        const refused = holdToContract("cast.control.not-casting", await control(body), { request: { path: "/api/cast/control", body } });

        expect(refused).toMatchObject({ error: "Nothing is being cast", code: "CAST_NOT_ACTIVE", status: { active: false } });
    });

    it("cast.queue.not-casting: a queue without a session, answered with the status as it is", async () => {
        const body = { repeat: "all" };

        const refused = holdToContract("cast.queue.not-casting", await request(app).post("/api/cast/queue").set(device).send(body), {
            request: { path: "/api/cast/queue", body },
        });

        expect(refused).toMatchObject({ error: "Nothing is being cast", code: "CAST_NOT_ACTIVE", status: { active: false } });
    });

    it("cast.status.ended: the speaker ended the session itself, and the status says why until the next play or stop", async () => {
        expect((await play(queue)).status).toBe(200);
        speaker.stopOnTheSpeaker();
        await until((now) => !now.active);
        const url = "/api/cast/status";

        expect(holdToContract("cast.status.ended", await asDevice(url), { request: { path: url } })).toMatchObject({
            active: false,
            state: "ENDED",
            error: "Casting was stopped on the speaker",
        });
        await request(app).post("/api/cast/stop").set(device);
        expect(await status()).toMatchObject({ active: false, error: null });
    });

    it("keeps one account's session out of reach of another", async () => {
        expect((await play(queue)).status).toBe(200);
        const other = await prisma.user.create({
            data: { username: "contract-other-listener", passwordHash: (await prisma.user.findUniqueOrThrow({ where: { id: IDS.user } })).passwordHash },
        });
        const login = await request(app).post("/api/auth/login").send({ username: other.username, password: CONTRACT_PASSWORD });
        const stranger = { Authorization: `Bearer ${login.body.token}` };

        expect((await request(app).get("/api/cast/status").set(stranger)).body).toMatchObject({ active: false, device: null });
        const refused = await request(app).post("/api/cast/control").set(stranger).send({ action: "pause" });
        expect([refused.status, refused.body.code]).toEqual([409, "CAST_NOT_ACTIVE"]);
        await request(app).post("/api/cast/stop").set(stranger);
        expect(await status()).toMatchObject({ active: true });
        // Adding and removing speakers is for an administrator, and never for an app's own key.
        expect((await request(app).post("/api/cast/devices").set(device).send({ host: "192.168.1.60" })).status).toBe(403);
        expect((await request(app).delete(`/api/cast/devices/${PHASE6.speaker}`).set(device)).status).toBe(403);
        await request(app).post("/api/cast/stop").set(device);
    });
});

describe("refusals", () => {
    it("error.not-signed-in: no key, and a key that does not exist, both get 401", async () => {
        const res = await request(app).get("/api/library/albums");

        holdToContract("error.not-signed-in", res, { request: { path: "/api/library/albums" } });
        expect((await request(app).get("/api/library/albums").set("X-API-Key", "not a key")).status).toBe(401);
    });

    it("error.not-found", async () => {
        const res = await asDevice("/api/library/albums/no-such-album");

        holdToContract("error.not-found", res, { request: { path: "/api/library/albums/no-such-album" } });
    });

    it("error.not-an-api-key: a refusal with a code a client can act on", async () => {
        const res = await request(app).get("/api/api-keys/current").set(browser);

        holdToContract("error.not-an-api-key", res, { request: { path: "/api/api-keys/current" } });
        expect(res.body.code).toBe("NOT_AN_API_KEY");
    });
});

// Last: after this the device is signed out.
describe("signing out", () => {
    it("api-keys.current.remove: the device removes its own key, which then stops working", async () => {
        const res = await request(app).delete("/api/api-keys/current").set(device);

        holdToContract("api-keys.current.remove", res, { request: { path: "/api/api-keys/current" } });
        expect((await asDevice("/api/client/bootstrap")).status).toBe(401);
    });
});
