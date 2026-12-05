/**
 * Response envelope details: JSONP honours `callback`; XML puts attributes
 * where the spec has them (OpenSubsonic extensions, structured lyrics, scan
 * status); /rest/hls.m3u8 is reachable.
 */
jest.mock("../../../utils/db", () => ({
    prisma: {
        track: { findUnique: jest.fn() },
        trackLyrics: { findUnique: jest.fn() },
    },
    Prisma: jest.requireActual("@prisma/client").Prisma,
}));
jest.mock("../../../middleware/subsonicAuth", () => ({
    subsonicAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "u1", username: "tester", role: "user" };
        next();
    },
}));
jest.mock("../../../workers/queues", () => ({
    scanQueue: { getJobCounts: jest.fn().mockResolvedValue({ active: 1, waiting: 0, delayed: 0 }) },
}));
jest.mock("../../../workers/scanRequest", () => ({ requestScan: jest.fn() }));
jest.mock("../../../services/users/apiKeyStore", () => ({ findApiKeyUser: jest.fn() }));

import express from "express";
import request from "supertest";
import { prisma } from "../../../utils/db";
import { subsonicRouter } from "../index";

const app = express();
app.use("/rest", subsonicRouter);

describe("JSONP", () => {
    it("wraps the JSON in the callback", async () => {
        const res = await request(app).get("/rest/ping.view?f=jsonp&callback=handle");
        expect(res.headers["content-type"]).toMatch(/javascript/);
        expect(res.text).toMatch(/handle\(\{"subsonic-response":/);
    });
    it("refuses a callback that is not an identifier", async () => {
        const res = await request(app).get("/rest/ping.view?f=jsonp&callback=alert(1)//");
        expect(res.headers["content-type"]).toMatch(/json/);
        expect(res.text).not.toContain("alert");
    });
});

describe("XML attributes", () => {
    it("names each OpenSubsonic extension with an attribute", async () => {
        const res = await request(app).get("/rest/getOpenSubsonicExtensions.view");
        expect(res.text).toContain('<openSubsonicExtensions name="songLyrics"><versions>1</versions></openSubsonicExtensions>');
        const json = await request(app).get("/rest/getOpenSubsonicExtensions.view?f=json");
        expect(json.body["subsonic-response"].openSubsonicExtensions).toContainEqual({ name: "songLyrics", versions: [1] });
    });

    it("reports scan status as attributes", async () => {
        const res = await request(app).get("/rest/getScanStatus.view");
        expect(res.text).toContain('<scanStatus scanning="true" count="1"');
    });

    it("emits structured lyric lines as <line start=..>text</line>, and { start, value } in JSON", async () => {
        (prisma.track.findUnique as jest.Mock).mockResolvedValue({
            title: "Song", album: { artist: { name: "Artist", displayName: null } },
        });
        (prisma.trackLyrics.findUnique as jest.Mock).mockResolvedValue({ synced_lyrics: "[00:01.50] Hello", plain_lyrics: "Hello" });
        const xml = await request(app).get("/rest/getLyricsBySongId.view?id=t1");
        expect(xml.text).toContain('<structuredLyrics displayArtist="Artist" displayTitle="Song" lang="und" synced="true"><line start="1500">Hello</line>');
        const json = await request(app).get("/rest/getLyricsBySongId.view?id=t1&f=json");
        const lyrics = json.body["subsonic-response"].lyricsList.structuredLyrics;
        expect(lyrics[0]).toMatchObject({ synced: true, lang: "und", line: [{ start: 1500, value: "Hello" }] });
        expect(lyrics[1]).toMatchObject({ synced: false, line: [{ value: "Hello" }] });
    });
});

describe("hls.m3u8", () => {
    it("is routed, not rewritten to a missing hls.m3u8.view", async () => {
        const res = await request(app).get("/rest/hls.m3u8?id=t1&u=a&p=b");
        expect(res.headers["content-type"]).toMatch(/mpegurl/);
        expect(res.text).toContain("/rest/stream.view?id=t1");
    });
});
