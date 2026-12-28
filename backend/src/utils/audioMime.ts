import * as path from "path";

// File extension -> Content-Type for served audio. The stream endpoints send
// this header, so the Subsonic song metadata must advertise the same type.
const AUDIO_MIME_BY_EXT: Record<string, string> = {
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".wav": "audio/wav",
    ".wma": "audio/x-ms-wma",
    ".ape": "audio/x-ape",
    ".wv": "audio/x-wavpack",
};

/** Content-Type for a known audio extension, or null when unknown. */
export function knownAudioMimeForPath(filePath: string): string | null {
    return AUDIO_MIME_BY_EXT[path.extname(filePath).toLowerCase()] ?? null;
}

/** Content-Type for an audio file, defaulting to audio/mpeg. */
export function audioMimeForPath(filePath: string): string {
    return knownAudioMimeForPath(filePath) ?? "audio/mpeg";
}

/**
 * A Content-Type that came from outside (a podcast feed), made safe to send from this server's own
 * origin. Only a plain `audio/…` or `video/…` type is kept, without parameters; anything else becomes
 * the fallback. A feed that named its enclosure `text/html; x=mpeg` was once served as a web page here.
 */
export function safeMediaMime(value: unknown, fallback = "audio/mpeg"): string {
    if (typeof value !== "string") return fallback;
    const type = value.split(";")[0].trim().toLowerCase();
    return /^(audio|video)\/[a-z0-9][a-z0-9.+-]{0,63}$/.test(type) ? type : fallback;
}

/** Whether an address taken from a feed is a plain web address, safe to redirect a client to. */
export function isHttpUrl(value: unknown): value is string {
    if (typeof value !== "string") return false;
    try {
        const { protocol } = new URL(value);
        return protocol === "http:" || protocol === "https:";
    } catch {
        return false;
    }
}
