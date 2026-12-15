// The client contract, one entry per answer an installed app may rely on. The tests in ./__tests__ call
// the real routes, hold each answer against its schema here, and keep one example of every answer in
// apps/shared/contract/fixtures, where the app builds read them.

import { z } from "zod";
import { errorBody } from "./common";
import {
    apiKeyCreated,
    apiKeyRemoved,
    clientBootstrap,
    clientInfo,
    currentApiKey,
    deviceLinked,
    loginNeedsSecondFactor,
    loginSucceeded,
} from "./session";
import { albumDetail, albumList, artistList, artistOverview, libraryRevision, trackList, trackLoudness } from "./library";
import {
    playlistDeleted,
    playlistDetail,
    playlistItemMoved,
    playlistList,
    playlistSaved,
    playlistTrackRemoved,
    playlistTracksAdded,
} from "./playlists";
import {
    decadeList,
    flowFeedback,
    flowTracks,
    genreList,
    languageSaved,
    mixDetail,
    mixList,
    moodMix,
    moodPresets,
    radioTracks,
    recentlyAdded,
    recentlyListened,
    similarTracks,
    trackLyrics,
    vibePath,
    vibeSearch,
} from "./listening";
import { audioHeaders, imageHeaders, playReport, prewarmAccepted } from "./playback";
import { eventTicket, likeState, likedTrackIds, likedTrackList, playbackState, playbackStateConflict, playbackStateSaved } from "./sync";
import { searchResults } from "./search";
import {
    podcastAudioHeaders,
    podcastCoverHeaders,
    podcastDetail,
    podcastEpisodes,
    podcastList,
    podcastPreview,
    podcastProgressCleared,
    podcastProgressSaved,
    podcastRefreshed,
    podcastSubscribed,
    podcastTop,
    podcastUnsubscribed,
} from "./podcasts";
import {
    audiobookAudioHeaders,
    audiobookCoverHeaders,
    audiobookDetail,
    audiobookList,
    audiobookProgressCleared,
    audiobookProgressSaved,
    audiobookSeries,
    audiobooksOff,
} from "./audiobooks";
import { notificationChanged, notificationList, notificationUnreadCount } from "./notifications";
import { discoverCurrent, releaseDownloadRefused, releaseDownloadStarted, releaseRadar } from "./discover";
import { castCommandRefused, castDevices, castRefusal, castStatus } from "./cast";

export interface ContractEntry {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    /** The route, with `:name` for the parts a client fills in. */
    path: string;
    /** `none`: no sign-in. `signedIn`: an `X-API-Key` header, or a bearer token. */
    auth: "none" | "signedIn";
    status: number;
    /** The API level that introduced this answer. */
    since: number;
    /** The JSON body. Absent for audio and pictures, which have `headers` instead. */
    body?: z.ZodType;
    headers?: z.ZodType;
}

