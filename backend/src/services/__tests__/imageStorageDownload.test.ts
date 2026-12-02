/**
 * downloadAndStoreImage fetches artwork URLs that come from third-party
 * metadata. A loopback server plays a public host (URLs under `/public`, let
 * through the SSRF check) and an internal one (refused by the real check).
 */
import http from "http";
import type { AddressInfo } from "net";
import fs from "fs";
import path from "path";

const mockAllowed: { prefix: string } = { prefix: "http://127.0.0.1:0/public/" };
jest.mock("../../utils/ssrf", () => {
    const actual = jest.requireActual("../../utils/ssrf");
    return {
        ...actual,
        validateUrlForFetch: jest.fn(async (url: string) =>
            url.startsWith(mockAllowed.prefix) ? null : actual.validateUrlForFetch(url),
        ),
    };
});

jest.mock("../../config", () => ({
    config: { music: { transcodeCachePath: `/tmp/kima-store-dl-${process.pid}/transcode` } },
    USER_AGENT: "Kima/test",
}));

import { downloadAndStoreImage } from "../imageStorage";

const COVERS = `/tmp/kima-store-dl-${process.pid}/covers`;
const image = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);
let server: http.Server;
let base: string;
let secretHits = 0;

beforeAll(async () => {
    server = http.createServer((req, res) => {
        if (req.url === "/secret") {
            secretHits++;
            res.writeHead(200, { "Content-Type": "image/jpeg" });
            res.end(image);
        } else if (req.url === "/public/to-secret") {
            res.writeHead(302, { Location: `${base}/secret` });
            res.end();
        } else if (req.url === "/public/image.jpg") {
            res.writeHead(200, { "Content-Type": "image/jpeg" });
            res.end(image);
        } else if (req.url === "/public/huge.jpg") {
            res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": String(40 * 1024 * 1024) });
            res.end();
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
    fs.rmSync(path.dirname(COVERS), { recursive: true, force: true });
});

describe("downloadAndStoreImage", () => {
    it("refuses a redirect to an internal address and stores nothing", async () => {
        await expect(downloadAndStoreImage(`${base}/public/to-secret`, "leak", "album")).resolves.toBeNull();
        expect(secretHits).toBe(0);
        expect(fs.existsSync(path.join(COVERS, "albums", "leak.jpg"))).toBe(false);
    });

    it("refuses an oversized image", async () => {
        await expect(downloadAndStoreImage(`${base}/public/huge.jpg`, "huge", "album")).resolves.toBeNull();
        expect(fs.existsSync(path.join(COVERS, "albums", "huge.jpg"))).toBe(false);
    });

    it("stores the image and drops resized copies of the one it replaces", async () => {
        fs.mkdirSync(path.join(COVERS, "albums"), { recursive: true });
        fs.writeFileSync(path.join(COVERS, "albums", "a1_w300.jpg"), "stale variant");
        fs.writeFileSync(path.join(COVERS, "albums", "a10_w300.jpg"), "another album");

        await expect(downloadAndStoreImage(`${base}/public/image.jpg`, "a1", "album")).resolves.toBe(
            "native:albums/a1.jpg",
        );
        expect(fs.readFileSync(path.join(COVERS, "albums", "a1.jpg")).equals(image)).toBe(true);
        expect(fs.existsSync(path.join(COVERS, "albums", "a1_w300.jpg"))).toBe(false);
        expect(fs.existsSync(path.join(COVERS, "albums", "a10_w300.jpg"))).toBe(true);
        expect(fs.readdirSync(path.join(COVERS, "albums")).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    });
});
