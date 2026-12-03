// An entirely invented music library for README screenshots.
// Every artist, album and track name is fictional; all artwork is generated here.

const ARTISTS = [
    { name: "Velvet Meridian", genre: "Dream Pop", albums: [["Slow Light Theory", 2025, "sun"], ["Paper Satellites", 2023, "rings"]] },
    { name: "Hollow Orchard", genre: "Indie Folk", albums: [["Amber Static", 2024, "blobs"]] },
    { name: "Lumen Arcadia", genre: "Synthwave", albums: [["Glass Harbour", 2026, "grid"], ["Neon Tidepools", 2022, "sun"]] },
    { name: "The Quiet Engines", genre: "Post-Rock", albums: [["Northbound Signals", 2025, "bands"]] },
    { name: "Saffron Tide", genre: "Neo-Soul", albums: [["Low Sun Arcade", 2024, "waves"]] },
    { name: "Coral Index", genre: "Electronic", albums: [["Night Swim Protocol", 2026, "rings"]] },
    { name: "Marrow & Pine", genre: "Folk", albums: [["Kindling Hours", 2023, "bauhaus"]] },
    { name: "Static Orchid", genre: "Shoegaze", albums: [["Fever Garden", 2025, "blobs"]] },
    { name: "Ivory Transit", genre: "Jazz", albums: [["Midnight Terminal", 2021, "bauhaus"]] },
    { name: "Cassette Weather", genre: "Lo-Fi", albums: [["Overcast FM", 2024, "waves"]] },
    { name: "Polar Echo Club", genre: "Ambient", albums: [["Aurora Dial", 2026, "bands"]] },
    { name: "Juniper Avenue", genre: "Indie Pop", albums: [["Small Hours Choir", 2025, "grid"]] },
];

const PALETTES = [
    ["#ff9a3c", "#ff4f7b", "#3a1c71", "#120b2e"],
    ["#ffd166", "#ef476f", "#118ab2", "#073b4c"],
    ["#f6c177", "#eb6f92", "#31748f", "#191724"],
    ["#a8e6cf", "#3d84a8", "#46cdcf", "#0b1d33"],
    ["#fca200", "#e86690", "#7731d2", "#0e1020"],
    ["#ffb4a2", "#e5989b", "#6d6875", "#1d1a24"],
    ["#c3f584", "#2ec4b6", "#20639b", "#0d1b2a"],
    ["#f72585", "#b5179e", "#4361ee", "#10002b"],
    ["#e9c46a", "#f4a261", "#2a9d8f", "#132a33"],
    ["#ffe5b4", "#ff8c61", "#985277", "#2b193d"],
    ["#90e0ef", "#00b4d8", "#0077b6", "#03045e"],
    ["#ffcad4", "#f4acb7", "#9d8189", "#2d2327"],
    ["#fde047", "#fb7185", "#a855f7", "#1e1b4b"],
    ["#d4f1be", "#7fb685", "#426a5a", "#14221c"],
];

const TRACK_WORDS = [
    "Afterglow", "Lanterns", "Soft Machines", "Cathedral Air", "Tidal", "Half Awake", "Velvet Hours",
    "Borrowed Sky", "Weightless", "Small Fires", "Neon Rain", "Long Way Home", "Signal Lost", "Paper Moon Hotel",
    "Satellite Heart", "Golden Static", "Undertow", "Night Bus", "Polaroid Summer", "Low Tide", "Glasshouse",
    "Hummingbird", "Slow Motion City", "Wildflower Radio", "Blue Hour", "Driftwood", "Ember", "Quiet Storm",
    "Echo Park Lights", "Mirrorball", "Static Bloom", "Northern Lines", "Coastline", "Moth to the Neon",
    "Overpass", "Lighthouse Keeper", "Second Sun", "Polar Night", "Sugarcane", "Ferris Wheel", "Heatwave",
    "Hollow Bones", "Sleepwalker", "Juniper", "Indigo", "Starlings", "Last Train", "Weather Vane",
];

function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
function hash(str) {
    let h = 2166136261;
    for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
}

