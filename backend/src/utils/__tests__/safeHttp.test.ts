/**
 * Podcast feeds and enclosures are fetched with safeAxiosRequest. A loopback
 * server plays a public host (URLs under `/public`, let through the SSRF
 * check) and an internal service (refused by the real check), so a redirect
 * from one to the other must be refused before the internal one is contacted.
 */
import http from "http";
import type { AddressInfo } from "net";

const mockAllowed: { prefix: string } = { prefix: "http://127.0.0.1:0/public/" };
jest.mock("../ssrf", () => {
    const actual = jest.requireActual("../ssrf");
    return {
        ...actual,
        validateUrlForFetch: jest.fn(async (url: string) =>
            url.startsWith(mockAllowed.prefix) ? null : actual.validateUrlForFetch(url),
        ),
    };
});

jest.mock("../logger", () => ({
    logger: { warn: jest.fn(), debug: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

import { safeAxiosGet, safeAxiosHead, SafeHttpBlockedError } from "../safeHttp";
import { rssParserService } from "../../services/rss-parser";

const FEED = `<?xml version="1.0"?><rss version="2.0"><channel><title>Test Cast</title>
<item><title>One</title><guid>1</guid><enclosure url="https://cdn.example/1.mp3" type="audio/mpeg" length="10"/></item>
</channel></rss>`;

let server: http.Server;
let base: string;
const hits: Record<string, number> = {};

beforeAll(async () => {
    server = http.createServer((req, res) => {
        const url = req.url ?? "";
        hits[url] = (hits[url] ?? 0) + 1;
        if (url === "/secret") {
            res.writeHead(200, { "Content-Type": "application/rss+xml" });
            res.end(FEED.replace("Test Cast", "SECRET"));
        } else if (url === "/public/feed-to-secret" || url === "/public/audio-to-secret") {
            res.writeHead(301, { Location: `${base}/secret` });
            res.end();
        } else if (url === "/public/feed-moved") {
            res.writeHead(302, { Location: "/public/feed" });
            res.end();
        } else if (url === "/public/feed") {
            if (req.headers["if-none-match"] === '"v1"') {
                res.writeHead(304);
                res.end();
                return;
            }
            res.writeHead(200, { "Content-Type": "application/rss+xml", ETag: '"v1"' });
            res.end(FEED);
        } else if (url === "/public/huge-feed") {
            res.writeHead(200, { "Content-Type": "application/rss+xml" });
            const chunk = Buffer.alloc(1024 * 1024, 0x20);
            let sent = 0;
            const pump = () => {
                while (sent < 25) {
                    sent++;
                    if (!res.write(chunk)) return res.once("drain", pump);
                }
                res.end();
            };
            res.on("error", () => undefined);
            pump();
        } else if (url === "/public/loop") {
            res.writeHead(302, { Location: "/public/loop" });
            res.end();
        } else if (url === "/public/audio") {
            res.writeHead(206, { "Content-Type": "audio/mpeg", "Content-Range": "bytes 0-3/4" });
            res.end("abcd");
        } else {
            res.writeHead(404);
            res.end();
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    mockAllowed.prefix = `${base}/public/`;
});

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
    for (const key of Object.keys(hits)) delete hits[key];
});

describe("safeAxiosRequest", () => {
    it("refuses a redirect to an internal address before contacting it", async () => {
        await expect(safeAxiosGet(`${base}/public/feed-to-secret`)).rejects.toBeInstanceOf(SafeHttpBlockedError);
        expect(hits["/secret"]).toBeUndefined();
    });

    it("refuses a streamed enclosure that redirects inward, for GET and HEAD", async () => {
        await expect(
            safeAxiosGet(`${base}/public/audio-to-secret`, {
                responseType: "stream",
                headers: { Range: "bytes=0-3" },
            }),
        ).rejects.toBeInstanceOf(SafeHttpBlockedError);
        await expect(safeAxiosHead(`${base}/public/audio-to-secret`)).rejects.toBeInstanceOf(SafeHttpBlockedError);
        expect(hits["/secret"]).toBeUndefined();
    });

    it("refuses an internal first address", async () => {
        await expect(safeAxiosGet(`${base}/secret`)).rejects.toBeInstanceOf(SafeHttpBlockedError);
        expect(hits["/secret"]).toBeUndefined();
    });

    it("follows a redirect between public addresses", async () => {
        const res = await safeAxiosGet<string>(`${base}/public/feed-moved`, { responseType: "text" });
        expect(res.status).toBe(200);
        expect(res.data).toContain("Test Cast");
    });

    it("stops after the redirect limit", async () => {
        await expect(safeAxiosGet(`${base}/public/loop`, { maxRedirects: 3 })).rejects.toThrow("Too many redirects");
        expect(hits["/public/loop"]).toBe(4);
    });

    it("rejects a status the caller does not accept, as axios would", async () => {
        await expect(safeAxiosGet(`${base}/public/nope`)).rejects.toMatchObject({ response: { status: 404 } });
    });

    it("hands back a range response the caller accepts", async () => {
        const res = await safeAxiosGet(`${base}/public/audio`, {
            headers: { Range: "bytes=0-3" },
            validateStatus: (s) => s === 206 || s === 200,
            responseType: "text",
        });
        expect(res.status).toBe(206);
        expect(res.data).toBe("abcd");
    });
});

describe("rssParserService.parseFeed", () => {
    it("parses a feed behind a public redirect", async () => {
        const result = await rssParserService.parseFeed(`${base}/public/feed-moved`);
        expect(result.notModified).toBeFalsy();
        if (!result.notModified) expect(result.podcast.title).toBe("Test Cast");
    });

    it("treats 304 as not modified, not as a redirect", async () => {
        const result = await rssParserService.parseFeed(`${base}/public/feed`, { etag: '"v1"' });
        expect(result.notModified).toBe(true);
    });

    it("refuses a feed that redirects to an internal address", async () => {
        await expect(rssParserService.parseFeed(`${base}/public/feed-to-secret`)).rejects.toThrow();
        expect(hits["/secret"]).toBeUndefined();
    });

    it("refuses a feed larger than the cap", async () => {
        await expect(rssParserService.parseFeed(`${base}/public/huge-feed`)).rejects.toThrow();
    });
});
