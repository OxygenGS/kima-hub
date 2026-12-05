/**
 * The import session log is shared by every user's imports and retries, so
 * only an admin may read it, and only its tail is returned.
 */
import fs from "fs";
import os from "os";
import path from "path";

const mockRole = { value: "user" };
const logDir = fs.mkdtempSync(path.join(os.tmpdir(), "session-log-"));
const logFile = path.join(logDir, "session.log");

jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../middleware/auth", () => ({
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: "session-log-user", username: "someone", role: mockRole.value };
        next();
    },
    requireMusicPermission: () => (_req: any, _res: any, next: any) => next(),
    requireAdmin: jest.requireActual("../../middleware/auth").requireAdmin,
}));
jest.mock("../../services/spotify", () => ({ spotifyService: {} }));
jest.mock("../../services/spotifyImport", () => ({ spotifyImportService: {}, getImportJob: jest.fn() }));
jest.mock("../../services/deezer", () => ({ deezerService: {} }));
jest.mock("../../utils/playlistLogger", () => ({
    getSessionLogPath: () => logFile,
}));

import express from "express";
import request from "supertest";
import spotifyRouter from "../spotify";

const app = express();
app.use(express.json());
app.use("/spotify", spotifyRouter);

afterAll(() => fs.rmSync(logDir, { recursive: true, force: true }));

it("refuses a non-admin", async () => {
    mockRole.value = "user";
    fs.writeFileSync(logFile, "userId=other-user playlistId=p1\n");

    const res = await request(app).get("/spotify/import/session-log");

    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain("other-user");
});

it("gives an admin the end of a large log", async () => {
    mockRole.value = "admin";
    fs.writeFileSync(logFile, "x".repeat(2 * 1024 * 1024) + "LAST LINE\n");

    const res = await request(app).get("/spotify/import/session-log");

    expect(res.status).toBe(200);
    expect(res.body.content.length).toBe(1024 * 1024);
    expect(res.body.content.endsWith("LAST LINE\n")).toBe(true);
});

it("answers a missing log plainly", async () => {
    mockRole.value = "admin";
    fs.rmSync(logFile, { force: true });

    const res = await request(app).get("/spotify/import/session-log");

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("No session log found");
});
