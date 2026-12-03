// Answers every /api request of the frontend with synthetic data from catalog.js.
const C = require("./catalog");
const { albumSvg, artistSvg, renderPng } = require("./art");

const { artists, albums, tracks, artistById, albumById, trackById, coverByKey, apiTrack, apiAlbum, apiArtist } = C;

/** A quiet 4-minute mono WAV, so the browser has something real to play. */
function silentWav(seconds = 240, rate = 8000) {
    const samples = seconds * rate;
    const buf = Buffer.alloc(44 + samples * 2);
    buf.write("RIFF", 0); buf.writeUInt32LE(36 + samples * 2, 4); buf.write("WAVE", 8);
    buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write("data", 36); buf.writeUInt32LE(samples * 2, 40);
    return buf;
}
const wavCache = new Map();
const wavFor = (seconds) => { if (!wavCache.has(seconds)) wavCache.set(seconds, silentWav(seconds)); return wavCache.get(seconds); };

// What is "playing": the opening track of the first album.
const queueAlbum = albums[0];
const queue = [
    ...queueAlbum.trackIds.slice(0, 5).map((id) => apiTrack(trackById[id])),
    apiTrack(trackById[albums[2].trackIds[1]]),
    apiTrack(trackById[albums[5].trackIds[2]]),
    apiTrack(trackById[albums[8].trackIds[0]]),
    apiTrack(trackById[albums[11].trackIds[3]]),
    apiTrack(trackById[albums[6].trackIds[4]]),
];
const nowPlaying = queue[0];

const mixes = [
    ["Your Daily Mix", "Fresh picks from your library, every morning", [1, 4, 7, 9]],
    ["Late Night Drive", "Warm synths and slow tempos", [2, 3, 5, 13]],
    ["Morning Coffee", "Gentle acoustic starts", [6, 8, 10, 12]],
    ["Deep Focus", "Instrumental and ambient", [11, 14, 0, 6]],
    ["Feel-Good Friday", "High energy, bright moods", [4, 9, 2, 1]],
    ["Rediscover 2023", "Albums you loved and forgot", [1, 8, 10, 0]],
].map(([name, description, idx], i) => ({
    id: "mix-" + i,
    name,
    description,
    coverUrls: idx.map((n) => albums[n % albums.length].coverArt),
    trackCount: 25 + i * 5,
}));

const playlists = [
    ["Sunday Slow Burn", 34, [0, 2, 4, 6]],
    ["Running in Neon", 52, [3, 7, 9, 13]],
    ["Kitchen Disco", 41, [5, 11, 1, 8]],
    ["Rainy Window", 27, [10, 12, 14, 2]],
    ["Studio Picks", 18, [6, 0, 9, 3]],
].map(([name, n, idx], i) => ({
    id: "pl-" + i,
    name,
    trackCount: n,
    isPublic: i % 2 === 0,
    isOwner: true,
    user: { id: "u", username: "demo" },
    userId: "u",
    coverUrls: idx.map((k) => albums[k % albums.length].coverArt),
    items: [],
    createdAt: "2026-10-01T10:00:00.000Z",
    updatedAt: "2026-11-28T10:00:00.000Z",
}));

const json = (route, data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });

function page(list, url, key) {
    const limit = Number(url.searchParams.get("limit") || 50);
    const offset = Number(url.searchParams.get("offset") || 0);
    return { [key]: list.slice(offset, offset + limit), total: list.length, offset, limit };
}

