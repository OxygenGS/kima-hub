// A key an installed app obtained for itself never has administrator rights, whoever it belongs to;
// a key made by hand in Settings keeps the rights of its account. Real database, real routes and
// middleware, and the Subsonic sign-in, which accepts the same keys.

jest.mock("../../workers/queues", () => ({
    scanQueue: {
        add: jest.fn().mockResolvedValue(undefined),
        getJobCounts: jest.fn().mockResolvedValue({ active: 0, waiting: 0, delayed: 0 }),
    },
}));

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { prisma } from "../../utils/db";
import { asApiKeyScope, createApiKey } from "../../services/users/apiKeyStore";
import { isAdminRequest } from "../../middleware/auth";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";
import apiKeysRoutes from "../apiKeys";
import clientRoutes from "../client";
import deviceLinkRoutes from "../deviceLink";
import statsRoutes from "../stats";
import { subsonicRouter } from "../subsonic";

jest.setTimeout(60_000);

const PREFIX = "zz-keyscope-";
const PASSWORD = "the right password";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/api-keys", apiKeysRoutes);
app.use("/api/client", clientRoutes);
app.use("/api/device-link", deviceLinkRoutes);
app.use("/api/stats", statsRoutes);
app.use("/rest", subsonicRouter);

let users = 0;
async function account(role: "user" | "admin") {
    users++;
    return prisma.user.create({
        data: { username: `${PREFIX}${users}`, passwordHash: await bcrypt.hash(PASSWORD, 4), role },
    });
}

/** What a browser holds after the web sign-in. */
async function browserOf(username: string) {
    const login = await request(app).post("/api/auth/login").send({ username, password: PASSWORD });
    expect(login.status).toBe(200);
    return { Authorization: `Bearer ${login.body.token}` };
}

const key = (value: string) => ({ "X-API-Key": value });
const scopeOf = async (id: string) => (await prisma.apiKey.findUniqueOrThrow({ where: { id } })).scope;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const wipe = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

beforeEach(wipe);
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("which scope a new key gets", () => {
    it("full for a key made by hand in the web app", async () => {
        const admin = await account("admin");

        const made = await request(app).post("/api/api-keys").set(await browserOf(admin.username)).send({ deviceName: "My script" });

        expect(made.status).toBe(201);
        expect(await scopeOf(made.body.id)).toBe("full");
    });

    it("app for a device that linked itself with a code", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        const { body: link } = await request(app).post("/api/device-link/generate").set(browser);
        const held = request(app)
            .post("/api/device-link/verify")
            .send({ code: link.code, deviceName: "Phone", pairingNumber: "4821" })
            .then((res) => res);
        await sleep(800);
        await request(app).post(`/api/device-link/approve/${link.code}`).set(browser);
        const linked = await held;

        expect(linked.status).toBe(200);
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
        const users = await request(app).get("/api/auth/users").set(key(linked.body.apiKey));
        expect(users.status).toBe(403);
    });

    it("app for an installed app that signed in with the password and asks for its key", async () => {
        const admin = await account("admin");

        const made = await request(app)
            .post("/api/api-keys")
            .set(await browserOf(admin.username))
            .set("X-Kima-Client", "android; 0.2.0; 2")
            .send({ deviceName: "Phone" });

        expect(await scopeOf(made.body.id)).toBe("app");
    });

    it("app when the request asks for it, and never more than it asks for", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        const narrow = await request(app).post("/api/api-keys").set(browser).send({ deviceName: "Tablet", scope: "app" });
        const loud = await request(app)
            .post("/api/api-keys")
            .set(browser)
            .set("X-Kima-Client", "android; 0.2.0; 2")
            .send({ deviceName: "Phone", scope: "full" });

        expect(await scopeOf(narrow.body.id)).toBe("app");
        expect(await scopeOf(loud.body.id)).toBe("app");
    });

    it("app for a key made with an app key, so an app cannot make itself a stronger one", async () => {
        const admin = await account("admin");
        const phone = await createApiKey(admin.id, "Phone", "app");

        const made = await request(app).post("/api/api-keys").set(key(phone.key)).send({ deviceName: "Looks hand-made" });

        expect(made.status).toBe(201);
        expect(await scopeOf(made.body.id)).toBe("app");
        expect((await request(app).get("/api/auth/users").set(key(made.body.apiKey))).status).toBe(403);
    });

    it("reads anything stored that is not exactly full as the narrow scope", () => {
        expect(asApiKeyScope("full")).toBe("full");
        for (const stored of ["app", "", "FULL", "admin", null, undefined]) expect(asApiKeyScope(stored)).toBe("app");
    });
});

