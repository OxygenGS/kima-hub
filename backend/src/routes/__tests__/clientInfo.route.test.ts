// What an installed app reads first. Real database, real routes and middleware.
// /info must answer without a sign-in and leak nothing; /bootstrap must describe the caller as the
// server itself would judge them, and name the API key a device is signed in with.

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { APP_VERSION } from "../../config";
import { CLIENT_API_LEVEL, MIN_CLIENT_API_LEVEL } from "../../contracts/apiLevel";
import { createApiKey } from "../../services/users/apiKeyStore";
import { encryptField } from "../../utils/encryption";
import { invalidateSystemSettingsCache } from "../../utils/systemSettings";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";
import clientRoutes from "../client";

jest.setTimeout(60_000);

const PREFIX = "zz-client-";
const PASSWORD = "the right password";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client", clientRoutes);

let users = 0;
async function user(data: Record<string, unknown> = {}) {
    users++;
    return prisma.user.create({
        data: { username: `${PREFIX}${users}`, passwordHash: await bcrypt.hash(PASSWORD, 4), ...data },
    });
}

async function wipe() {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.brandingSettings.deleteMany({});
}

beforeEach(wipe);
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("GET /api/client/info", () => {
    it("answers without a sign-in with the product, version and API level", async () => {
        const res = await request(app).get("/api/client/info");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            product: "kima-hub",
            version: APP_VERSION,
            apiLevel: CLIENT_API_LEVEL,
            minClientApiLevel: MIN_CLIENT_API_LEVEL,
            instanceName: "Kima",
            signIn: { deviceLink: true, password: true },
        });
        expect(res.headers["cache-control"]).toBe("no-store");
    });

    it("shows the name the administrator gave this server", async () => {
        await prisma.brandingSettings.create({ data: { id: "default", name: "Huiskamer" } });

        const res = await request(app).get("/api/client/info");

        expect(res.body.instanceName).toBe("Huiskamer");
    });

    it("never serves a level below the oldest client it supports", () => {
        expect(MIN_CLIENT_API_LEVEL).toBeGreaterThanOrEqual(1);
        expect(MIN_CLIENT_API_LEVEL).toBeLessThanOrEqual(CLIENT_API_LEVEL);
    });
});

