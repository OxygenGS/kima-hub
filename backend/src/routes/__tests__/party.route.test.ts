// Party mode, through the real routes and a real database. Guest replies are
// compared whole, with every expected key written out, so a field that is not
// listed (a path, a user id, a raw token) fails the test.

jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, res: any, next: any) => {
        const id = req.headers["x-test-user"];
        if (!id) return res.status(401).json({ error: "Not authenticated" });
        req.user = { id, username: id, role: "user" };
        next();
    },
}));

const mockCoverFile = require("path").join(require("os").tmpdir(), `party-cover-${process.pid}.jpg`);
jest.mock("../../services/imageStorage", () => ({
    getLocalImagePath: (id: string) => (id === "native:albums/party.jpg" ? mockCoverFile : null),
    getResizedImagePath: () => null,
    getCanonicalCoverFilePath: () => null,
    detectImageFileContentType: jest.requireActual("../../services/imageStorage").detectImageFileContentType,
}));

import fs from "fs";
import express from "express";
import request from "supertest";
import { createHash } from "crypto";
import { prisma } from "../../utils/db";
import { eventBus } from "../../services/eventBus";
import partyRoutes from "../party";
import partyJoinRoutes, { PARTY_RATE_LIMITS } from "../partyJoin";

const TAG = "zz-party-mode";
const HOST = `${TAG}-host`;
const OTHER = `${TAG}-other`;

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/party/join", partyJoinRoutes);
app.use("/api/party", partyRoutes);

// Each test talks from its own address so the per-address limits never leak between tests.
let ipCounter = 10;
const nextIp = () => `10.9.0.${ipCounter++}`;

const asHost = (user = HOST) => ({ "x-test-user": user });

let artistId: string;
let libraryAlbumId: string;
let discoverAlbumId: string;
const playable: string[] = [];
let missingTrack: string;
let corruptTrack: string;
let discoverTrack: string;

const COVER = "native:albums/party.jpg";

async function startParty(body: Record<string, unknown> = {}, user = HOST) {
    const res = await request(app).post("/api/party").set(asHost(user)).send(body);
    expect(res.status).toBe(201);
    return res.body as { id: string; token: string; joinPath: string; expiresAt: string; settings: Record<string, unknown> };
}

function guestCookie(res: request.Response): string {
    const header = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
    const cookie = header.find((c) => c.startsWith("kima_party_guest="));
    if (!cookie) throw new Error("no guest cookie issued");
    return cookie.split(";")[0];
}

async function join(token: string, ip = nextIp()) {
    const res = await request(app).get(`/api/party/join/${token}`).set("X-Forwarded-For", ip);
    expect(res.status).toBe(200);
    return { cookie: guestCookie(res), ip, body: res.body };
}

const ask = (token: string, cookie: string, ip: string, trackId: string, guestName?: string) =>
    request(app)
        .post(`/api/party/join/${token}/requests`)
        .set("Cookie", cookie)
        .set("X-Forwarded-For", ip)
        .send({ trackId, guestName });

beforeAll(async () => {
    fs.writeFileSync(mockCoverFile, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    await prisma.user.deleteMany({ where: { username: { in: [HOST, OTHER] } } });
    await prisma.artist.deleteMany({ where: { identityKey: TAG } });
    await prisma.user.create({ data: { id: HOST, username: HOST, passwordHash: "x" } });
    await prisma.user.create({ data: { id: OTHER, username: OTHER, passwordHash: "x" } });
    artistId = (await prisma.artist.create({ data: { name: "Party Artist", normalizedName: TAG, identityKey: TAG } })).id;
    libraryAlbumId = (
        await prisma.album.create({
            data: { rgMbid: `${TAG}-lib`, artistId, title: "Party Album", primaryType: "Album", coverUrl: COVER, location: "LIBRARY", identityKey: `${TAG}-lib` },
        })
    ).id;
    discoverAlbumId = (
        await prisma.album.create({
            data: { rgMbid: `${TAG}-disc`, artistId, title: "Suggested Album", primaryType: "Album", coverUrl: COVER, location: "DISCOVER", identityKey: `${TAG}-disc` },
        })
    ).id;
    const track = (albumId: string, n: number, title: string, extra: Record<string, unknown> = {}) =>
        prisma.track.create({
            data: {
                albumId,
                title,
                trackNo: n,
                duration: 200 + n,
                filePath: `/secret/server/path/${TAG}/${albumId}/${n}.flac`,
                fileModified: new Date(),
                fileSize: 7654321,
                analysisError: "a private analysis error",
                ...extra,
            },
        });
    for (let n = 1; n <= 8; n++) playable.push((await track(libraryAlbumId, n, `Zebrafunk Song ${n}`)).id);
    missingTrack = (await track(libraryAlbumId, 20, "Zebrafunk Missing", { missingSince: new Date() })).id;
    corruptTrack = (await track(libraryAlbumId, 21, "Zebrafunk Corrupt", { corrupt: true })).id;
    discoverTrack = (await track(discoverAlbumId, 1, "Zebrafunk Suggested")).id;
});

afterEach(() => {
    jest.restoreAllMocks();
});

afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [HOST, OTHER] } } });
    await prisma.artist.deleteMany({ where: { id: artistId } });
    fs.rmSync(mockCoverFile, { force: true });
});

