/**
 * Per-podcast stream and refresh routes serve subscribers only, and an episode
 * is reachable only under its own podcast id.
 */

jest.mock('../../services/podcastDownload', () => ({
    getCachedFilePath: jest.fn().mockResolvedValue(null),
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
import podcastRoutes from '../podcasts';
import { prisma } from '../../utils/db';
import * as podcastDownload from '../../services/podcastDownload';

const app = express().use(express.json()).use('/podcasts', podcastRoutes);

beforeEach(() => {
    jest.clearAllMocks();
    (prisma.podcastEpisode.findUnique as jest.Mock).mockResolvedValue({
        id: 'ep-1', podcastId: 'pod-1', title: 'E', audioUrl: 'http://example.com/e.mp3',
        mimeType: 'audio/mpeg', fileSize: null, guid: 'g',
    });
});

describe('GET /podcasts/:podcastId/episodes/:episodeId/stream', () => {
    it('refuses a user not subscribed to the podcast', async () => {
        (prisma.podcastSubscription.findUnique as jest.Mock).mockResolvedValue(null);

        const res = await request(app).get('/podcasts/pod-1/episodes/ep-1/stream');

        expect(res.status).toBe(404);
        expect(podcastDownload.getCachedFilePath).not.toHaveBeenCalled();
        expect(podcastDownload.downloadInBackground).not.toHaveBeenCalled();
    });

    it('refuses an episode reached through another podcast id', async () => {
        (prisma.podcastSubscription.findUnique as jest.Mock).mockResolvedValue({ userId: 'user-123', podcastId: 'pod-mine' });

        const res = await request(app).get('/podcasts/pod-mine/episodes/ep-1/stream');

        expect(res.status).toBe(404);
        expect(podcastDownload.getCachedFilePath).not.toHaveBeenCalled();
    });
});

describe('GET /podcasts/:id/refresh', () => {
    it('refuses a user not subscribed to the podcast', async () => {
        (prisma.podcastSubscription.findUnique as jest.Mock).mockResolvedValue(null);

        const res = await request(app).get('/podcasts/pod-1/refresh');

        expect(res.status).toBe(404);
        expect(prisma.podcast.findUnique).not.toHaveBeenCalled();
    });
});
