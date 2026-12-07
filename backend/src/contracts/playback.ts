// Playing a track: the audio itself, pictures, and telling the server what was heard.

import { z } from "zod";

/**
 * `POST /api/plays`. The client reports how long it played; the server decides whether that counts.
 * Not counting is a normal answer, not a failure.
 */
export const playReport = z.discriminatedUnion("recorded", [
    z.object({ recorded: z.literal(true), playId: z.string() }),
    z.object({
        recorded: z.literal(false),
        /** "too-short", "not-enough-listened" or "duplicate" today; treat an unknown reason as "not counted". */
        reason: z.string(),
    }),
]);

/** `POST /api/library/tracks/:id/prewarm`, status 202: the server starts preparing the track, if needed. */
export const prewarmAccepted = z.object({ ok: z.literal(true) });

/**
 * Headers of `GET /api/library/tracks/:id/stream`. Status 200 for the whole file, 206 for a `Range`
 * request (then with `content-range`), 304 when `If-None-Match` names the current `etag`.
 */
export const audioHeaders = z.object({
    "content-type": z.string(),
    "accept-ranges": z.literal("bytes"),
    "content-length": z.string().regex(/^\d+$/),
    "content-range": z.string().regex(/^bytes \d+-\d+\/\d+$/).optional(),
    etag: z.string(),
});

/** Headers of `GET /api/library/cover-art`. */
export const imageHeaders = z.object({
    "content-type": z.string().regex(/^image\//),
    etag: z.string(),
});
