import type { Express } from "express";
import rateLimit, { Options } from "express-rate-limit";

/**
 * One hop: the web app, or a reverse proxy directly in front of the backend. Next.js passes the client's forwarded
 * address through and adds none, so no hop count protects direct access, where a client can claim any address. The
 * per-address limits are runaway limits only; guess limits protect the secrets.
 */
export function trustOneProxyHop(app: Express): void {
    app.set("trust proxy", 1);
}

// Every limiter is built here. These count per address: a runaway limit, never protection for a secret.
export function createRateLimiter(options: Partial<Options>) {
    return rateLimit({
        standardHeaders: true,
        legacyHeaders: false,
        ...options,
    });
}

// 5000 requests a minute per IP: only stops a runaway client loop.
export const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 5000,
    message: "Too many requests from this IP, please try again later.",
    skip: (req) => {
        // Never rate limit streaming, status polling, or health endpoints.
        // Use req.baseUrl + req.path (not req.path alone, which is relative to
        // the mount point) and not req.originalUrl (which includes the query
        // string -- stream URLs carry ?token= so endsWith("/stream") would fail).
        const fullPath = req.baseUrl + req.path;
        return (
            fullPath === "/health" ||
            fullPath === "/api/health" ||
            // Track streaming: /api/library/tracks/:id/stream
            (fullPath.startsWith("/api/library/tracks/") && fullPath.endsWith("/stream")) ||
            // Podcast streaming: /api/podcasts/:podcastId/episodes/:episodeId/stream
            (fullPath.startsWith("/api/podcasts/") && fullPath.endsWith("/stream")) ||
            // Soulseek search polling: /api/soulseek/search/:searchId (no /status suffix)
            /^\/api\/soulseek\/search\/[a-f0-9-]+$/.test(fullPath) ||
            // Spotify import status: /api/spotify/import/:jobId/status
            /^\/api\/spotify\/import\/[a-zA-Z0-9_-]+\/status$/.test(fullPath)
        );
    },
});

// Subsonic media endpoints. A player (e.g. Symfonium) requests the next track's
// stream as the current one ends; when the same address is mid-way through a
// library sync or cover-art prefetch, counting that request against the shared
// budget turned it into a 429 and playback stopped instead of advancing.
// Credential guessing stays bounded per user by subsonicAuth's guess limits.
const SUBSONIC_MEDIA_ENDPOINTS = new Set(["stream", "download", "hls", "getTranscodeStream"]);

export function isSubsonicMediaPath(routerPath: string): boolean {
    // Runs before the router's ".view" normalisation: accept both spellings
    // and the "/hls.m3u8" alias.
    const name = routerPath.replace(/^\/+/, "").replace(/\.(view|m3u8)$/, "");
    return SUBSONIC_MEDIA_ENDPOINTS.has(name);
}

// 1500 a minute per IP leaves room for clients such as Symfonium that sync one
// album per request; media streaming is never counted.
export const subsonicLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 1500,
    skip: (req) => isSubsonicMediaPath(req.path),
});

// A runaway limit: 20 failed logins per 15 minutes per address, not counting successful ones. Guess limits protect passwords.
export const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    skipSuccessfulRequests: true,
    message: "Too many login attempts, please try again in 15 minutes.",
});

// Webhook limiter (120 req/minute per IP). Requests carrying the configured
// Lidarr secret skip it (routes/webhooks.ts marks them), so only unauthenticated
// traffic is bounded.
export const webhookLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    message: "Too many webhook requests, please slow down.",
    skip: (_req, res) => res.locals.webhookVerified === true,
});

// 3,000 image requests a minute per IP: rapid navigation through cover-heavy pages
// must not exhaust the shared IP's budget; still bounded against runaway clients.
// Cover routes remain protected by requireAuthOrToken in routes/library/index.ts.
export const imageLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 3000,
    message: "Too many image requests, please slow down.",
});

