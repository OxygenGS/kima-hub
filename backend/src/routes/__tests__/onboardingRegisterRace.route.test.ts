/**
 * Two registrations racing on a fresh install must not both become admin: the
 * first-user decision and the insert run under one advisory lock. The mock
 * transaction below serializes on that lock exactly as Postgres would, and
 * interleaves the two requests everywhere else.
 */

const users: Array<{ id: string; username: string; role: string; tokenVersion: number }> = [];
let lockTail: Promise<void> = Promise.resolve();
const lockQueries: string[] = [];

const tick = () => new Promise((resolve) => setImmediate(resolve));

function makeTx(holdLock: () => Promise<void>) {
    return {
        $queryRaw: async (strings: TemplateStringsArray) => {
            const sql = strings.join("?");
            if (sql.includes("pg_advisory_xact_lock")) {
                lockQueries.push(sql);
                await holdLock();
                return [{ pg_advisory_xact_lock: "" }];
            }
            return [{ registrationOpen: true }];
        },
        user: {
            count: async () => { await tick(); return users.length; },
            findUnique: async ({ where }: any) => users.find((u) => u.username === where.username) ?? null,
            create: async ({ data }: any) => {
                await tick();
                const row = { id: `id-${data.username}`, username: data.username, role: data.role, tokenVersion: 0 };
                users.push(row);
                return row;
            },
        },
        userSettings: { create: async () => ({}) },
    };
}

jest.mock("../../utils/db", () => ({
    prisma: {
        user: { count: async () => users.length },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
            let release: () => void = () => {};
            const acquired = (async () => {
                const previous = lockTail;
                let done!: () => void;
                lockTail = new Promise<void>((resolve) => { done = resolve; });
                release = done;
                await previous;
            });
            try {
                return await fn(makeTx(acquired));
            } finally {
                release();
            }
        },
    },
}));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../utils/envWriter", () => ({ writeEnvFile: jest.fn() }));

import express from "express";
import request from "supertest";
import onboardingRoutes from "../onboarding";

const app = express().use(express.json()).use("/onboarding", onboardingRoutes);

it("makes only one of two concurrent first registrations an admin", async () => {
    const [a, b] = await Promise.all([
        request(app).post("/onboarding/register").send({ username: "owner", password: "secret1" }),
        request(app).post("/onboarding/register").send({ username: "racer", password: "secret2" }),
    ]);

    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect([a.body.user.role, b.body.user.role].sort()).toEqual(["admin", "user"]);
    expect(users.filter((u) => u.role === "admin")).toHaveLength(1);
    expect(lockQueries).toHaveLength(2);
});
