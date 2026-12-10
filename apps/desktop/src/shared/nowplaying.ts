/**
 * What the mini player shows. The shell reads it from the page's own Media Session (the title,
 * artist and cover the page gives to the system's media overlay): it asks the page, the page never
 * calls the shell. What comes back is still a page's word, so it is cut to size and checked here.
 */
import { judgeNavigation } from "./navigation";

export interface NowPlaying {
    title: string;
    artist: string;
    playing: boolean;
    /** Where the cover is, when it is on the chosen server. The shell fetches it; the mini player never does. */
    artwork: string | null;
}

const MOST_TEXT = 200;
const MOST_ADDRESS = 4096;

const line = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MOST_TEXT) : "");

/** Null when nothing is loaded in the player. */
export function readNowPlaying(raw: unknown, server: string): NowPlaying | null {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const fields = raw as Record<string, unknown>;
    const title = line(fields.title);
    const artist = line(fields.artist);
    if (!title && !artist) return null;
    const artwork = typeof fields.artwork === "string" && fields.artwork.length <= MOST_ADDRESS && judgeNavigation(fields.artwork, server) === "load" ? fields.artwork : null;
    return { title, artist, playing: fields.state === "playing", artwork };
}

/** The picture formats a cover comes in. No SVG: that is a document, not a picture. */
const PICTURES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
export const MOST_COVER_BYTES = 4 * 1024 * 1024;

/** The cover as the mini player receives it: the bytes themselves, so its window loads nothing from anywhere. */
export function coverData(contentType: string | null, bytes: Uint8Array): string | null {
    const type = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
    if (!PICTURES.has(type) || bytes.byteLength === 0 || bytes.byteLength > MOST_COVER_BYTES) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}