describe("an administrator's app key", () => {
    it("is refused every administrator route, and told why", async () => {
        const admin = await account("admin");
        const other = await account("user");
        const phone = key((await createApiKey(admin.id, "Phone", "app")).key);

        const list = await request(app).get("/api/auth/users").set(phone);
        const change = await request(app).patch(`/api/auth/users/${other.id}/permissions`).set(phone).send({ canKeepOffline: false });
        const remove = await request(app).delete(`/api/auth/users/${other.id}`).set(phone);

        expect(list.status).toBe(403);
        expect(list.body).toMatchObject({ error: "Admin access required", code: "APP_KEY_NOT_ADMIN" });
        expect(change.status).toBe(403);
        expect(remove.status).toBe(403);
        const untouched = await prisma.user.findUnique({ where: { id: other.id } });
        expect(untouched?.canKeepOffline).toBe(true);
    });

    it("still does everything the account may do for itself", async () => {
        const admin = await account("admin");
        const phone = key((await createApiKey(admin.id, "Phone", "app")).key);

        const me = await request(app).get("/api/auth/me").set(phone);
        const bootstrap = await request(app).get("/api/client/bootstrap").set(phone);

        expect(me.status).toBe(200);
        expect(bootstrap.status).toBe(200);
        expect(bootstrap.body.user.role).toBe("admin");
        expect(bootstrap.body.permissions).toEqual({ admin: false, requestAlbums: true, downloadTracks: true, keepOffline: true });
    });

    it("does not see the server's own figures on the statistics page", async () => {
        const admin = await account("admin");
        const phone = await request(app).get("/api/stats").set(key((await createApiKey(admin.id, "Phone", "app")).key));
        const script = await request(app).get("/api/stats").set(key((await createApiKey(admin.id, "Script")).key));

        expect(phone.status).toBe(200);
        expect(phone.body.system).toBeUndefined();
        expect(script.body.system).toBeDefined();
    });

    it("cannot delete the last administrator: that protection still sees an administrator", async () => {
        const admin = await account("admin");
        await prisma.user.updateMany({ where: { role: "admin", id: { not: admin.id } }, data: { role: "user" } });
        const phone = key((await createApiKey(admin.id, "Phone", "app")).key);

        const res = await request(app).delete("/api/auth/account").set(phone).send({ password: PASSWORD });

        expect(res.status).not.toBe(200);
        expect(await prisma.user.findUnique({ where: { id: admin.id } })).not.toBeNull();
    });

    it("is no administrator for a Subsonic client either, by any of its sign-ins", async () => {
        const admin = await account("admin");
        const phone = await createApiKey(admin.id, "Phone", "app");
        const salt = "c19b2d";
        const token = crypto.createHash("md5").update(phone.key + salt).digest("hex");
        const base = { v: "1.16.1", c: "test", f: "json" };

        const byApiKey = await request(app).get("/rest/getUsers.view").query({ ...base, apiKey: phone.key });
        const byPassword = await request(app).get("/rest/getUsers.view").query({ ...base, u: admin.username, p: phone.key });
        const byToken = await request(app).get("/rest/getUsers.view").query({ ...base, u: admin.username, t: token, s: salt });
        const ping = await request(app).get("/rest/ping.view").query({ ...base, apiKey: phone.key });

        for (const res of [byApiKey, byPassword, byToken]) {
            expect(res.body["subsonic-response"].status).toBe("failed");
            expect(res.body["subsonic-response"].error.code).toBe(50);
        }
        expect(ping.body["subsonic-response"].status).toBe("ok");
    });
});

