import { apiLimiter } from '../rateLimiter';
import express from 'express';
import request from 'supertest';

// express-rate-limit does not expose its options, so the skip behaviour is
// checked through a throwaway express app: a skipped request carries no RateLimit-* headers.
function makeSkipApp() {
    const app = express();
    app.use(apiLimiter);
    app.get('*', (_req, res) => res.status(200).json({ ok: true }));
    return app;
}

describe('apiLimiter skip predicate', () => {
    let app: express.Application;

    beforeAll(() => { app = makeSkipApp(); });

    it('skips a podcast stream URL that includes a ?token= query string', async () => {
        const res = await request(app)
            .get('/api/podcasts/p1/episodes/e1/stream?token=eyJhbGci')
            .expect(200);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    it('skips a track stream URL', async () => {
        const res = await request(app)
            .get('/api/library/tracks/track-123/stream?token=abc')
            .expect(200);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    it('skips the health endpoint', async () => {
        const res = await request(app).get('/health').expect(200);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    it('does not skip a non-stream podcast path', async () => {
        const res = await request(app)
            .get('/api/podcasts/p1/episodes?token=abc')
            .expect(200);
        expect(res.headers['ratelimit-limit']).toBeDefined();
    });
});

describe('createRateLimiter', () => {
    it('raises no proxy-trust warning behind the trusted proxy chain', async () => {
        const { createRateLimiter, trustOneProxyHop } = await import('../rateLimiter');
        const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
        const app = express();
        trustOneProxyHop(app);
        expect(app.get('trust proxy')).toBe(1);
        app.use(createRateLimiter({ windowMs: 60 * 1000, max: 10 }));
        app.get('*', (_req, res) => res.status(200).json({ ok: true }));

        await request(app).get('/rest/ping.view').set('X-Forwarded-For', '10.0.0.5').expect(200);

        const warned = errors.mock.calls.some((args) =>
            args.some((a) => String((a as Error)?.message ?? a).includes('ERR_ERL_PERMISSIVE_TRUST_PROXY') ||
                (a as { code?: string })?.code === 'ERR_ERL_PERMISSIVE_TRUST_PROXY'));
        errors.mockRestore();
        expect(warned).toBe(false);
    });
});

describe('subsonicLimiter media skip', () => {
    // Mounted like the Subsonic router: under /rest, before ".view" normalisation.
    // A fresh limiter per app so the counting tests do not share a store.
    function makeSubsonicApp() {
        let limiter: express.RequestHandler | undefined;
        jest.isolateModules(() => {
            limiter = require('../rateLimiter').subsonicLimiter;
        });
        const app = express();
        const router = express.Router();
        router.use(limiter!);
        router.all('*', (_req, res) => res.status(200).json({ ok: true }));
        app.use('/rest', router);
        return app;
    }

    it.each([
        '/rest/stream.view?id=t1&u=x',
        '/rest/stream?id=t1',
        '/rest/download.view?id=t1',
        '/rest/getTranscodeStream.view?mediaId=t1',
        '/rest/hls.m3u8?id=t1',
    ])('does not count %s against the per-IP budget', async (url) => {
        const res = await request(makeSubsonicApp()).get(url).expect(200);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    it('still counts metadata endpoints', async () => {
        const res = await request(makeSubsonicApp()).get('/rest/getAlbum.view?id=a1').expect(200);
        expect(res.headers['ratelimit-limit']).toBe('1500');
    });

    it('serves the next stream even after a sync burst used up the budget', async () => {
        const app = makeSubsonicApp();
        // Exhaust the limit with metadata calls (a library sync or cover prefetch).
        for (let i = 0; i < 1500; i += 100) {
            await Promise.all(Array.from({ length: 100 }, () => request(app).get('/rest/getCoverArt.view?id=a1')));
        }
        await request(app).get('/rest/getAlbum.view?id=a1').expect(429);
        await request(app).get('/rest/stream.view?id=next-track').expect(200);
    }, 60_000);

    it('matches only the media endpoint names', async () => {
        const { isSubsonicMediaPath } = await import('../rateLimiter');
        expect(isSubsonicMediaPath('/stream.view')).toBe(true);
        expect(isSubsonicMediaPath('/streamFoo.view')).toBe(false);
        expect(isSubsonicMediaPath('/getSong.view')).toBe(false);
    });
});
