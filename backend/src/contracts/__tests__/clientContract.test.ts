// The client contract, held against the server. Each test signs in the way an installed app does, calls a
// real route on a real database with a small fixed library, checks the answer against its schema, and
// compares it with the example kept in apps/shared/contract/fixtures. The Android build parses those same
// files with the app's own models, so a change that would break an installed app fails here first.
//
// Only the outside world is replaced: Lidarr and Deezer, which the album page asks for missing tracks.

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
jest.mock("../../services/lidarr", () => ({
    lidarrService: { getMissingTracksByAlbumMbid: jest.fn().mockResolvedValue([]) },
}));
jest.mock("../../services/deezer", () => ({
    deezerService: { getTrackPreview: jest.fn().mockResolvedValue(null) },
}));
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
        },
    };
});
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import express from "express";
import request from "supertest";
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
import { redisClient } from "../../utils/redis";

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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the owner's browser holds: a bearer token from the web sign-in. */
let browser: { Authorization: string };
/** What the app holds after linking: its own key, and nothing else. */
let device: { "X-API-Key": string };

const asDevice = (url: string) => request(app).get(url).set(device);

beforeAll(async () => {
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
