/**
 * Saving the place in a podcast episode: the body is checked before anything is written, and a place can
 * only be saved in an episode of a show the caller follows. Real database; only the sign-in is replaced.
 */

jest.mock("../../middleware/auth", () => ({
    requireAdmin: jest.requireActual("../../middleware/auth").requireAdmin,
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: req.headers["x-test-user"] ?? "ppr_listener", username: "listener", role: "user" };
        next();
    },
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: req.headers["x-test-user"] ?? "ppr_listener", username: "listener", role: "user" };
        next();
    },
}));
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import express from "express";
import request from "supertest";
import podcastRoutes from "../podcasts";
import { prisma } from "../../utils/db";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";

const LISTENER = "ppr_listener";
const STRANGER = "ppr_stranger";
const SHOW = "ppr_show";
const OTHER_SHOW = "ppr_other_show";
const EPISODE = "ppr_episode";
const OTHER_EPISODE = "ppr_other_episode";

const app = express();
app.use(express.json());
app.use("/podcasts", podcastRoutes);

const url = (show = SHOW, episode = EPISODE) => `/podcasts/${show}/episodes/${episode}/progress`;
const save = (body: unknown, at = url(), as = LISTENER) => request(app).post(at).set("x-test-user", as).send(body as object);
const saved = (userId = LISTENER, episodeId = EPISODE) =>
    prisma.podcastProgress.findUnique({ where: { userId_episodeId: { userId, episodeId } } });

async function wipe() {
    await prisma.podcast.deleteMany({ where: { id: { in: [SHOW, OTHER_SHOW] } } });
    await prisma.user.deleteMany({ where: { id: { in: [LISTENER, STRANGER] } } });
}

beforeAll(async () => {
    await wipe();
    await prisma.user.createMany({
        data: [LISTENER, STRANGER].map((id) => ({ id, username: id, passwordHash: "x" })),
    });
    for (const [id, episode] of [[SHOW, EPISODE], [OTHER_SHOW, OTHER_EPISODE]]) {
        await prisma.podcast.create({
            data: {
                id,
                feedUrl: `https://feeds.example.org/${id}.xml`,
                title: id,
                episodes: { create: { id: episode, guid: episode, title: episode, audioUrl: `https://media.example.org/${episode}.mp3`, publishedAt: new Date() } },
            },
        });
    }
    // The listener follows both shows; the stranger follows neither.
    await prisma.podcastSubscription.createMany({ data: [SHOW, OTHER_SHOW].map((podcastId) => ({ userId: LISTENER, podcastId })) });
});

afterEach(async () => {
    await prisma.podcastProgress.deleteMany({ where: { userId: { in: [LISTENER, STRANGER] } } });
});

afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("POST /podcasts/:podcastId/episodes/:episodeId/progress", () => {
    it("saves what the web player sends, and answers as before", async () => {
        const res = await save({ currentTime: 450, duration: 1800, isFinished: false });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, progress: { currentTime: 450, progress: 25, isFinished: false } });
        expect(await saved()).toMatchObject({ currentTime: 450, duration: 1800, isFinished: false });
    });

    it("accepts a save without a length or an end mark, as it always did", async () => {
        const first = await save({ currentTime: 12.5 });
        expect(first.status).toBe(200);
        expect(first.body.progress).toEqual({ currentTime: 12.5, progress: 0, isFinished: false });

        // A later save without a length leaves the length that was saved.
        await save({ currentTime: 100, duration: 400 });
        const later = await save({ currentTime: 200 });
        expect(later.body.progress).toEqual({ currentTime: 200, progress: 50, isFinished: false });
    });

    it("accepts the whole episode marked as heard, with the place at its end and at zero", async () => {
        expect((await save({ currentTime: 1800, duration: 1800, isFinished: true })).body.progress).toEqual({ currentTime: 1800, progress: 100, isFinished: true });
        // An episode whose feed gives no length is marked as heard with 0 and 0.
        expect((await save({ currentTime: 0, duration: 0, isFinished: true })).status).toBe(200);
    });

    it.each([
        ["a place sent as text", { currentTime: "450", duration: 1800 }],
        ["no place at all", { duration: 1800 }],
        ["a place that is null, which is how NaN travels in JSON", { currentTime: null }],
        ["a negative place", { currentTime: -1 }],
        ["a length sent as text", { currentTime: 1, duration: "1800" }],
        ["a negative length", { currentTime: 1, duration: -5 }],
        ["an end mark that is no boolean", { currentTime: 1, isFinished: "yes" }],
        ["an empty body", {}],
    ])("refuses %s with 400 and writes nothing", async (_what, body) => {
        const res = await save(body);

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("Invalid request");
        expect(Array.isArray(res.body.details)).toBe(true);
        expect(await saved()).toBeNull();
    });

    it("answers 404 for an episode that does not exist", async () => {
        const res = await save({ currentTime: 10 }, url(SHOW, "ppr_no_such_episode"));

        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: "Episode not found" });
    });

    it("answers 404 for an episode reached under another show's id", async () => {
        const res = await save({ currentTime: 10 }, url(OTHER_SHOW, EPISODE));

        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: "Episode not found" });
        expect(await saved()).toBeNull();
    });

    it("answers 404 to an account that does not follow the show, and saves nothing for it", async () => {
        const res = await save({ currentTime: 10 }, url(), STRANGER);

        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: "Episode not found" });
        expect(await saved(STRANGER)).toBeNull();
    });

    it("checks the body before it looks anything up", async () => {
        const res = await save({ currentTime: "x" }, url(SHOW, "ppr_no_such_episode"));

        expect(res.status).toBe(400);
    });
});
