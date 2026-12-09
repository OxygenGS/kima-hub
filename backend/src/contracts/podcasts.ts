// Podcasts: the shows an account follows, their episodes, where the account stopped in each, and the audio.
//
// A podcast and its episodes are shared by every account that follows the show; the place in an episode
// belongs to one account. Every time and length here is in seconds.

import { z } from "zod";
import { count, isoDateTime } from "./common";

/**
 * Where the account stopped in an episode, or null when it never started one. `currentTime` is seconds
 * into the episode, `progress` the same as a share of its length (0 to 100; 0 when the length is not
 * known). `lastPlayedAt` is when the place was last saved.
 */
const episodeProgress = z
    .object({
        currentTime: z.number(),
        progress: z.number(),
        isFinished: z.boolean(),
        lastPlayedAt: isoDateTime,
    })
    .nullable();

/**
 * `GET /api/podcasts`: the shows the account follows, the one followed last first. The answer is the
 * array itself and is not paged. Each show carries its five newest episodes; the rest come from
 * `GET /api/podcasts/:id/episodes`.
 *
 * `coverUrl` is one of three things. A path that starts with `/` (`/podcasts/<id>/cover`) is relative to
 * `/api` and needs the app's key, like every other request. Anything else is a full address at the
 * show's publisher, fetched without a key. Null means no picture. An episode's `coverUrl` follows the
 * same rule (`/podcasts/episodes/<id>/cover`).
 */
export const podcastList = z.array(
    z.object({
        id: z.string(),
        title: z.string(),
        author: z.string().nullable(),
        /** As the feed gives it: often HTML. */
        description: z.string().nullable(),
        coverUrl: z.string().nullable(),
        /** How many episodes the feed held when it was last read. */
        episodeCount: count,
        episodes: z.array(
            z.object({
                id: z.string(),
                title: z.string(),
                description: z.string().nullable(),
                /** Whole seconds, as the feed says; 0 when it does not say. */
                duration: z.number().int(),
                publishedAt: isoDateTime,
                coverUrl: z.string().nullable(),
                progress: episodeProgress,
            }),
        ),
    }),
);

/** An episode as the detail and the episode pages describe it. */
const episode = z.object({
    id: z.string(),
    title: z.string(),
    /** As the feed gives it: often HTML. */
    description: z.string().nullable(),
    /** Whole seconds, as the feed says; 0 when it does not say. */
    duration: z.number().int(),
    publishedAt: isoDateTime,
    episodeNumber: z.number().int().nullable(),
    season: z.number().int().nullable(),
    /** The episode's own picture at its publisher: a full address, or null when it has none of its own. */
    imageUrl: z.string().nullable(),
    /** The server holds this episode's audio for this account, so its stream answers `Range` dependably. */
    isDownloaded: z.boolean(),
    progress: episodeProgress,
});

/**
 * `GET /api/podcasts/:id?limit=<n>&offset=<n>&order=newest|oldest`: one followed show with a page of
 * its episodes (50 unless `limit` says otherwise, at most 200, newest first unless `order=oldest`).
 * `episodeTotal` says how many there are in all. A show the account does not follow answers 404.
 *
 * Unlike the list, `coverUrl` here is always the full address at the publisher, or null.
 */
export const podcastDetail = z.object({
    id: z.string(),
    title: z.string(),
    author: z.string().nullable(),
    description: z.string().nullable(),
    coverUrl: z.string().nullable(),
    feedUrl: z.string(),
    episodes: z.array(episode),
    episodeTotal: count,
    episodeOffset: count,
    episodeLimit: count,
    isSubscribed: z.literal(true),
});

/**
 * `GET /api/podcasts/:id/episodes?limit=<n>&offset=<n>&order=newest|oldest`: a page of a show's
 * episodes. Paging is by offset: an episode that arrives between two requests shifts the pages by one,
 * so one episode may be seen twice. A `limit` or `offset` that is no number falls back to 50 and 0.
 */
export const podcastEpisodes = z.object({
    episodes: z.array(episode),
    total: count,
    offset: count,
    limit: count,
});

/**
 * `POST /api/podcasts/subscribe` with `{ feedUrl }` (or `{ itunesId }`). Following a show that is
 * already followed is the same answer, with another `message`. A feed that cannot be read answers 422,
 * an address the server may not fetch 400.
 */
export const podcastSubscribed = z.object({
    success: z.literal(true),
    podcast: z.object({ id: z.string(), title: z.string() }),
    message: z.string(),
});

/**
 * `DELETE /api/podcasts/:id/unsubscribe`. Also removes the account's places in the show's episodes.
 * 404 when the account does not follow the show.
 */
export const podcastUnsubscribed = z.object({
    success: z.literal(true),
    message: z.string(),
});

