/**
 * Subsonic `p=` password auth over real HTTP and Postgres: a verified password is
 * remembered briefly (no bcrypt per request), concurrent requests with the right
 * password never use up the wrong-password limit, wrong passwords are still
 * limited, and a password change or tokenVersion bump forgets the remembered one.
 */
import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../../utils/db";
import { invalidateUserCache } from "../../../middleware/auth";

jest.mock("../../../workers/queues", () => ({
    scanQueue: {
        add: jest.fn().mockResolvedValue(undefined),
        getJobCounts: jest.fn().mockResolvedValue({ active: 0, waiting: 0, delayed: 0 }),
    },
}));

import { subsonicRouter } from "../index";

jest.setTimeout(30_000);

const app = express();
app.use("/rest", subsonicRouter);

const PASSWORD = "the right password";
let seq = 0;

async function mkUser(tag: string) {
    seq += 1;
    return prisma.user.create({
        data: { username: `subpwc_${tag}_${seq}_${Date.now()}`, passwordHash: await bcrypt.hash(PASSWORD, 4) },
    });
}

const ping = (username: string, p: string) =>
    request(app).get("/rest/ping.view").query({ u: username, p, f: "json", v: "1.16.1", c: "test" })
        .then((res) => res.body["subsonic-response"] as { status: string; error?: { code: number; message: string } });

async function wipe() {
    await prisma.user.deleteMany({ where: { username: { startsWith: "subpwc_" } } });
}

let compare: jest.SpyInstance;
beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;
});
beforeEach(async () => {
    await wipe();
    compare = jest.spyOn(bcrypt, "compare");
});
afterEach(() => compare.mockRestore());
afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
});

describe("Subsonic password auth", () => {
    it("lets 40 concurrent requests with the right password all through, with one bcrypt compare", async () => {
        const user = await mkUser("burst");
        const bodies = await Promise.all(Array.from({ length: 40 }, () => ping(user.username, PASSWORD)));
        expect(bodies.filter((b) => b.status === "ok")).toHaveLength(40);
        expect(compare).toHaveBeenCalledTimes(1);

        // And again, sequentially, from memory.
        for (let i = 0; i < 25; i++) expect((await ping(user.username, PASSWORD)).status).toBe("ok");
        expect(compare).toHaveBeenCalledTimes(1);
    });

    it("accepts the hex-encoded form of a remembered password", async () => {
        const user = await mkUser("enc");
        expect((await ping(user.username, PASSWORD)).status).toBe("ok");
        const enc = "enc:" + Buffer.from(PASSWORD, "utf8").toString("hex");
        expect((await ping(user.username, enc)).status).toBe("ok");
        expect(compare).toHaveBeenCalledTimes(1);
    });

    it("still limits wrong passwords, and a spent limit refuses even a remembered password", async () => {
        const user = await mkUser("wrong");
        expect((await ping(user.username, PASSWORD)).status).toBe("ok");

        // Distinct wrong guesses, in parallel: never more than the limit (20) get a compare.
        const wrong = await Promise.all(Array.from({ length: 25 }, (_, i) => ping(user.username, `guess-${i}`)));
        const messages = wrong.map((b) => b.error?.message ?? "");
        expect(wrong.every((b) => b.status === "failed" && b.error?.code === 40)).toBe(true);
        expect(messages.filter((m) => m === "Wrong username or password")).toHaveLength(20);
        expect(messages.filter((m) => m.startsWith("Too many wrong passwords"))).toHaveLength(5);

        const after = await ping(user.username, PASSWORD);
        expect(after.status).toBe("failed");
        expect(after.error?.message).toMatch(/^Too many wrong passwords/);
    });

    it("forgets a remembered password when the password changes", async () => {
        const user = await mkUser("change");
        expect((await ping(user.username, PASSWORD)).status).toBe("ok");
        await prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await bcrypt.hash("a new password", 4), tokenVersion: { increment: 1 } },
        });
        invalidateUserCache(user.id);
        compare.mockClear();

        const old = await ping(user.username, PASSWORD);
        expect(old.status).toBe("failed");
        expect(old.error?.message).toBe("Wrong username or password");
        expect(compare).toHaveBeenCalledTimes(1);
        expect((await ping(user.username, "a new password")).status).toBe("ok");
    });

    it("re-verifies after a tokenVersion bump even when the hash is unchanged", async () => {
        const user = await mkUser("bump");
        expect((await ping(user.username, PASSWORD)).status).toBe("ok");
        expect(compare).toHaveBeenCalledTimes(1);
        await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });

        expect((await ping(user.username, PASSWORD)).status).toBe("ok");
        expect(compare).toHaveBeenCalledTimes(2);
    });

    it("never remembers a wrong password or an unknown user", async () => {
        const user = await mkUser("neg");
        expect((await ping(user.username, "nope")).status).toBe("failed");
        expect((await ping(user.username, "nope")).status).toBe("failed");
        expect((await ping("subpwc_nobody_here", PASSWORD)).status).toBe("failed");
        expect(compare).toHaveBeenCalledTimes(3);
    });
});
