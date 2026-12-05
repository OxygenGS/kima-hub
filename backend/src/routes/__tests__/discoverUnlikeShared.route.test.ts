/**
 * Unliking a discovery album removes the shared OwnedAlbum row only when no
 * other user still likes that release.
 */

jest.mock('../../utils/db', () => ({
    prisma: {
        discoveryAlbum: { findFirst: jest.fn(), update: jest.fn(), count: jest.fn() },
        ownedAlbum: { deleteMany: jest.fn() },
        discoveryTrack: { findMany: jest.fn().mockResolvedValue([]) },
        play: { updateMany: jest.fn() },
    },
}));

jest.mock('../../utils/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../middleware/auth', () => ({
    requireMusicPermission: () => (_req: any, _res: any, next: any) => next(),
    requireAuthOrToken: (req: any, _res: any, next: any) => {
        req.user = { id: 'user-123' };
        next();
    },
    requireAdmin: (req: any, _res: any, next: any) => {
        req.user = { id: 'user-123', role: 'admin' };
        next();
    },
}));

jest.mock('../../workers/queues', () => ({
    discoverQueue: {
        getJob: jest.fn(),
        add: jest.fn(),
        getActive: jest.fn().mockResolvedValue([]),
        getWaiting: jest.fn().mockResolvedValue([]),
    },
    scanQueue: { add: jest.fn() },
}));
jest.mock('../../utils/systemSettings', () => ({
    getSystemSettings: jest.fn().mockResolvedValue({}),
}));
jest.mock('../../services/lidarr', () => ({ lidarrService: {} }));
jest.mock('../../utils/distributedLock', () => ({
    distributedLock: { withLock: jest.fn(async (_k: string, _t: number, fn: any) => fn()) },
}));
jest.mock('../../config', () => ({ config: { music: { musicPath: '/music' } } }));
const mockCancelJobs = jest.fn();
jest.mock('../../services/simpleDownloadManager', () => ({
    simpleDownloadManager: { cancelJobs: (...args: unknown[]) => mockCancelJobs(...args) },
}));

import express from 'express';
import request from 'supertest';
import discoverRoutes from '../discover';
import { prisma } from '../../utils/db';
import { redisClient } from '../../utils/redis';
import { closeClient } from '../../utils/closeRedisClient';

afterAll(async () => {
    // The router pulls in services/listenBrainz, which opens the shared Redis
    // client at import. Left open, Jest finishes the suite and outlives the
    // process on that socket.
    await closeClient(redisClient);
});

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use('/discover', discoverRoutes);
    return app;
}

beforeEach(() => {
    jest.clearAllMocks();
    (prisma.discoveryAlbum.findFirst as jest.Mock).mockResolvedValue({ id: 'da-1', rgMbid: 'rg-1' });
    (prisma.discoveryTrack.findMany as jest.Mock).mockResolvedValue([]);
});

it('keeps the library album while another user still likes it', async () => {
    (prisma.discoveryAlbum.count as jest.Mock).mockResolvedValue(1);

    const res = await request(makeApp()).delete('/discover/unlike').send({ albumId: 'rg-1' });

    expect(res.status).toBe(200);
    expect(prisma.discoveryAlbum.count).toHaveBeenCalledWith({
        where: { rgMbid: 'rg-1', status: 'LIKED', userId: { not: 'user-123' } },
    });
    expect(prisma.ownedAlbum.deleteMany).not.toHaveBeenCalled();
});

it('removes the library album when the last like goes', async () => {
    (prisma.discoveryAlbum.count as jest.Mock).mockResolvedValue(0);

    const res = await request(makeApp()).delete('/discover/unlike').send({ albumId: 'rg-1' });

    expect(res.status).toBe(200);
    expect(prisma.ownedAlbum.deleteMany).toHaveBeenCalledWith({
        where: { rgMbid: 'rg-1', source: 'discovery_liked' },
    });
});