describe("host: start, rotate, close", () => {
    it("returns the raw token once and stores only its sha256", async () => {
        const party = await startParty({ name: "  Friday‮  night ", hours: 2, maxPendingPerGuest: 4 });

        expect(party).toEqual({
            id: expect.any(String),
            token: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/),
            joinPath: `/party/${party.token}`,
            expiresAt: expect.any(String),
            settings: { name: "Friday night", requireApproval: true, maxPendingPerGuest: 4 },
        });
        const hours = (new Date(party.expiresAt).getTime() - Date.now()) / 3600_000;
        expect(hours).toBeGreaterThan(1.9);
        expect(hours).toBeLessThanOrEqual(2);

        const row = await prisma.partySession.findUniqueOrThrow({ where: { id: party.id } });
        expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
        expect(row.tokenHash).not.toBe(party.token);
        expect(row.tokenHash).toBe(createHash("sha256").update(party.token).digest("hex"));
        expect(JSON.stringify(row)).not.toContain(party.token);

        const current = await request(app).get("/api/party/current").set(asHost());
        expect(current.status).toBe(200);
        expect(current.headers["cache-control"]).toBe("private, no-store");
        expect(current.text).not.toContain(party.token);
        expect(current.body).toEqual({
            party: {
                id: party.id,
                name: "Friday night",
                requireApproval: true,
                maxPendingPerGuest: 4,
                expiresAt: party.expiresAt,
                createdAt: expect.any(String),
            },
            requests: [],
        });
    });

    it("rejects out-of-range settings", async () => {
        for (const body of [{ hours: 13 }, { hours: 0 }, { maxPendingPerGuest: 11 }, { maxPendingPerGuest: 1.5 }, { requireApproval: "yes" }, { name: 5 }]) {
            const res = await request(app).post("/api/party").set(asHost()).send(body);
            expect(res.status).toBe(400);
        }
    });

    it("keeps one open party per host: starting a new one ends the old", async () => {
        const first = await startParty();
        const second = await startParty();

        expect((await prisma.partySession.findUniqueOrThrow({ where: { id: first.id } })).closedAt).not.toBeNull();
        expect((await request(app).get(`/api/party/join/${first.token}`).set("X-Forwarded-For", nextIp())).status).toBe(410);
        expect((await request(app).get(`/api/party/join/${second.token}`).set("X-Forwarded-For", nextIp())).status).toBe(200);
        expect(await prisma.partySession.count({ where: { hostUserId: HOST, closedAt: null } })).toBe(1);
    });

    it("rotating the link invalidates the old token", async () => {
        const party = await startParty();
        const res = await request(app).post(`/api/party/${party.id}/rotate`).set(asHost());

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ id: party.id, token: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/), joinPath: `/party/${res.body.token}`, expiresAt: party.expiresAt });
        expect(res.body.token).not.toBe(party.token);
        expect((await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", nextIp())).status).toBe(404);
        expect((await request(app).get(`/api/party/join/${res.body.token}`).set("X-Forwarded-For", nextIp())).status).toBe(200);
    });

    it("closing ends the party for guests with 410", async () => {
        const party = await startParty();
        const closed = await request(app).post(`/api/party/${party.id}/close`).set(asHost());

        expect(closed.status).toBe(200);
        const res = await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", nextIp());
        expect(res.status).toBe(410);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect((await request(app).get("/api/party/current").set(asHost())).body).toEqual({ party: null, requests: [] });
    });

    it("an anonymous caller cannot use the host routes", async () => {
        expect((await request(app).post("/api/party").send({})).status).toBe(401);
        expect((await request(app).get("/api/party/current")).status).toBe(401);
    });
});

