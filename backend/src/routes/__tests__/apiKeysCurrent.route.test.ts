// A device knows its own key: it can read it and remove it when its user signs out, and it can never
// reach another key that way. Real database, real routes and middleware.

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { createApiKey } from "../../services/users/apiKeyStore";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";
import apiKeysRoutes from "../apiKeys";

jest.setTimeout(60_000);

const PREFIX = "zz-keycurrent-";
const PASSWORD = "the right password";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/api-keys", apiKeysRoutes);

let users = 0;
async function user() {
    users++;
    return prisma.user.create({
        data: { username: `${PREFIX}${users}`, passwordHash: await bcrypt.hash(PASSWORD, 4) },
    });
}

async function loginToken(username: string): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ username, password: PASSWORD });
    return res.body.token;
}

const wipe = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

beforeEach(wipe);
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("POST /api/api-keys", () => {
    it("returns the new key's id next to the key, and that id is the stored row", async () => {
        const owner = await user();
        const token = await loginToken(owner.username);

        const res = await request(app)
            .post("/api/api-keys")
            .set("Authorization", `Bearer ${token}`)
            .send({ deviceName: "Pixel 8" });

        expect(res.status).toBe(201);
        expect(typeof res.body.apiKey).toBe("string");
        const row = await prisma.apiKey.findUnique({ where: { id: res.body.id } });
        expect(row).toMatchObject({ userId: owner.id, name: "Pixel 8" });
        // Still everything an older client reads.
        expect(res.body).toMatchObject({ name: "Pixel 8", message: expect.any(String) });
        expect(res.body.createdAt).toBeDefined();
    });
});

describe("GET /api/api-keys/current", () => {
    it("names the key the request is signed in with, without the secret", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");
        await createApiKey(owner.id, "Tablet");

        const res = await request(app).get("/api/api-keys/current").set("X-API-Key", key.key);

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ id: key.id, name: "Pixel 8" });
        expect(Object.keys(res.body).sort()).toEqual(["clientType", "clientVersion", "createdAt", "id", "lastUsed", "name", "scope"]);
    });

    it("answers 404 with a code for a browser session, which has no key", async () => {
        const owner = await user();
        await createApiKey(owner.id, "Pixel 8");
        const token = await loginToken(owner.username);

        const res = await request(app).get("/api/api-keys/current").set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(404);
        expect(res.body.code).toBe("NOT_AN_API_KEY");
    });

    it("is refused without a sign-in", async () => {
        const res = await request(app).get("/api/api-keys/current");

        expect(res.status).toBe(401);
    });
});

describe("DELETE /api/api-keys/current", () => {
    it("removes the device's own key, which stops working at once, and leaves the user's other keys alone", async () => {
        const owner = await user();
        const phone = await createApiKey(owner.id, "Pixel 8");
        const tablet = await createApiKey(owner.id, "Tablet");

        const res = await request(app).delete("/api/api-keys/current").set("X-API-Key", phone.key);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true });
        expect(await prisma.apiKey.findUnique({ where: { id: phone.id } })).toBeNull();
        expect((await request(app).get("/api/auth/me").set("X-API-Key", phone.key)).status).toBe(401);
        expect((await request(app).get("/api/auth/me").set("X-API-Key", tablet.key)).status).toBe(200);
    });

    it("leaves another user's keys alone", async () => {
        const owner = await user();
        const other = await user();
        const mine = await createApiKey(owner.id, "Mine");
        const theirs = await createApiKey(other.id, "Theirs");

        await request(app).delete("/api/api-keys/current").set("X-API-Key", mine.key);

        expect(await prisma.apiKey.findUnique({ where: { id: theirs.id } })).not.toBeNull();
    });

    it("removes nothing for a browser session: a login token is not a key", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");
        const token = await loginToken(owner.username);

        const res = await request(app).delete("/api/api-keys/current").set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(404);
        expect(res.body.code).toBe("NOT_AN_API_KEY");
        expect(await prisma.apiKey.findUnique({ where: { id: key.id } })).not.toBeNull();
    });

    it("still lets a signed-in user revoke a key by its id, as before", async () => {
        const owner = await user();
        const key = await createApiKey(owner.id, "Pixel 8");
        const token = await loginToken(owner.username);

        const res = await request(app).delete(`/api/api-keys/${key.id}`).set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(await prisma.apiKey.findUnique({ where: { id: key.id } })).toBeNull();
    });
});