describe("what stays as it was", () => {
    it("an administrator's hand-made key administers, on /api and for a Subsonic client", async () => {
        const admin = await account("admin");
        const script = await createApiKey(admin.id, "Script");

        const list = await request(app).get("/api/auth/users").set(key(script.key));
        const scan = await request(app).get("/rest/getUsers.view").query({ v: "1.16.1", c: "test", f: "json", apiKey: script.key });

        expect(list.status).toBe(200);
        expect(scan.body["subsonic-response"].status).toBe("ok");
    });

    it("an administrator's browser administers", async () => {
        const admin = await account("admin");

        const list = await request(app).get("/api/auth/users").set(await browserOf(admin.username));

        expect(list.status).toBe(200);
    });

    it("a standard user is refused as before, with either kind of key", async () => {
        const listener = await account("user");

        for (const scope of ["full", "app"] as const) {
            const res = await request(app).get("/api/auth/users").set(key((await createApiKey(listener.id, "Key", scope)).key));
            expect(res.status).toBe(403);
            expect(res.body).toEqual({ error: "Admin access required" });
        }
    });

    it("a key from before the scope existed keeps its rights", async () => {
        const admin = await account("admin");
        const old = await createApiKey(admin.id, "From last year");
        // What the migration leaves on every existing row.
        expect(await scopeOf(old.id)).toBe("full");

        expect((await request(app).get("/api/auth/users").set(key(old.key))).status).toBe(200);
    });
});

describe("the one place that decides who is an administrator", () => {
    it("says yes only to an administrator's account that is not signed in with an app key", () => {
        const admin = { id: "a", username: "a", role: "admin" };
        const listener = { id: "u", username: "u", role: "user" };

        expect(isAdminRequest({ user: admin })).toBe(true);
        expect(isAdminRequest({ user: admin, apiKeyScope: "full" })).toBe(true);
        expect(isAdminRequest({ user: admin, apiKeyScope: "app" })).toBe(false);
        expect(isAdminRequest({ user: listener })).toBe(false);
        expect(isAdminRequest({ user: listener, apiKeyScope: "full" })).toBe(false);
        expect(isAdminRequest({})).toBe(false);
    });

    // A comparison of the role anywhere else would let an app key through, or lock an administrator
    // out. Each file below was read; add one only after checking what its comparison is for.
    it("is the only code that compares a role with administrator in order to allow something", () => {
        const known: Record<string, string> = {
            "middleware/adminRequest.ts": "isAdminRequest itself",
            "middleware/auth.ts": "the message for a refused app key, and a music permission an administrator always has",
            "routes/auth.ts": "protects the last administrator; must see the real role",
            "routes/client.ts": "the account's own permissions; `permissions.admin` goes through isAdminRequest",
            "routes/notifications.ts": "a music permission an administrator always has",
            "routes/subsonic/userHelpers.ts": "the download permission and the account's description",
            "services/releases/index.ts": "which release notes an account is shown; changes nothing",
            "workers/processors/discoverProcessor.ts": "a music permission, in a job with no request",
        };
        const root = path.resolve(__dirname, "../..");
        const found = new Set<string>();
        const walk = (dir: string) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    if (entry.name !== "__tests__" && entry.name !== "node_modules") walk(full);
                } else if (entry.name.endsWith(".ts") && /role\s*[!=]==?\s*["']admin["']/.test(fs.readFileSync(full, "utf8"))) {
                    found.add(path.relative(root, full).split(path.sep).join("/"));
                }
            }
        };
        walk(root);

        expect([...found].sort()).toEqual(Object.keys(known).sort());
    });
});
