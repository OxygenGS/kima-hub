// Range handling on cached podcast files: unsatisfiable → 416 with
// Content-Range, multi-range → 200 full body, valid → 206 slice.

// Dynamic import of podcastDownload inside the route handler -- mock it.
jest.mock('../../services/podcastDownload', () => ({
    getCachedFilePath: jest.fn(),
    downloadInBackground: jest.fn(),
    isDownloading: jest.fn().mockReturnValue(false),
}));

jest.mock('../../utils/db', () => ({
    prisma: {
        podcastEpisode: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        podcast: {
            findUnique: jest.fn(),
            findMany: jest.fn(),
            count: jest.fn(),
        },
        podcastDownload: {
            deleteMany: jest.fn(),
        },
        // The stream route serves subscribers only.
        podcastSubscription: { findUnique: jest.fn().mockResolvedValue({ userId: "user-123", podcastId: "pod-1" }) },
    },
}));

jest.mock('../../utils/logger', () => ({
    logger: {
        error: jest.fn(),
        warn: jest.fn(),
        info: jest.fn(),
        debug: jest.fn(),
    },
}));

jest.mock('../../middleware/auth', () => ({
    // podcasts.ts pulls in the audiobooks router, whose sync route is admin-only.
    requireAdmin: jest.requireActual('../../middleware/auth').requireAdmin,
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: 'user-123' };
        next();
    },
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: 'user-123' };
        next();
    },
}));

jest.mock('../../services/rss-parser', () => ({
    rssParserService: { parseFeed: jest.fn() },
}));


jest.mock('../../services/deezer', () => ({
    deezerService: { searchPodcasts: jest.fn() },
    mergeAndDedupePodcasts: jest.fn().mockReturnValue([]),
}));

jest.mock('../../utils/ssrf', () => ({
    validateUrlForFetch: jest.fn().mockResolvedValue(null),
}));

import express from 'express';
import request from 'supertest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import podcastRoutes from '../podcasts';
import { prisma } from '../../utils/db';
import * as podcastDownload from '../../services/podcastDownload';

const BASE_EPISODE = {
    id: 'ep-1',
    podcastId: 'pod-1',
    title: 'Episode 1',
    audioUrl: 'http://example.com/ep1.mp3',
    mimeType: 'audio/mpeg',
    fileSize: null,
    guid: 'ep-1-guid',
};

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use('/podcasts', podcastRoutes);
    return app;
}

// ── Cached-path range policy ──────────────────────────────────────────────────

describe('cached-path range policy', () => {
    let app: express.Application;
    let tmpFile: string;
    const FILE_SIZE = 16384; // 16 KB

    beforeAll(async () => {
        tmpFile = path.join(os.tmpdir(), `kima-podcast-test-${Date.now()}.mp3`);
        // Fill with distinct byte pattern to verify slicing.
        const buf = Buffer.alloc(FILE_SIZE);
        for (let i = 0; i < FILE_SIZE; i++) buf[i] = i & 0xff;
        await fs.promises.writeFile(tmpFile, buf);
        app = makeApp();
    });

    afterAll(async () => {
        await fs.promises.unlink(tmpFile).catch(() => {});
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue(BASE_EPISODE);
        (podcastDownload.getCachedFilePath as jest.Mock).mockResolvedValue(tmpFile);
    });

    it('valid range -> 206 with the correct slice', async () => {
        const res = await request(app)
            .get('/podcasts/pod-1/episodes/ep-1/stream')
            .set('Range', 'bytes=0-99');

        expect(res.status).toBe(206);
        expect(res.headers['content-range']).toBe(`bytes 0-99/${FILE_SIZE}`);
        expect(res.headers['accept-ranges']).toBe('bytes');
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(parseInt(res.headers['content-length'])).toBe(100);
        expect(res.body.length).toBe(100);
        // First byte must match position 0 in the file (0 & 0xff = 0).
        expect(res.body[0]).toBe(0);
        // 100th byte must match position 99.
        expect(res.body[99]).toBe(99);
    });

    it('names the cached file the same in a whole and a partial answer, and anew once the file changed', async () => {
        const whole = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream');
        const part = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream').set('Range', 'bytes=0-99');

        expect(whole.status).toBe(200);
        expect(whole.headers.etag).toMatch(/^"[^"]+"$/);
        expect(part.headers.etag).toBe(whole.headers.etag);
        expect(new Date(whole.headers['last-modified']).getTime()).not.toBeNaN();

        // A file of another size is another version; a download may not go on from the old bytes.
        const stats = await fs.promises.stat(tmpFile);
        await fs.promises.appendFile(tmpFile, Buffer.alloc(16));
        try {
            const changed = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream').set('Range', 'bytes=0-99');
            expect(changed.status).toBe(206);
            expect(changed.headers.etag).not.toBe(whole.headers.etag);
        } finally {
            await fs.promises.truncate(tmpFile, stats.size);
        }
    });

    it('still answers 200 and 206, never 304, to a request that names the version it holds', async () => {
        const { headers } = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream');

        const whole = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream').set('If-None-Match', headers.etag);
        const part = await request(app)
            .get('/podcasts/pod-1/episodes/ep-1/stream')
            .set('Range', 'bytes=0-99')
            .set('If-Range', headers.etag);

        expect(whole.status).toBe(200);
        expect(part.status).toBe(206);
    });

    it('out-of-range -> 416 with Content-Range: bytes */<size>', async () => {
        const res = await request(app)
            .get('/podcasts/pod-1/episodes/ep-1/stream')
            .set('Range', `bytes=${FILE_SIZE + 100}-${FILE_SIZE + 200}`);

        expect(res.status).toBe(416);
        expect(res.headers['content-range']).toBe(`bytes */${FILE_SIZE}`);
    });

    it('multi-range -> 200 with full body', async () => {
        const res = await request(app)
            .get('/podcasts/pod-1/episodes/ep-1/stream')
            .set('Range', 'bytes=0-99,200-299');

        expect(res.status).toBe(200);
        expect(res.body.length).toBe(FILE_SIZE);
    });
});


describe("authenticated podcast artwork cache boundaries", () => {
    const app = makeApp();
    let coverFile: string;

    beforeAll(async () => {
        coverFile = path.join(os.tmpdir(), `kima-cover-policy-${Date.now()}.jpg`);
        await fs.promises.writeFile(coverFile, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    });
    afterAll(async () => {
        await fs.promises.unlink(coverFile).catch(() => {});
    });
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("revalidates podcast covers across user sessions", async () => {
        (prisma.podcast.findUnique as jest.Mock).mockResolvedValue({
            localCoverPath: coverFile, imageUrl: null,
        });
        const res = await request(app).get("/podcasts/pod-1/cover");
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-cache");
        expect(res.headers.vary).toContain("Authorization");
        expect(res.headers.vary).toContain("Cookie");
    });

    it("revalidates episode covers across user sessions", async () => {
        (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue({
            localCoverPath: coverFile, imageUrl: null,
        });
        const res = await request(app).get("/podcasts/episodes/ep-1/cover");
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-cache");
        expect(res.headers.vary).toContain("Authorization");
        expect(res.headers.vary).toContain("Cookie");
    });
});