export const CLIENT_CONTRACT = {
    "client.info": { method: "GET", path: "/api/client/info", auth: "none", status: 200, since: 1, body: clientInfo },
    "client.bootstrap": { method: "GET", path: "/api/client/bootstrap", auth: "signedIn", status: 200, since: 1, body: clientBootstrap },
    // S27: a desktop app whose link an administrator approved with administrator rights. Its key has the
    // scope "full" and `permissions.admin` is true. No level was raised for it: an app never asks for
    // these rights, it reads what it was given here. A server from before S27 always answers "app".
    "client.bootstrap.administrator": { method: "GET", path: "/api/client/bootstrap", auth: "signedIn", status: 200, since: 5, body: clientBootstrap },

    "auth.login": { method: "POST", path: "/api/auth/login", auth: "none", status: 200, since: 1, body: loginSucceeded },
    "auth.login.second-factor": { method: "POST", path: "/api/auth/login", auth: "none", status: 200, since: 1, body: loginNeedsSecondFactor },
    "device-link.verify": { method: "POST", path: "/api/device-link/verify", auth: "none", status: 200, since: 1, body: deviceLinked },
    "api-keys.create": { method: "POST", path: "/api/api-keys", auth: "signedIn", status: 201, since: 1, body: apiKeyCreated },
    "api-keys.current": { method: "GET", path: "/api/api-keys/current", auth: "signedIn", status: 200, since: 1, body: currentApiKey },
    "api-keys.current.remove": { method: "DELETE", path: "/api/api-keys/current", auth: "signedIn", status: 200, since: 1, body: apiKeyRemoved },

    "library.artists": { method: "GET", path: "/api/library/artists", auth: "signedIn", status: 200, since: 1, body: artistList },
    "library.artist-overview": { method: "GET", path: "/api/library/artists/:id/overview", auth: "signedIn", status: 200, since: 1, body: artistOverview },
    "library.albums": { method: "GET", path: "/api/library/albums", auth: "signedIn", status: 200, since: 1, body: albumList },
    "library.album": { method: "GET", path: "/api/library/albums/:id", auth: "signedIn", status: 200, since: 1, body: albumDetail },
    "library.tracks": { method: "GET", path: "/api/library/tracks", auth: "signedIn", status: 200, since: 1, body: trackList },
    "library.tracks.loudness": { method: "GET", path: "/api/library/tracks/loudness", auth: "signedIn", status: 200, since: 1, body: trackLoudness },
    "library.revision": { method: "GET", path: "/api/library/revision", auth: "signedIn", status: 200, since: 3, body: libraryRevision },

    "playlists.list": { method: "GET", path: "/api/playlists", auth: "signedIn", status: 200, since: 1, body: playlistList },
    "playlists.detail": { method: "GET", path: "/api/playlists/:id", auth: "signedIn", status: 200, since: 1, body: playlistDetail },

    "playback.stream": { method: "GET", path: "/api/library/tracks/:id/stream", auth: "signedIn", status: 200, since: 1, headers: audioHeaders },
    "playback.stream.range": { method: "GET", path: "/api/library/tracks/:id/stream", auth: "signedIn", status: 206, since: 1, headers: audioHeaders },
    "playback.prewarm": { method: "POST", path: "/api/library/tracks/:id/prewarm", auth: "signedIn", status: 202, since: 1, body: prewarmAccepted },
    "playback.cover-art": { method: "GET", path: "/api/library/cover-art", auth: "signedIn", status: 200, since: 1, headers: imageHeaders },
    "plays.report": { method: "POST", path: "/api/plays", auth: "signedIn", status: 200, since: 1, body: playReport },
    "plays.report.not-counted": { method: "POST", path: "/api/plays", auth: "signedIn", status: 200, since: 1, body: playReport },
    "plays.report.later": { method: "POST", path: "/api/plays", auth: "signedIn", status: 200, since: 3, body: playReport },

    "search": { method: "GET", path: "/api/search", auth: "signedIn", status: 200, since: 2, body: searchResults },

    "likes.set": { method: "PUT", path: "/api/library/tracks/:id/like", auth: "signedIn", status: 200, since: 2, body: likeState },
    "likes.remove": { method: "DELETE", path: "/api/library/tracks/:id/like", auth: "signedIn", status: 200, since: 2, body: likeState },
    "likes.list": { method: "GET", path: "/api/library/liked", auth: "signedIn", status: 200, since: 2, body: likedTrackList },
    "likes.ids": { method: "GET", path: "/api/library/liked/ids", auth: "signedIn", status: 200, since: 2, body: likedTrackIds },

    "playback-state.read": { method: "GET", path: "/api/playback-state", auth: "signedIn", status: 200, since: 2, body: playbackState },
    "playback-state.save": { method: "POST", path: "/api/playback-state", auth: "signedIn", status: 200, since: 2, body: playbackStateSaved },
    "playback-state.conflict": { method: "POST", path: "/api/playback-state", auth: "signedIn", status: 409, since: 2, body: playbackStateConflict },
    "events.ticket": { method: "POST", path: "/api/events/ticket", auth: "signedIn", status: 200, since: 2, body: eventTicket },

    "playlists.create": { method: "POST", path: "/api/playlists", auth: "signedIn", status: 200, since: 2, body: playlistSaved },
    "playlists.update": { method: "PUT", path: "/api/playlists/:id", auth: "signedIn", status: 200, since: 2, body: playlistSaved },
    "playlists.add-tracks": { method: "POST", path: "/api/playlists/:id/items", auth: "signedIn", status: 200, since: 2, body: playlistTracksAdded },
    "playlists.move-item": { method: "PATCH", path: "/api/playlists/:id/items/:itemId/move", auth: "signedIn", status: 200, since: 2, body: playlistItemMoved },
    "playlists.remove-track": { method: "DELETE", path: "/api/playlists/:id/items/:trackId", auth: "signedIn", status: 200, since: 2, body: playlistTrackRemoved },
    "playlists.delete": { method: "DELETE", path: "/api/playlists/:id", auth: "signedIn", status: 200, since: 2, body: playlistDeleted },
    "playlists.read-only": { method: "POST", path: "/api/playlists/:id/items", auth: "signedIn", status: 409, since: 2, body: errorBody },

    "home.recently-listened": { method: "GET", path: "/api/library/recently-listened", auth: "signedIn", status: 200, since: 2, body: recentlyListened },
    "home.recently-added": { method: "GET", path: "/api/library/recently-added", auth: "signedIn", status: 200, since: 2, body: recentlyAdded },
    "radio.tracks": { method: "GET", path: "/api/library/radio", auth: "signedIn", status: 200, since: 2, body: radioTracks },
    "radio.genres": { method: "GET", path: "/api/library/genres", auth: "signedIn", status: 200, since: 2, body: genreList },
    "radio.decades": { method: "GET", path: "/api/library/decades", auth: "signedIn", status: 200, since: 2, body: decadeList },
    "mixes.list": { method: "GET", path: "/api/mixes", auth: "signedIn", status: 200, since: 2, body: mixList },
    "mixes.detail": { method: "GET", path: "/api/mixes/:id", auth: "signedIn", status: 200, since: 2, body: mixDetail },
    "mixes.moods": { method: "GET", path: "/api/mixes/mood/buckets/presets", auth: "signedIn", status: 200, since: 2, body: moodPresets },
    "mixes.mood": { method: "GET", path: "/api/mixes/mood/buckets/:mood", auth: "signedIn", status: 200, since: 2, body: moodMix },
    "flow.tracks": { method: "POST", path: "/api/vibe/flow", auth: "signedIn", status: 200, since: 2, body: flowTracks },
    "flow.feedback": { method: "PUT", path: "/api/vibe/flow/feedback", auth: "signedIn", status: 200, since: 2, body: flowFeedback },
    "flow.feedback.remove": { method: "DELETE", path: "/api/vibe/flow/feedback/:trackId", auth: "signedIn", status: 200, since: 2, body: flowFeedback },
    "similar.tracks": { method: "GET", path: "/api/vibe/similar/:trackId", auth: "signedIn", status: 200, since: 2, body: similarTracks },
    "similar.not-analysed": { method: "GET", path: "/api/vibe/similar/:trackId", auth: "signedIn", status: 404, since: 2, body: errorBody },
    "lyrics": { method: "GET", path: "/api/library/tracks/:id/lyrics", auth: "signedIn", status: 200, since: 2, body: trackLyrics },
    "lyrics.none": { method: "GET", path: "/api/library/tracks/:id/lyrics", auth: "signedIn", status: 200, since: 2, body: trackLyrics },
    "settings.language": { method: "PUT", path: "/api/settings/language", auth: "signedIn", status: 200, since: 2, body: languageSaved },

    "podcasts.list": { method: "GET", path: "/api/podcasts", auth: "signedIn", status: 200, since: 4, body: podcastList },
    "podcasts.detail": { method: "GET", path: "/api/podcasts/:id", auth: "signedIn", status: 200, since: 4, body: podcastDetail },
    "podcasts.episodes": { method: "GET", path: "/api/podcasts/:id/episodes", auth: "signedIn", status: 200, since: 4, body: podcastEpisodes },
    "podcasts.subscribe": { method: "POST", path: "/api/podcasts/subscribe", auth: "signedIn", status: 200, since: 4, body: podcastSubscribed },
    "podcasts.unsubscribe": { method: "DELETE", path: "/api/podcasts/:id/unsubscribe", auth: "signedIn", status: 200, since: 4, body: podcastUnsubscribed },
    "podcasts.refresh": { method: "GET", path: "/api/podcasts/:id/refresh", auth: "signedIn", status: 200, since: 4, body: podcastRefreshed },
    "podcasts.top": { method: "GET", path: "/api/podcasts/discover/top", auth: "signedIn", status: 200, since: 4, body: podcastTop },
    "podcasts.preview": { method: "GET", path: "/api/podcasts/preview/:itunesId", auth: "signedIn", status: 200, since: 4, body: podcastPreview },
    "podcasts.stream": { method: "GET", path: "/api/podcasts/:podcastId/episodes/:episodeId/stream", auth: "signedIn", status: 200, since: 4, headers: podcastAudioHeaders },
    "podcasts.stream.range": { method: "GET", path: "/api/podcasts/:podcastId/episodes/:episodeId/stream", auth: "signedIn", status: 206, since: 4, headers: podcastAudioHeaders },
    "podcasts.progress.save": { method: "POST", path: "/api/podcasts/:podcastId/episodes/:episodeId/progress", auth: "signedIn", status: 200, since: 4, body: podcastProgressSaved },
    "podcasts.progress.clear": { method: "DELETE", path: "/api/podcasts/:podcastId/episodes/:episodeId/progress", auth: "signedIn", status: 200, since: 4, body: podcastProgressCleared },
    "podcasts.cover": { method: "GET", path: "/api/podcasts/:id/cover", auth: "signedIn", status: 200, since: 4, headers: podcastCoverHeaders },
    "podcasts.episode-cover": { method: "GET", path: "/api/podcasts/episodes/:episodeId/cover", auth: "signedIn", status: 200, since: 4, headers: podcastCoverHeaders },

    "audiobooks.off": { method: "GET", path: "/api/audiobooks", auth: "signedIn", status: 200, since: 4, body: audiobooksOff },
    "audiobooks.list": { method: "GET", path: "/api/audiobooks", auth: "signedIn", status: 200, since: 4, body: audiobookList },
    "audiobooks.detail": { method: "GET", path: "/api/audiobooks/:id", auth: "signedIn", status: 200, since: 4, body: audiobookDetail },
    "audiobooks.series": { method: "GET", path: "/api/audiobooks/series/:seriesName", auth: "signedIn", status: 200, since: 4, body: audiobookSeries },
    "audiobooks.stream": { method: "GET", path: "/api/audiobooks/:id/stream", auth: "signedIn", status: 200, since: 4, headers: audiobookAudioHeaders },
    "audiobooks.stream.range": { method: "GET", path: "/api/audiobooks/:id/stream", auth: "signedIn", status: 206, since: 4, headers: audiobookAudioHeaders },
    "audiobooks.progress.save": { method: "POST", path: "/api/audiobooks/:id/progress", auth: "signedIn", status: 200, since: 4, body: audiobookProgressSaved },
    "audiobooks.progress.clear": { method: "DELETE", path: "/api/audiobooks/:id/progress", auth: "signedIn", status: 200, since: 4, body: audiobookProgressCleared },
    // The one route here that answers without a sign-in; an app sends its key all the same.
    "audiobooks.cover": { method: "GET", path: "/api/audiobooks/:id/cover", auth: "none", status: 200, since: 4, headers: audiobookCoverHeaders },

    "notifications.list": { method: "GET", path: "/api/notifications", auth: "signedIn", status: 200, since: 4, body: notificationList },
    "notifications.unread-count": { method: "GET", path: "/api/notifications/unread-count", auth: "signedIn", status: 200, since: 4, body: notificationUnreadCount },
    "notifications.read": { method: "POST", path: "/api/notifications/:id/read", auth: "signedIn", status: 200, since: 4, body: notificationChanged },
    "notifications.read-all": { method: "POST", path: "/api/notifications/read-all", auth: "signedIn", status: 200, since: 4, body: notificationChanged },
    "notifications.clear": { method: "POST", path: "/api/notifications/:id/clear", auth: "signedIn", status: 200, since: 4, body: notificationChanged },
    "notifications.clear-all": { method: "POST", path: "/api/notifications/clear-all", auth: "signedIn", status: 200, since: 4, body: notificationChanged },

    "vibe.search": { method: "POST", path: "/api/vibe/search", auth: "signedIn", status: 200, since: 4, body: vibeSearch },
    "vibe.search.unavailable": { method: "POST", path: "/api/vibe/search", auth: "signedIn", status: 504, since: 4, body: errorBody },
    "vibe.path": { method: "POST", path: "/api/vibe/path", auth: "signedIn", status: 200, since: 4, body: vibePath },
    "vibe.path.not-analysed": { method: "POST", path: "/api/vibe/path", auth: "signedIn", status: 400, since: 4, body: errorBody },

    "discover.current": { method: "GET", path: "/api/discover/current", auth: "signedIn", status: 200, since: 4, body: discoverCurrent },
    "releases.radar": { method: "GET", path: "/api/releases/radar", auth: "signedIn", status: 200, since: 4, body: releaseRadar },
    "releases.download": { method: "POST", path: "/api/releases/download/:albumMbid", auth: "signedIn", status: 200, since: 4, body: releaseDownloadStarted },
    "releases.download.refused": { method: "POST", path: "/api/releases/download/:albumMbid", auth: "signedIn", status: 403, since: 4, body: releaseDownloadRefused },

    "cast.devices": { method: "GET", path: "/api/cast/devices", auth: "signedIn", status: 200, since: 5, body: castDevices },
    "cast.devices.none": { method: "GET", path: "/api/cast/devices", auth: "signedIn", status: 200, since: 5, body: castDevices },
    "cast.status.idle": { method: "GET", path: "/api/cast/status", auth: "signedIn", status: 200, since: 5, body: castStatus },
    "cast.play": { method: "POST", path: "/api/cast/play", auth: "signedIn", status: 200, since: 5, body: castStatus },
    "cast.play.invalid": { method: "POST", path: "/api/cast/play", auth: "signedIn", status: 400, since: 5, body: castRefusal },
    "cast.play.device-gone": { method: "POST", path: "/api/cast/play", auth: "signedIn", status: 404, since: 5, body: castRefusal },
    "cast.play.nothing-castable": { method: "POST", path: "/api/cast/play", auth: "signedIn", status: 502, since: 5, body: castRefusal },
    "cast.play.unreachable": { method: "POST", path: "/api/cast/play", auth: "signedIn", status: 502, since: 5, body: castRefusal },
    "cast.status": { method: "GET", path: "/api/cast/status", auth: "signedIn", status: 200, since: 5, body: castStatus },
    "cast.control": { method: "POST", path: "/api/cast/control", auth: "signedIn", status: 200, since: 5, body: castStatus },
    "cast.control.invalid": { method: "POST", path: "/api/cast/control", auth: "signedIn", status: 400, since: 5, body: castRefusal },
    "cast.control.not-casting": { method: "POST", path: "/api/cast/control", auth: "signedIn", status: 409, since: 5, body: castCommandRefused },
    "cast.queue": { method: "POST", path: "/api/cast/queue", auth: "signedIn", status: 200, since: 6, body: castStatus },
    "cast.queue.not-casting": { method: "POST", path: "/api/cast/queue", auth: "signedIn", status: 409, since: 6, body: castCommandRefused },
    "cast.stop": { method: "POST", path: "/api/cast/stop", auth: "signedIn", status: 200, since: 5, body: castStatus },
    "cast.status.ended": { method: "GET", path: "/api/cast/status", auth: "signedIn", status: 200, since: 5, body: castStatus },

    "error.not-signed-in": { method: "GET", path: "/api/library/albums", auth: "none", status: 401, since: 1, body: errorBody },
    "error.not-found": { method: "GET", path: "/api/library/albums/:id", auth: "signedIn", status: 404, since: 1, body: errorBody },
    "error.not-an-api-key": { method: "GET", path: "/api/api-keys/current", auth: "signedIn", status: 404, since: 1, body: errorBody },
} as const satisfies Record<string, ContractEntry>;

export type ContractName = keyof typeof CLIENT_CONTRACT;
