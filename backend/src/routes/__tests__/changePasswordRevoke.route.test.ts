// Changing the password can also unlink every app and device, when the owner asks for it: after a
// lost phone the new password alone does not stop the key that phone holds. Real database and routes.

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { createApiKey } from "../../services/users/apiKeyStore";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";

jest.setTimeout(60_000);

const PREFIX = "zz-pwrevoke-";
const OLD = "the old password";
const NEW = "a new password";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);

let users = 0;
async function account() {
    users++;
    const user = await prisma.user.create({ data: { username: `${PREFIX}${users}`, passwordHash: await bcrypt.hash(OLD, 4) } });
    const phone = await createApiKey(user.id, "Phone");
    const player = await createApiKey(user.id, "Symfonium");
    const login = await request(app).post("/api/auth/login").send({ username: user.username, password: OLD });
    return { id: user.id, username: user.username, token: login.body.token as string, phone, player };
}

const change = (token: string, body: Record<string, unknown>) =>
    request(app).post("/api/auth/change-password").set("Authorization", `Bearer ${token}`).send({ currentPassword: OLD, newPassword: NEW, ...body });
const me = (key: string) => request(app).get("/api/auth/me").set("X-API-Key", key);
const keysOf = (userId: string) => prisma.apiKey.count({ where: { userId } });

const wipe = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

beforeEach(wipe);
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("POST /api/auth/change-password", () => {
    it("keeps every key when nothing is said about them, as before", async () => {
        const owner = await account();
        const res = await change(owner.token, {});
        expect(res.status).toBe(200);
        expect(res.body).not.toHaveProperty("revokedApiKeys");
        expect(await keysOf(owner.id)).toBe(2);
        expect((await me(owner.phone.key)).status).toBe(200);
    });

    it("keeps every key when the box is left unchecked", async () => {
        const owner = await account();
        const res = await change(owner.token, { revokeApiKeys: false });
        expect(res.status).toBe(200);
        expect(await keysOf(owner.id)).toBe(2);
    });

    it("removes every key of this account when asked, and nobody else's", async () => {
        const owner = await account();
        const neighbour = await account();

        const res = await change(owner.token, { revokeApiKeys: true });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ revokedApiKeys: 2, token: expect.any(String), refreshToken: expect.any(String) });

        expect(await keysOf(owner.id)).toBe(0);
        expect((await me(owner.phone.key)).status).toBe(401);
        expect((await me(owner.player.key)).status).toBe(401);
        // The browser that made the change stays signed in with the tokens it was just given.
        expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${res.body.token}`)).status).toBe(200);

        expect(await keysOf(neighbour.id)).toBe(2);
        expect((await me(neighbour.phone.key)).status).toBe(200);
    });

    it("removes nothing when the current password is wrong", async () => {
        const owner = await account();
        const res = await request(app)
            .post("/api/auth/change-password")
            .set("Authorization", `Bearer ${owner.token}`)
            .send({ currentPassword: "not the password", newPassword: NEW, revokeApiKeys: true });
        expect(res.status).toBe(400);
        expect(await keysOf(owner.id)).toBe(2);
        expect((await me(owner.phone.key)).status).toBe(200);
    });

    it("refuses a value that is neither yes nor no, and changes nothing", async () => {
        const owner = await account();
        const res = await change(owner.token, { revokeApiKeys: "yes" });
        expect(res.status).toBe(400);
        expect(await keysOf(owner.id)).toBe(2);
        // The password is still the old one.
        const login = await request(app).post("/api/auth/login").send({ username: owner.username, password: OLD });
        expect(login.status).toBe(200);
    });
});
