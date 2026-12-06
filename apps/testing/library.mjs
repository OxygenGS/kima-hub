// A small music library made of generated tones: no real music, nothing copyrighted, the same on
// every machine. Enough variety to exercise an app: two artists, three albums, FLAC and MP3, a
// two-disc album, a name outside ASCII, and tracks long enough for a play to count.
//
//   node apps/testing/library.mjs <directory>
//
// Needs ffmpeg on the PATH.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LIBRARY = [
    {
        artist: "Aurora Fields",
        albums: [
            {
                title: "First Light",
                year: 2019,
                genre: "Ambient",
                format: "flac",
                cover: "0x1d3557",
                tracks: [
                    { disc: 1, number: 1, title: "Daybreak", seconds: 40, hertz: 220 },
                    { disc: 1, number: 2, title: "Fields", seconds: 35, hertz: 247 },
                    { disc: 2, number: 1, title: "Afterglow (Live)", seconds: 45, hertz: 262 },
                ],
            },
            {
                title: "Low Tide",
                year: 2021,
                genre: "Ambient",
                format: "mp3",
                cover: "0x2a9d8f",
                tracks: [
                    { disc: 1, number: 1, title: "Low Tide", seconds: 30, hertz: 294 },
                    { disc: 1, number: 2, title: "Undertow", seconds: 32, hertz: 330 },
                ],
            },
        ],
    },
    {
        artist: "Émile & the Quiet",
        albums: [
            {
                title: "Stille Nacht",
                year: 2024,
                genre: "Folk",
                format: "mp3",
                cover: "0xe76f51",
                tracks: [
                    { disc: 1, number: 1, title: "Stille Nacht", seconds: 36, hertz: 349 },
                    { disc: 1, number: 2, title: "Où est la lune ?", seconds: 31, hertz: 392 },
                    { disc: 1, number: 3, title: "Zo. Dan nu!", seconds: 5, hertz: 440 },
                ],
            },
        ],
    },
];

export const trackCount = () => LIBRARY.flatMap((artist) => artist.albums).flatMap((album) => album.tracks).length;
export const albumCount = () => LIBRARY.flatMap((artist) => artist.albums).length;

/** A name as a folder or file name on any system. */
export const fileName = (name) => name.replace(/[<>:"/\\|?*]/g, "").replace(/\s+/g, " ").trim().replace(/\.+$/, "");

const ffmpeg = (args) =>
    execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args], {
        stdio: ["ignore", "inherit", "inherit"],
    });

export function writeLibrary(directory) {
    const written = [];
    for (const { artist, albums } of LIBRARY) {
        for (const album of albums) {
            const folder = path.join(directory, fileName(artist), fileName(album.title));
            fs.mkdirSync(folder, { recursive: true });
            ffmpeg(["-f", "lavfi", "-i", `color=c=${album.cover}:s=600x600`, "-frames:v", "1", path.join(folder, "cover.jpg")]);
            const discs = new Set(album.tracks.map((track) => track.disc)).size;
            for (const track of album.tracks) {
                const number = String(track.number).padStart(2, "0");
                const prefix = discs > 1 ? `${track.disc}-${number}` : number;
                const file = path.join(folder, `${prefix} - ${fileName(track.title)}.${album.format}`);
                ffmpeg([
                    "-f", "lavfi", "-i", `sine=frequency=${track.hertz}:sample_rate=44100:duration=${track.seconds}`,
                    "-af", "volume=0.05", "-ac", "2",
                    ...(album.format === "mp3" ? ["-c:a", "libmp3lame", "-b:a", "128k", "-id3v2_version", "3"] : ["-c:a", "flac"]),
                    "-metadata", `artist=${artist}`,
                    "-metadata", `album_artist=${artist}`,
                    "-metadata", `album=${album.title}`,
                    "-metadata", `title=${track.title}`,
                    "-metadata", `track=${track.number}`,
                    "-metadata", `disc=${track.disc}`,
                    "-metadata", `date=${album.year}`,
                    "-metadata", `genre=${album.genre}`,
                    file,
                ]);
                written.push(file);
            }
        }
    }
    return written;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const directory = process.argv[2];
    if (!directory) {
        console.error("Usage: node apps/testing/library.mjs <directory>");
        process.exit(2);
    }
    const written = writeLibrary(path.resolve(directory));
    console.log(`Wrote ${written.length} generated tracks to ${path.resolve(directory)}`);
}