describe("guest: token lookup", () => {
    it("404 for unknown and malformed tokens, 410 once expired", async () => {
        const ip = nextIp();
        expect((await request(app).get(`/api/party/join/${"A".repeat(32)}`).set("X-Forwarded-For", ip)).status).toBe(404);
        expect((await request(app).get("/api/party/join/short").set("X-Forwarded-For", ip)).status).toBe(404);

        const party = await startParty();
        await prisma.partySession.update({ where: { id: party.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
        const expired = await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", nextIp());
        expect(expired.status).toBe(410);
        expect((await request(app).get(`/api/party/join/${party.token}/search?q=zebrafunk`).set("X-Forwarded-For", nextIp())).status).toBe(410);
    });

    it("issues an httpOnly, SameSite=Lax guest cookie scoped to the join API, and the whole reply is allow-listed", async () => {
        const party = await startParty({ name: "Garden" });
        const res = await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", nextIp());

        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        const cookie = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("kima_party_guest="))!;
        expect(cookie).toMatch(/^kima_party_guest=[A-Za-z0-9_-]{22};/);
        expect(cookie).toContain("HttpOnly");
        expect(cookie).toContain("SameSite=Lax");
        expect(cookie).toContain("Path=/api/party/join");
        expect(cookie).toMatch(/Max-Age=\d+/);
        expect(res.body).toEqual({
            name: "Garden",
            hostName: HOST,
            requireApproval: true,
            maxPendingPerGuest: 3,
            expiresAt: party.expiresAt,
            yourRequests: [],
        });

        // A guest that already has a cookie keeps it.
        const again = await request(app).get(`/api/party/join/${party.token}`).set("Cookie", cookie.split(";")[0]).set("X-Forwarded-For", nextIp());
        expect(again.headers["set-cookie"]).toBeUndefined();
    });

    it("limits wrong token guesses per address", async () => {
        const party = await startParty();
        const ip = nextIp();
        for (let i = 0; i < 30; i++) {
            expect((await request(app).get(`/api/party/join/${"B".repeat(31)}${i % 10}`).set("X-Forwarded-For", ip)).status).toBe(404);
        }
        expect((await request(app).get(`/api/party/join/${"C".repeat(32)}`).set("X-Forwarded-For", ip)).status).toBe(429);
        // The address is locked out even for a real token; another address is not.
        expect((await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", ip)).status).toBe(429);
        expect((await request(app).get(`/api/party/join/${party.token}`).set("X-Forwarded-For", nextIp())).status).toBe(200);
    });
});

describe("guest: search and covers", () => {
    it("finds only playable library tracks and returns only the listed fields", async () => {
        const party = await startParty();
        const res = await request(app).get(`/api/party/join/${party.token}/search`).query({ q: "zebrafunk" }).set("X-Forwarded-For", nextIp());

        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.body).toEqual({
            tracks: playable.map((id, i) => ({
                id,
                title: `Zebrafunk Song ${i + 1}`,
                artist: "Party Artist",
                album: "Party Album",
                duration: 201 + i,
                coverPath: `/api/party/join/${party.token}/cover/${id}`,
            })),
        });
        for (const hidden of [missingTrack, corruptTrack, discoverTrack, "/secret/server/path", "a private analysis error", "7654321", HOST, "LIBRARY", "native:"]) {
            expect(res.text).not.toContain(hidden);
        }
    });

    it("matches artist and album words and falls back to substrings", async () => {
        const party = await startParty();
        const byArtist = await request(app).get(`/api/party/join/${party.token}/search`).query({ q: "party artist song 3" }).set("X-Forwarded-For", nextIp());
        expect(byArtist.body.tracks.map((t: { id: string }) => t.id)).toEqual([playable[2]]);

        const substring = await request(app).get(`/api/party/join/${party.token}/search`).query({ q: "brafun" }).set("X-Forwarded-For", nextIp());
        expect(substring.body.tracks).toHaveLength(playable.length);
        expect(substring.text).not.toContain(discoverTrack);

        const wildcard = await request(app).get(`/api/party/join/${party.token}/search`).query({ q: "%_" }).set("X-Forwarded-For", nextIp());
        expect(wildcard.status).toBe(200);
        expect(wildcard.body.tracks).toEqual([]);
    });

    it("rejects queries shorter than 2 or longer than 80 characters", async () => {
        const party = await startParty();
        for (const q of ["", "a", "x".repeat(81)]) {
            const res = await request(app).get(`/api/party/join/${party.token}/search`).query({ q }).set("X-Forwarded-For", nextIp());
            expect(res.status).toBe(400);
        }
    });

    it("serves the cover of a playable track only", async () => {
        const party = await startParty();
        const ok = await request(app).get(`/api/party/join/${party.token}/cover/${playable[0]}`).set("X-Forwarded-For", nextIp());
        expect(ok.status).toBe(200);
        expect(ok.headers["content-type"]).toBe("image/jpeg");
        expect(ok.headers["cache-control"]).toBe("private, no-store");

        for (const id of [discoverTrack, missingTrack, corruptTrack, "nope"]) {
            const res = await request(app).get(`/api/party/join/${party.token}/cover/${id}`).set("X-Forwarded-For", nextIp());
            expect(res.status).toBe(404);
        }
    });
});

describe("guest requests", () => {
    it("refuses tracks that are not playable library tracks", async () => {
        const party = await startParty();
        const guest = await join(party.token);
        for (const id of [discoverTrack, missingTrack, corruptTrack, "does-not-exist"]) {
            expect((await ask(party.token, guest.cookie, guest.ip, id)).status).toBe(404);
        }
        expect((await ask(party.token, guest.cookie, guest.ip, "")).status).toBe(400);
    });

    it("enforces the per-guest pending limit, per guest", async () => {
        const party = await startParty({ maxPendingPerGuest: 2 });
        const a = await join(party.token);
        const b = await join(party.token);

        expect((await ask(party.token, a.cookie, a.ip, playable[0])).status).toBe(201);
        expect((await ask(party.token, a.cookie, a.ip, playable[1])).status).toBe(201);
        const third = await ask(party.token, a.cookie, a.ip, playable[2]);
        expect(third.status).toBe(429);
        expect(third.body.code).toBe("GUEST_LIMIT");
        expect((await ask(party.token, b.cookie, b.ip, playable[2])).status).toBe(201);
    });

    it("dedupes a song already pending or accepted in this party", async () => {
        const party = await startParty();
        const a = await join(party.token);
        const b = await join(party.token);

        const first = await ask(party.token, a.cookie, a.ip, playable[3], "Ann");
        expect(first.status).toBe(201);
        expect(first.body).toEqual({ id: expect.any(String), status: "PENDING" });
        const dup = await ask(party.token, b.cookie, b.ip, playable[3], "Bob");
        expect(dup.status).toBe(200);
        expect(dup.body).toEqual({ id: first.body.id, status: "PENDING" });
        expect(await prisma.partyRequest.count({ where: { sessionId: party.id } })).toBe(1);

        // Once declined, the song may be asked for again.
        await request(app).post(`/api/party/${party.id}/requests/${first.body.id}/decline`).set(asHost()).expect(200);
        expect((await ask(party.token, b.cookie, b.ip, playable[3])).status).toBe(201);
    });

    it("approval flow: the host sees the request live, accepts it once, and the guest sees the status", async () => {
        const party = await startParty();
        const guest = await join(party.token);
        const emit = jest.spyOn(eventBus, "emit");

        const created = await ask(party.token, guest.cookie, guest.ip, playable[4], " Ann\u0000 ");
        expect(created.status).toBe(201);
        expect(emit).toHaveBeenCalledWith({
            type: "party:request-new",
            userId: HOST,
            payload: { partyId: party.id, requestId: created.body.id, trackId: playable[4] },
        });

        const current = await request(app).get("/api/party/current").set(asHost());
        expect(current.body.requests).toEqual([
            {
                id: created.body.id,
                status: "PENDING",
                guestName: "Ann",
                createdAt: expect.any(String),
                decidedAt: null,
                track: { id: playable[4], title: "Zebrafunk Song 5", artist: "Party Artist", album: "Party Album", duration: 205, coverUrl: COVER },
            },
        ]);
        expect(current.text).not.toContain(guest.cookie.split("=")[1]);

        const accepted = await request(app).post(`/api/party/${party.id}/requests/${created.body.id}/accept`).set(asHost());
        expect(accepted.status).toBe(200);
        expect(accepted.body).toEqual({ id: created.body.id, status: "ACCEPTED" });
        expect(emit).toHaveBeenCalledWith({
            type: "party:request-accepted",
            userId: HOST,
            payload: { partyId: party.id, requestId: created.body.id, trackId: playable[4] },
        });
        expect((await request(app).post(`/api/party/${party.id}/requests/${created.body.id}/accept`).set(asHost())).status).toBe(409);
        expect((await request(app).post(`/api/party/${party.id}/requests/${created.body.id}/decline`).set(asHost())).status).toBe(409);

        const view = await request(app).get(`/api/party/join/${party.token}`).set("Cookie", guest.cookie).set("X-Forwarded-For", guest.ip);
        expect(view.body.yourRequests).toEqual([
            { id: created.body.id, status: "ACCEPTED", track: { title: "Zebrafunk Song 5", artist: "Party Artist", album: "Party Album" } },
        ]);
    });

    it("auto-accept: requests are accepted at once and the host is told to queue them", async () => {
        const party = await startParty({ requireApproval: false, maxPendingPerGuest: 1 });
        const guest = await join(party.token);
        const emit = jest.spyOn(eventBus, "emit");

        const res = await ask(party.token, guest.cookie, guest.ip, playable[5]);
        expect(res.status).toBe(201);
        expect(res.body).toEqual({ id: expect.any(String), status: "ACCEPTED" });
        expect(emit).toHaveBeenCalledWith({
            type: "party:request-accepted",
            userId: HOST,
            payload: { partyId: party.id, requestId: res.body.id, trackId: playable[5] },
        });
        // The per-guest cap still applies to recent auto-accepted requests.
        expect((await ask(party.token, guest.cookie, guest.ip, playable[6])).status).toBe(429);
    });

    it("the queued claim succeeds for exactly one host tab", async () => {
        const party = await startParty({ requireApproval: false });
        const guest = await join(party.token);
        const { body } = await ask(party.token, guest.cookie, guest.ip, playable[7]);

        const claims = await Promise.all([
            request(app).post(`/api/party/${party.id}/requests/${body.id}/queued`).set(asHost()),
            request(app).post(`/api/party/${party.id}/requests/${body.id}/queued`).set(asHost()),
        ]);
        expect(claims.map((c) => c.status)).toEqual([200, 200]);
        expect(claims.map((c) => c.body.claimed).sort()).toEqual([false, true]);
        const again = await request(app).post(`/api/party/${party.id}/requests/${body.id}/queued`).set(asHost());
        expect(again.body).toEqual({ claimed: false, status: "QUEUED" });
    });

    it("a pending request cannot be claimed for the queue", async () => {
        const party = await startParty();
        const guest = await join(party.token);
        const { body } = await ask(party.token, guest.cookie, guest.ip, playable[0]);
        const claim = await request(app).post(`/api/party/${party.id}/requests/${body.id}/queued`).set(asHost());
        expect(claim.body).toEqual({ claimed: false, status: "PENDING" });
    });

    it("caps requests per address", async () => {
        const party = await startParty({ maxPendingPerGuest: 10 });
        const guest = await join(party.token);
        const statuses: number[] = [];
        const max = PARTY_RATE_LIMITS.requests;
        for (let i = 0; i <= max; i++) statuses.push((await ask(party.token, guest.cookie, guest.ip, "does-not-exist")).status);
        expect(statuses.slice(0, max).every((s) => s === 404)).toBe(true);
        expect(statuses[max]).toBe(429);
    });
});

describe("host isolation", () => {
    it("another user cannot see, decide, claim, rotate or close someone else's party", async () => {
        const party = await startParty();
        const guest = await join(party.token);
        const { body } = await ask(party.token, guest.cookie, guest.ip, playable[1]);

        expect((await request(app).get("/api/party/current").set(asHost(OTHER))).body).toEqual({ party: null, requests: [] });
        for (const path of [
            `/api/party/${party.id}/requests/${body.id}/accept`,
            `/api/party/${party.id}/requests/${body.id}/decline`,
            `/api/party/${party.id}/requests/${body.id}/queued`,
            `/api/party/${party.id}/rotate`,
            `/api/party/${party.id}/close`,
        ]) {
            expect((await request(app).post(path).set(asHost(OTHER))).status).toBe(404);
        }
        expect((await request(app).patch(`/api/party/${party.id}`).set(asHost(OTHER)).send({ name: "x" })).status).toBe(404);
        expect((await prisma.partyRequest.findUniqueOrThrow({ where: { id: body.id } })).status).toBe("PENDING");
        expect((await prisma.partySession.findUniqueOrThrow({ where: { id: party.id } })).closedAt).toBeNull();
    });

    it("a request id from another party is not found", async () => {
        const mine = await startParty();
        const theirs = await startParty({}, OTHER);
        const guest = await join(theirs.token);
        const { body } = await ask(theirs.token, guest.cookie, guest.ip, playable[2]);
        expect((await request(app).post(`/api/party/${mine.id}/requests/${body.id}/accept`).set(asHost())).status).toBe(404);
        await request(app).post(`/api/party/${theirs.id}/close`).set(asHost(OTHER)).expect(200);
    });
});
