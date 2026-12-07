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
            capabilities: { cast: true, lyrics: true, podcasts: true },
            limits: { maxQueueLength: 10000 },
        });
        expect(typeof res.body.capabilities.vibe).toBe("boolean");
        expect(typeof res.body.capabilities.audiobooks).toBe("boolean");
        expect(res.headers["cache-control"]).toBe("private, no-store");
    });

    it("never hands the key itself, or anything derived from it, back", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        const text = JSON.stringify(res.body);
        expect(text).not.toContain(key.key);
        expect(Object.keys(res.body.apiKey).sort()).toEqual(["clientType", "clientVersion", "createdAt", "id", "lastUsed", "name"]);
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

        expect(res.body.permissions).toEqual({ admin: false, requestAlbums: true, downloadTracks: false });
    });

    it("reports every permission for an administrator, whose own flags are off", async () => {
        const owner = await user({ role: "admin", canRequestAlbums: false, canDownloadTracks: false });
        const key = await createApiKey(owner.id, "Phone");

        const res = await request(app).get("/api/client/bootstrap").set("X-API-Key", key.key);

        expect(res.body.permissions).toEqual({ admin: true, requestAlbums: true, downloadTracks: true });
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