async function handle(route, extra = {}) {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname.replace(/^\/api/, "");
    const m = req.method();
    const log = extra.log;
    if (log) log(m + " " + p + url.search.replace(/token=[^&]*&?/, ""));

    if (extra.override) {
        const r = extra.override(p, url, m);
        if (r !== undefined) return json(route, r);
    }

    // Images and audio
    let mm;
    if ((mm = p.match(/^\/library\/cover-art\/([^/?]+)/))) {
        const key = decodeURIComponent(mm[1]);
        const hit = coverByKey[key];
        if (!hit) return route.fulfill({ status: 404, body: "" });
        const png = await renderPng(key, hit.kind === "album" ? albumSvg(hit.item) : artistSvg(hit.item));
        return route.fulfill({ status: 200, contentType: "image/png", body: png, headers: { "cache-control": "max-age=3600" } });
    }
    if (/^\/playlists\/[^/]+\/cover/.test(p)) return route.fulfill({ status: 404, body: "" });
    if ((mm = p.match(/^\/library\/tracks\/([^/]+)\/stream$/)) || /\/stream$/.test(p)) {
        const t = mm && trackById[mm[1]];
        return route.fulfill({ status: 200, contentType: "audio/wav", body: wavFor(t ? t.duration : 240), headers: { "accept-ranges": "none" } });
    }

    switch (p) {
        case "/auth/me": return json(route, { id: "u", username: "demo", role: "admin", onboardingComplete: true, createdAt: "2025-01-01T00:00:00.000Z" });
        case "/branding": return json(route, { name: "Kima", tagline: "Your music, your way", accentColor: "#fca200", backgroundColor: "#0a0a0a", logoUrl: "/assets/images/kima.webp", faviconUrl: "/favicon.ico", hasCustomLogo: false, hasCustomFavicon: false });
        case "/connect/heartbeat": return json(route, { devices: [], ttlSeconds: 60, handoffs: { incoming: null, outgoing: null } });
        case "/connect/devices": return json(route, { devices: [] });
        case "/party/current": return json(route, { party: null, requests: [] });
        case "/whats-new/pending": return json(route, { releases: [] });
        case "/playlists": return json(route, playlists);
        case "/notifications": return json(route, []);
        case "/notifications/downloads/active": return json(route, []);
        case "/notifications/downloads/history": return json(route, []);
        case "/library/genres": return json(route, { genres: [["Dream Pop", 64], ["Synthwave", 48], ["Indie Folk", 41], ["Post-Rock", 33], ["Neo-Soul", 29], ["Ambient", 22]].map(([genre, count]) => ({ genre, count })) });
        case "/library/decades": return json(route, { decades: [[2020, 210], [2010, 120], [2000, 64], [1990, 30]].map(([decade, count]) => ({ decade, count })) });
        case "/library/recently-listened": return json(route, { items: artists.slice(0, 8).map((a) => ({ ...apiArtist(a), type: "artist" })) });
        case "/library/recently-added": return json(route, { artists: [artists[0], artists[2], artists[5], ...artists.slice(1)].filter((a, i, all) => all.indexOf(a) === i).map(apiArtist) });
        case "/recommendations/for-you": return json(route, { artists: artists.slice(4).concat(artists.slice(0, 4)).map(apiArtist) });
        case "/mixes": return json(route, mixes);
        case "/discover/popular-artists": return json(route, { artists: [] });
        case "/podcasts/discover/top": return json(route, []);
        case "/podcasts": return json(route, []);
        case "/audiobooks": return json(route, []);
        case "/browse/all": return json(route, { playlists: [], genres: [] });
        case "/playback-state/limit": return json(route, { maxQueueLength: 500 });
        case "/playback-state":
            if (m !== "GET") return json(route, { updatedAt: "2026-12-03T10:00:00.000Z" });
            if (extra.restorePlayback === false) return json(route, null);
            return json(route, { playbackType: "track", trackId: nowPlaying.id, queue, currentIndex: 0, isShuffle: false, updatedAt: "2026-12-03T10:00:00.000Z" });
        case "/events/ticket": return json(route, { ticket: "x" });
        case "/system/features": return json(route, { musicCNN: true, vibeEmbeddings: true, audiobookshelfEnabled: false });
        case "/settings": return json(route, { playbackQuality: "original", wifiOnly: false, offlineEnabled: false, maxCacheSizeMb: 2048, hasListenbrainzToken: false, shareLiveListening: false, liveSharingAvailable: false });
        case "/system-settings": return json(route, SYSTEM_SETTINGS);
        case "/system-settings/public-config": return json(route, { publicUrl: "" });
        case "/system-settings/gpu": return json(route, { available: false, enabled: false });
        case "/auth/2fa/status": return json(route, { enabled: true });
        case "/auth/users": return json(route, [
            { id: "u", username: "demo", role: "admin", createdAt: "2025-01-01T00:00:00.000Z" },
            { id: "u2", username: "listener", role: "user", createdAt: "2025-06-01T00:00:00.000Z" },
        ]);
        case "/api-keys": return json(route, { apiKeys: [], keys: [] });
        case "/library/corrupt-tracks": return json(route, { tracks: [], total: 0 });
        case "/search": {
            const q = (url.searchParams.get("q") || url.searchParams.get("query") || "").toLowerCase();
            const hit = (s) => s.toLowerCase().includes(q);
            return json(route, {
                artists: artists.filter((a) => hit(a.name)).map((a) => ({ ...apiArtist(a), heroUrl: a.coverArt })),
                albums: albums.filter((a) => hit(a.title)).map((a) => ({ ...apiAlbum(a), albumId: a.id })),
                tracks: tracks.filter((t) => hit(t.title)).slice(0, 4).map((t) => {
                    const x = apiTrack(t);
                    return { ...x, album: { ...x.album, coverUrl: x.album.coverArt } };
                }),
                podcasts: [], audiobooks: [], episodes: [],
            });
        }
        case "/playlists/studio": {
            const q = (url.searchParams.get("q") || "").toLowerCase();
            const items = playlists.filter((pl) => pl.name.toLowerCase().includes(q));
            return json(route, { items, total: items.length, page: 1, limit: 3 });
        }
        case "/enrichment/progress": {
            const n = (total, done) => ({ total, completed: done, pending: total - done, failed: 0, progress: Math.round((done / total) * 100) });
            return json(route, {
                source: "local",
                artists: n(12, 12),
                trackTags: { total: 128, enriched: 128, pending: 0, waiting: 0, progress: 100 },
                audioAnalysis: { ...n(128, 128), queued: 0, processing: 0, permanentlyFailed: 0, isBackground: false },
                clapEmbeddings: { ...n(128, 128), processing: 0, isBackground: false },
                similarity: { ...n(128, 128), isBackground: false },
                coreComplete: true,
                isFullyComplete: true,
            });
        }
        case "/enrichment/status": return json(route, null);
        case "/enrichment/failures/counts": return json(route, { total: 0, artist: 0, track: 0, audio: 0, vibe: 0 });
        case "/enrichment/concurrency": return json(route, { concurrency: 2, min: 1, max: 8 });
        case "/analysis/workers": return json(route, { workers: 2, cpuCores: 8, recommended: 2, description: "" });
        case "/analysis/clap-workers": return json(route, { workers: 1, cpuCores: 8, recommended: 1, description: "" });
        case "/library/album-cover-recovery/status":
        case "/library/artist-image-recovery/status": return json(route, { running: false, status: "idle", processed: 0, total: 0, recovered: 0, failed: 0 });
        case "/stats": return json(route, {});
        case "/vibe/map": return json(route, { tracks: VIBE_MAP, trackCount: VIBE_MAP.length });
        case "/mixes/mood/buckets/presets": return json(route, [
            ["happy", "Happy", "#fcb253", "Sun", 412], ["sad", "Melancholy", "#483ad9", "CloudRain", 236],
            ["chill", "Chill", "#0e6bd3", "Coffee", 538], ["aggressive", "Intense", "#e86690", "Flame", 174], ["party", "Party", "#a633c2", "PartyPopper", 301],
        ].map(([id, name, color, icon, trackCount]) => ({ id, name, color, icon, trackCount, pendingTracks: 0 })));
        case "/library/artists": return json(route, page(artists.map(apiArtist), url, "artists"));
        case "/library/albums": return json(route, page(albums.map((a) => apiAlbum(a)), url, "albums"));
        case "/library/tracks": return json(route, page(tracks.map(apiTrack), url, "tracks"));
    }
    if ((mm = p.match(/^\/library\/albums\/([^/]+)$/))) {
        const a = albumById[mm[1]];
        return a ? json(route, apiAlbum(a, true)) : json(route, { error: "not found" }, 404);
    }
    if ((mm = p.match(/^\/library\/tracks\/([^/]+)$/))) {
        const t = trackById[mm[1]];
        return t ? json(route, apiTrack(t)) : json(route, { error: "not found" }, 404);
    }
    if ((mm = p.match(/^\/library\/tracks\/([^/]+)\/lyrics$/))) return json(route, LYRICS);
    if (/^\/stats\/track\/[^/]+\/plays$/.test(p)) return json(route, { plays: 31, playCount: 31 });
    if (p === "/events") return route.fulfill({ status: 204, body: "" });
    if ((mm = p.match(/^\/library\/artists\/([^/]+)$/))) {
        const a = artistById[mm[1]];
        if (!a) return json(route, { error: "not found" }, 404);
        const ts = tracks.filter((t) => t.artistId === a.id);
        return json(route, { ...apiArtist(a), albums: a.albumIds.map((id) => apiAlbum(albumById[id])), topTracks: ts.slice(0, 5).map(apiTrack), similarArtists: artists.filter((x) => x.id !== a.id).slice(0, 6).map(apiArtist), bio: null });
    }
    if (extra.fallback) {
        const r = extra.fallback(p, url, m);
        if (r !== undefined) return json(route, r);
    }
    if (extra.unknown) extra.unknown(m + " " + p);
    return json(route, {});
}

