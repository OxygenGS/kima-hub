/**
 * The account language: saved on its own route so the language follows the
 * user to other devices, and never touched by a whole-settings save.
 */
jest.mock("../../utils/logger", () => ({
    logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
const row = { userId: "user-1", playbackQuality: "original", language: "de", listenbrainzToken: null };
jest.mock("../../utils/db", () => ({
    prisma: {
        userSettings: {
            findUnique: jest.fn(async () => row),
            upsert: jest.fn(async ({ update }: any) => ({ ...row, ...update })),
        },
    },
}));
jest.mock("../../config", () => ({ config: { publicVibe: null } }));
jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "user-1" };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
jest.mock("../../services/staleJobCleanup", () => ({ staleJobCleanupService: {} }));
jest.mock("../../services/liveListening", () => ({
    publicUserId: jest.fn().mockResolvedValue(null),
    setLiveHidden: jest.fn(),
}));

import express from "express";
import request from "supertest";
import settingsRouter from "../settings";
import { prisma } from "../../utils/db";

const app = express();
app.use(express.json());
app.use("/api/settings", settingsRouter);
const upsert = prisma.userSettings.upsert as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe("account language", () => {
    it("is returned with the settings", async () => {
        const res = await request(app).get("/api/settings");
        expect(res.body.language).toBe("de");
    });

    it("saves a supported language for this user only", async () => {
        const res = await request(app).put("/api/settings/language").send({ language: "fr" });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ language: "fr" });
        expect(upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { userId: "user-1" },
                update: { language: "fr" },
                create: expect.objectContaining({ userId: "user-1", language: "fr" }),
            }),
        );
    });

    it("can be cleared", async () => {
        const res = await request(app).put("/api/settings/language").send({ language: null });
        expect(res.status).toBe(200);
        expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { language: null } }));
    });

    it.each([["it"], [""], [42], [undefined]])("rejects %p", async (language) => {
        const res = await request(app).put("/api/settings/language").send({ language });
        expect(res.status).toBe(400);
        expect(upsert).not.toHaveBeenCalled();
    });

    it("is ignored by a whole-settings save, so a stale form never reverts it", async () => {
        await request(app).post("/api/settings").send({ playbackQuality: "high", language: "nl" });
        expect(upsert.mock.calls[0][0].update).toEqual({ playbackQuality: "high" });
    });
});