const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const artists = [];
const albums = [];
const tracks = [];
let wordIdx = 0;
ARTISTS.forEach((a, ai) => {
    const artistId = "ar-" + slug(a.name);
    const artist = { id: artistId, name: a.name, genre: a.genre, coverArt: "artist-" + slug(a.name), albumIds: [], palette: PALETTES[(ai * 5 + 3) % PALETTES.length] };
    artists.push(artist);
    a.albums.forEach(([title, year, style], bi) => {
        const albumId = "al-" + slug(title);
        const r = rng(hash(title));
        const n = 8 + Math.floor(r() * 5);
        const albumTracks = [];
        for (let i = 0; i < n; i++) {
            const t = TRACK_WORDS[(wordIdx++ * 7 + ai) % TRACK_WORDS.length];
            const track = {
                id: `tr-${slug(title)}-${i + 1}`,
                title: i === 0 && bi === 0 && ai === 0 ? "Slow Light" : t,
                duration: 150 + Math.floor(r() * 170),
                trackNumber: i + 1,
                trackNo: i + 1,
                discNumber: 1,
                playCount: Math.floor(r() * 60),
                albumId,
                artistId,
            };
            albumTracks.push(track);
            tracks.push(track);
        }
        const album = {
            id: albumId,
            title,
            year,
            style,
            genre: a.genre,
            palette: PALETTES[(hash(title) % PALETTES.length)],
            coverArt: "cover-" + slug(title),
            artistId,
            trackIds: albumTracks.map((t) => t.id),
        };
        albums.push(album);
        artist.albumIds.push(albumId);
    });
});

const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
const artistById = byId(artists);
const albumById = byId(albums);
const trackById = byId(tracks);
const coverByKey = {};
for (const a of albums) coverByKey[a.coverArt] = { kind: "album", item: a };
for (const a of artists) coverByKey[a.coverArt] = { kind: "artist", item: a };

function apiArtistRef(artist) {
    return { id: artist.id, name: artist.name, mbid: null };
}
function apiTrack(t) {
    const album = albumById[t.albumId];
    const artist = artistById[t.artistId];
    return {
        id: t.id,
        title: t.title,
        duration: t.duration,
        trackNo: t.trackNo,
        trackNumber: t.trackNumber,
        discNumber: 1,
        playCount: t.playCount,
        isAvailable: true,
        filePath: `${artist.name}/${album.title}/${t.title}.flac`,
        artist: apiArtistRef(artist),
        album: { id: album.id, title: album.title, coverArt: album.coverArt, year: album.year, artist: apiArtistRef(artist) },
        audioFeatures: {
            bpm: 84 + (hash(t.id) % 60),
            energy: 0.35 + (hash(t.id + "e") % 50) / 100,
            valence: 0.3 + (hash(t.id + "v") % 60) / 100,
            danceability: 0.4 + (hash(t.id + "d") % 50) / 100,
            keyScale: ["C major", "A minor", "F major", "D minor", "G major", "E minor"][hash(t.id) % 6],
            analysisMode: "enhanced",
        },
    };
}
function apiAlbum(a, withTracks = false) {
    const artist = artistById[a.artistId];
    const ts = a.trackIds.map((id) => trackById[id]);
    const out = {
        id: a.id,
        title: a.title,
        year: a.year,
        genre: a.genre,
        genres: [a.genre],
        coverArt: a.coverArt,
        coverUrl: a.coverArt,
        owned: true,
        type: "Album",
        trackCount: ts.length,
        availableTrackCount: ts.length,
        duration: ts.reduce((s, t) => s + t.duration, 0),
        playCount: ts.reduce((s, t) => s + t.playCount, 0),
        artist: apiArtistRef(artist),
        artistId: artist.id,
    };
    if (withTracks) {
        out.tracks = ts.map(apiTrack);
        out.missingTracks = [];
        out.similarAlbums = albums.filter((x) => x.id !== a.id).slice(0, 6).map((x) => apiAlbum(x));
    }
    return out;
}
function apiArtist(a) {
    const ts = tracks.filter((t) => t.artistId === a.id);
    return {
        id: a.id,
        name: a.name,
        mbid: null,
        coverArt: a.coverArt,
        image: a.coverArt,
        albumCount: a.albumIds.length,
        trackCount: ts.length,
        genres: [a.genre],
    };
}

module.exports = { artists, albums, tracks, artistById, albumById, trackById, coverByKey, apiTrack, apiAlbum, apiArtist, hash, rng };