/** A synthetic 3D vibe map: five mood clusters of invented tracks, coordinates in 0..1. */
const VIBE_MAP = (() => {
    const r = C.rng(42);
    const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += r(); return (s - 3) / 3; };
    const moods = [
        ["moodHappy", [0.72, 0.62, 0.55], 0.85], ["moodSad", [0.25, 0.3, 0.45], 0.2],
        ["moodRelaxed", [0.35, 0.68, 0.5], 0.4], ["moodAggressive", [0.75, 0.25, 0.5], 0.95], ["moodParty", [0.55, 0.45, 0.7], 0.65],
    ];
    const out = [];
    for (let i = 0; i < 2400; i++) {
        const [mood, c, col] = moods[i % moods.length];
        const real = tracks[i % tracks.length];
        const album = albumById[real.albumId];
        const artist = artistById[real.artistId];
        const x = Math.min(0.98, Math.max(0.02, c[0] + gauss() * 0.1));
        const y = Math.min(0.98, Math.max(0.02, c[1] + gauss() * 0.1));
        const z = Math.min(0.98, Math.max(0.02, c[2] + gauss() * 0.1));
        out.push({
            id: i < tracks.length ? real.id : `vm-${i}`,
            x, y, z,
            colour: Math.min(1, Math.max(0, col + gauss() * 0.15 + (x - 0.5) * 0.3)),
            title: real.title,
            artist: artist.name,
            artistId: artist.id,
            albumId: album.id,
            coverUrl: album.coverArt,
            dominantMood: mood,
            moods: { [mood]: 0.7 + r() * 0.3 },
            energy: r(),
            valence: r(),
        });
    }
    return out;
})();