describe("GET /api/client/bootstrap", () => {
    it("is refused without a sign-in", async () => {
        const res = await request(app).get("/api/client/bootstrap");

        expect(res.status).toBe(401);
    });

    it("describes a device signed in with its API key, and names that key", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");
        // A second key of the same user: the answer must name the one in use, not just any of theirs.
        await createApiKey(owner.id, "Tablet");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            product: "kima-hub",
            version: APP_VERSION,
            apiLevel: CLIENT_API_LEVEL,
            minClientApiLevel: MIN_CLIENT_API_LEVEL,
            user: { id: owner.id, username: owner.username, role: "user" },
            permissions: { admin: false, requestAlbums: false, downloadTracks: false },
            apiKey: { id: key.id, name: "Pixel 8" },
            settings: { language: null, playbackQuality: "original" },
            capabilities: { cast: true, discover: true, lyrics: true, notifications: true, podcasts: true },
            limits: { maxQueueLength: 10000 },
        });
        expect(typeof res.body.capabilities.vibe).toBe("boolean");
        expect(typeof res.body.capabilities.audiobooks).toBe("boolean");
        expect(typeof res.body.capabilities.releaseRadar).toBe("boolean");
        expect(res.headers["cache-control"]).toBe("private, no-store");
    });

    it("offers casting on every server and to every account: it has no switch and no permission", async () => {
        const listener = await user({ canRequestAlbums: false, canDownloadTracks: false, canKeepOffline: false });
        const key = await createApiKey(listener.id, "Pixel 8");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.capabilities.cast).toBe(true);
        // The cast routes are under the contract from this level on; the flag alone is older.
        expect(res.body.apiLevel).toBeGreaterThanOrEqual(5);
    });

    it("offers Release Radar only while a Lidarr is configured", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");
        const flag = async () => (await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key)).body.capabilities.releaseRadar;
        const before = await prisma.systemSettings.findUnique({
            where: { id: "default" },
            select: { lidarrEnabled: true, lidarrUrl: true, lidarrApiKey: true },
        });
        const set = async (data: { lidarrEnabled: boolean; lidarrUrl: string | null; lidarrApiKey: string | null }) => {
            await prisma.systemSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
            invalidateSystemSettingsCache();
        };

        try {
            await set({ lidarrEnabled: true, lidarrUrl: "http://lidarr.invalid:8686", lidarrApiKey: encryptField("a-lidarr-key") });
            expect(await flag()).toBe(true);

            // Switched off, or without a key, there is nothing for it to read.
            await set({ lidarrEnabled: false, lidarrUrl: "http://lidarr.invalid:8686", lidarrApiKey: encryptField("a-lidarr-key") });
            expect(await flag()).toBe(false);
            await set({ lidarrEnabled: true, lidarrUrl: "http://lidarr.invalid:8686", lidarrApiKey: null });
            expect(await flag()).toBe(false);
        } finally {
            if (before) await prisma.systemSettings.update({ where: { id: "default" }, data: before });
            else await prisma.systemSettings.deleteMany({ where: { id: "default" } });
            invalidateSystemSettingsCache();
        }
    });

    it("never hands the key itself, or anything derived from it, back", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        const text = JSON.stringify(res.body);
        expect(text).not.toContain(key.key);
        expect(Object.keys(res.body.apiKey).sort()).toEqual(["clientType", "clientVersion", "createdAt", "id", "lastUsed", "name", "scope"]);
    });

    it("has no key to name for a browser session signed in with a login token", async () => {
        const owner = await user();
        const login = await request(app).post("/api/auth/login").send({ username: owner.username, password: PASSWORD });

        const res = await request(app).get("/api/client/bootstrap").set("Authorization", `Bearer ${login.body.token}`);

        expect(res.status).toBe(200);
        expect(res.body.apiKey).toBeNull();
        expect(res.body.user.id).toBe(owner.id);
    });

    it("reports the permissions an administrator granted a standard user", async () => {
        const owner = await user({ canRequestAlbums: true, canDownloadTracks: false });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.permissions).toEqual({ admin: false, requestAlbums: true, downloadTracks: false, keepOffline: true });
    });

    it("reports every permission for an administrator, whose own flags are off", async () => {
        const owner = await user({ role: "admin", canRequestAlbums: false, canDownloadTracks: false });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.permissions).toEqual({ admin: true, requestAlbums: true, downloadTracks: true, keepOffline: true });
    });

    it("tells the app when the administrator took away keeping music offline", async () => {
        const owner = await user({ canKeepOffline: false });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.permissions.keepOffline).toBe(false);
    });

    it("lets an administrator keep music offline whatever their own flag says", async () => {
        const owner = await user({ role: "admin", canKeepOffline: false });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.permissions.keepOffline).toBe(true);
    });

    it("carries the account's saved language and quality", async () => {
        const owner = await user();
        await prisma.userSettings.create({ data: { userId: owner.id, language: "nl", playbackQuality: "medium" } });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.settings).toEqual({ language: "nl", playbackQuality: "medium" });
    });

    it("creates no settings row as a side effect", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Phone");

        await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(await prisma.userSettings.count({ where: { userId: owner.id } })).toBe(0);
    });

    it("stops answering once the key is revoked", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Phone");
        await prisma.apiKey.delete({ where: { id: key.id } });

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.status).toBe(401);
    });
});

describe("the permission to keep music offline", () => {
    it("is on for a new account and shown by /auth/me", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/auth/me").set("X-API-Key", key.key);

        expect(res.status).toBe(200);
        expect(res.body.canKeepOffline).toBe(true);
    });

    it("is taken away and given back by an administrator, leaving the other permissions alone", async () => {
        const admin = await user({ role: "admin" });
        const adminKey = await createApiKey(admin.id, "Admin script");
        const listener = await user({ canRequestAlbums: true });

        const off = await request(app)
            .patch(`/api/auth/users/${listener.id}/permissions`)
            .set("X-API-Key", adminKey.key)
            .send({ canKeepOffline: false });

        expect(off.status).toBe(200);
        expect(off.body).toMatchObject({ canKeepOffline: false, canRequestAlbums: true, canDownloadTracks: false });

        const on = await request(app)
            .patch(`/api/auth/users/${listener.id}/permissions`)
            .set("X-API-Key", adminKey.key)
            .send({ canKeepOffline: true });

        expect(on.body.canKeepOffline).toBe(true);
    });

    it("cannot be changed by a standard user", async () => {
        const listener = await user();
        const key = await createApiKey(listener.id, "Phone");

        const res = await request(app)
            .patch(`/api/auth/users/${listener.id}/permissions`)
            .set("X-API-Key", key.key)
            .send({ canKeepOffline: false });

        expect(res.status).toBe(403);
        expect((await prisma.user.findUniqueOrThrow({ where: { id: listener.id } })).canKeepOffline).toBe(true);
    });

    it("refuses a value that is not yes or no", async () => {
        const admin = await user({ role: "admin" });
        const adminKey = await createApiKey(admin.id, "Admin script");
        const listener = await user();

        const res = await request(app)
            .patch(`/api/auth/users/${listener.id}/permissions`)
            .set("X-API-Key", adminKey.key)
            .send({ canKeepOffline: "no" });

        expect(res.status).toBe(400);
    });
});