/**
 * `GET /api/podcasts/:id/refresh`: reads the show's feed now. A GET that changes something: it may take
 * as long as the publisher takes to answer, and must not be repeated automatically.
 */
export const podcastRefreshed = z.object({
    success: z.literal(true),
    newEpisodesCount: count,
    totalEpisodes: count,
    message: z.string(),
});

/**
 * `GET /api/podcasts/discover/top?limit=<n>`: popular shows from outside catalogues, at most 50. The
 * answer is the array itself, and is empty when the catalogues cannot be reached.
 *
 * `id` is what `GET /api/podcasts/preview/:id` takes: an iTunes number, or `deezer:<number>`. It is not
 * the id of a followed show. A show can be followed directly when `feedUrl` is there; otherwise ask the
 * preview for it first. `coverUrl` is a full outside address.
 */
export const podcastTop = z.array(
    z.object({
        id: z.string(),
        title: z.string(),
        /** Empty when the catalogue does not name one. */
        author: z.string(),
        coverUrl: z.string().nullish(),
        feedUrl: z.string().nullish(),
        genres: z.array(z.string()),
        /** 0 when the catalogue does not say. */
        episodeCount: count,
        itunesId: z.string().nullable(),
        isExternal: z.literal(true),
    }),
);

/**
 * `GET /api/podcasts/preview/:id`: a show from an outside catalogue before it is followed, with its
 * three newest episodes when its feed could be read in time (otherwise `previewEpisodes` is empty and
 * `description` may be too). `feedUrl` is what to send to `subscribe`; when it is missing the show
 * cannot be followed. `subscribedPodcastId` is the followed show's id when `isSubscribed`, else null.
 */
export const podcastPreview = z.object({
    itunesId: z.string().nullable(),
    title: z.string(),
    author: z.string(),
    description: z.string(),
    coverUrl: z.string().nullish(),
    feedUrl: z.string().nullish(),
    genres: z.array(z.string()),
    episodeCount: count,
    previewEpisodes: z.array(
        z.object({
            title: z.string(),
            publishedAt: isoDateTime,
            /** Whole seconds; 0 when the feed does not say. */
            duration: z.number(),
        }),
    ),
    isSubscribed: z.boolean(),
    subscribedPodcastId: z.string().nullable(),
});

/**
 * `POST /api/podcasts/:podcastId/episodes/:episodeId/progress` with `{ currentTime, duration,
 * isFinished }`: seconds into the episode, the episode's length in seconds as the player measured it
 * (optional), and whether it was heard to the end (optional, false when left out). Numbers must be
 * finite and not negative; anything else answers 400. An episode that does not exist, belongs to
 * another show, or a show the account does not follow answers 404. The last write wins.
 */
export const podcastProgressSaved = z.object({
    success: z.literal(true),
    progress: z.object({
        currentTime: z.number(),
        /** 0 to 100; 0 when no length was ever sent. */
        progress: z.number(),
        isFinished: z.boolean(),
    }),
});

/** `DELETE /api/podcasts/:podcastId/episodes/:episodeId/progress`: the episode reads as never started. */
export const podcastProgressCleared = z.object({
    success: z.literal(true),
    message: z.string(),
});

/**
 * Headers of `GET /api/podcasts/:podcastId/episodes/:episodeId/stream` for an episode whose audio the
 * server holds. Status 200 for the whole file, 206 for a `Range` request (then with `content-range`),
 * 416 for a range past the end. `etag` names this version of the file: a download that was cut off may
 * go on with `Range` only while the `etag` is the one it started with. The route does not answer 304.
 *
 * An episode the server does not hold yet is passed through from its publisher while the server fetches
 * its own copy in the background. That answer has no `etag`, may lack `content-length`, and may ignore
 * `Range` and send the whole file with 200, as the publisher decides. `Range` is dependable only once
 * the episode is held, which `isDownloaded` on the episode and
 * `GET /api/podcasts/:podcastId/episodes/:episodeId/cache-status` report. An episode of a show the
 * account does not follow answers 404.
 */
export const podcastAudioHeaders = z.object({
    "content-type": z.string(),
    "accept-ranges": z.literal("bytes"),
    "content-length": z.string().regex(/^\d+$/),
    "content-range": z.string().regex(/^bytes \d+-\d+\/\d+$/).optional(),
    etag: z.string(),
});

/**
 * Headers of `GET /api/podcasts/:id/cover` and `GET /api/podcasts/episodes/:episodeId/cover`, the paths
 * a `coverUrl` in the list points to. Both need the app's key. When the server holds no copy of the
 * picture the answer is a redirect (302) to the publisher's address instead, and 404 when there is none.
 */
export const podcastCoverHeaders = z.object({
    "content-type": z.string().regex(/^image\//),
    etag: z.string(),
});