const SYSTEM_SETTINGS = {
    lidarrEnabled: false, lidarrUrl: "", lidarrApiKey: "", lidarrQualityProfileId: null, lidarrMetadataProfileId: null, lidarrRemoveJunk: false,
    fanartEnabled: false, fanartApiKey: "", acoustidApiKey: null,
    audiobookshelfEnabled: false, audiobookshelfUrl: "", audiobookshelfApiKey: "",
    soulseekUsername: "", soulseekPassword: "", soulseekMode: "p2p", slskdUrl: null, slskdApiKey: null,
    spotifyClientId: "", spotifyClientSecret: "",
    musicPath: "/music", downloadPath: "/music/Downloads",
    transcodeCacheMaxGb: 10, maxQueueLength: 500, maxCacheSizeMb: 2048, autoSync: true, autoEnrichMetadata: true,
    soulseekConcurrentDownloads: 3, downloadSource: "soulseek", primaryFailureFallback: "none", publicUrl: "",
};

const LYRICS = {
    syncedLyrics: [
        "[00:00.50] Morning folds the city into paper",
        "[00:06.20] Every window holding something gold",
        "[00:12.00] I keep the radio low and let it wander",
        "[00:18.40] Through the static, slow light, slow light",
        "[00:24.80] We were never in a hurry to be older",
        "[00:31.10] Counting satellites like they were ours",
        "[00:37.60] Hold the moment, let it get a little closer",
        "[00:44.00] Slow light, slow light",
        "[00:50.50] Carry me home",
    ].join("\n"),
    plainLyrics: null,
    source: "embedded",
    lyrics: null,
};

module.exports = { handle, queue, nowPlaying, mixes, playlists, LYRICS };
