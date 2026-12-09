// Audiobooks. They live in an Audiobookshelf server next to Kima; Kima keeps a copy of the list and
// passes the audio through. Every time and length here is in seconds, counted over the whole book.
//
// All accounts of one Kima server reach Audiobookshelf through the same Audiobookshelf account. The
// place in a book is kept per Kima account in Kima, and also written to that one shared Audiobookshelf
// account, where the last writer wins.

import { z } from "zod";
import { isoDateTime } from "./common";

/**
 * Where the account stopped in a book, or null when it never started it. `currentTime` is seconds from
 * the start of the whole book, `progress` the same as a share of its length (0 to 100; 0 when the
 * length is not known).
 */
const bookProgress = z
    .object({
        currentTime: z.number(),
        progress: z.number(),
        isFinished: z.boolean(),
        lastPlayedAt: isoDateTime,
    })
    .nullable();

const book = {
    /** The book's id in Audiobookshelf. */
    id: z.string(),
    title: z.string(),
    /** "Unknown Author" when Audiobookshelf names none. */
    author: z.string(),
    narrator: z.string().nullable(),
    description: z.string().nullable(),
    /** `/audiobooks/<id>/cover`, a path relative to `/api`, or null when the book has no picture. */
    coverUrl: z.string().nullable(),
    /** Seconds, with a fraction; 0 when not known. */
    duration: z.number(),
    progress: bookProgress,
};

const listedBook = {
    ...book,
    /** `sequence` is text ("1", "2.5"); "1" when the series does not number the book. */
    series: z.object({ name: z.string(), sortName: z.string(), sequence: z.string() }).nullable(),
    genres: z.array(z.string()),
    /** How many audio files the book has. Absent while the server has not counted them. */
    trackCount: z.number().int().optional(),
};

/**
 * `GET /api/audiobooks` on a server where Audiobookshelf is not enabled: this object instead of the
 * list, with status 200. `capabilities.audiobooks` in the bootstrap says the same beforehand.
 */
export const audiobooksOff = z.object({
    configured: z.literal(false),
    enabled: z.literal(false),
    audiobooks: z.array(z.unknown()).max(0),
});

/**
 * `GET /api/audiobooks` with Audiobookshelf enabled: every book, in the order of `sortName` (the title
 * without a leading article). The answer is the array itself and is not paged: a large collection
 * arrives in one answer.
 */
export const audiobookList = z.array(z.object({ ...listedBook, sortName: z.string() }));

/** `GET /api/audiobooks/series/:name`: the books of one series, in the order of their sequence text. */
export const audiobookSeries = z.array(z.object(listedBook));

/**
 * `GET /api/audiobooks/:id`: one book. Unlike the list it has no `series` and no `genres`.
 *
 * `tracks` are the book's audio files in order. A book of several files is streamed one file per
 * request (`?trackIndex=<index>`): to play from a place in the book, take the last track whose
 * `startOffset` is not after it and seek to the place minus that `startOffset`. `tracks` is empty when
 * the server does not know the files yet; the stream then gives the first file.
 *
 * `sections` are the chapters: `index` counts from 1, `start` is seconds from the start of the whole
 * book. The list may be empty.
 */
export const audiobookDetail = z.object({
    ...book,
    tracks: z.array(
        z.object({
            /** The number to send as `trackIndex`. It is Audiobookshelf's and need not start at 1. */
            index: z.number().int(),
            /** Seconds from the start of the whole book to the start of this file. */
            startOffset: z.number(),
            duration: z.number(),
        }),
    ),
    sections: z.array(
        z.object({
            index: z.number().int(),
            title: z.string(),
            start: z.number(),
        }),
    ),
    trackCount: z.number().int().optional(),
});

/**
 * `POST /api/audiobooks/:id/progress` with `{ currentTime, duration, isFinished }`: seconds from the
 * start of the whole book, the book's length in seconds, and whether it was heard to the end. A
 * `currentTime` or `duration` that is no finite number is saved as 0, and a negative one as 0, rather
 * than refused. The place is saved in Kima for the account and then written to Audiobookshelf; if that
 * second write fails the answer is still a success.
 *
 * On a server where Audiobookshelf is not enabled the answer is `{ success: false, message }`, with
 * status 200, and nothing is saved.
 */
export const audiobookProgressSaved = z.discriminatedUnion("success", [
    z.object({
        success: z.literal(true),
        progress: z.object({
            currentTime: z.number(),
            /** 0 to 100; 0 when the length is not known. */
            progress: z.number(),
            isFinished: z.boolean(),
        }),
    }),
    z.object({ success: z.literal(false), message: z.string() }),
]);

/**
 * `DELETE /api/audiobooks/:id/progress`: the book reads as never started, in Kima and in the shared
 * Audiobookshelf account. `success` is false, with status 200, when Audiobookshelf is not enabled.
 */
export const audiobookProgressCleared = z.object({
    success: z.boolean(),
    message: z.string(),
});

/**
 * Headers of `GET /api/audiobooks/:id/stream?trackIndex=<index>`: one audio file of the book, passed
 * through from Audiobookshelf. Status 200 for the whole file, 206 for a `Range` request (then with
 * `content-range`), 416 for a range past the end. Without `trackIndex` it is the first file; an index
 * the book does not have also gives the first file, not an error.
 *
 * There is no `etag`: the headers are Audiobookshelf's own. `content-length` is there whenever
 * Audiobookshelf sends one, which it does for a file. With Audiobookshelf not enabled the answer is 503.
 */
export const audiobookAudioHeaders = z.object({
    "content-type": z.string(),
    "accept-ranges": z.string(),
    "content-length": z.string().regex(/^\d+$/).optional(),
    "content-range": z.string().regex(/^bytes \d+-\d+\/\d+$/).optional(),
});

/**
 * Headers of `GET /api/audiobooks/:id/cover`. This one route answers without a sign-in, today: a book's
 * picture can be fetched by anyone who knows the book's id. An app may send its key all the same.
 * `etag` is there when the server holds the picture itself, and absent when it passes it through from
 * Audiobookshelf. 404 when the book has no picture.
 */
export const audiobookCoverHeaders = z.object({
    "content-type": z.string().regex(/^image\//),
    etag: z.string().optional(),
});
