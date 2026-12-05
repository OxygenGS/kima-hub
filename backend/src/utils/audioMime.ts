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
