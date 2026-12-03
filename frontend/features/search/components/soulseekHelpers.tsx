import type { SoulseekResult } from "../types";

export const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const getQualityBadge = (result: SoulseekResult) => {
    if (result.format === "flac") {
        return (
            <span className="px-2.5 py-1 text-xs font-semibold bg-brand-tint text-brand-fg rounded-pill">
                FLAC
            </span>
        );
    }
    if (result.bitrate >= 320) {
        return (
            <span className="px-2.5 py-1 text-xs font-semibold bg-success/15 text-success rounded-pill">
                320 kbps
            </span>
        );
    }
    if (result.bitrate >= 256) {
        return (
            <span className="px-2.5 py-1 text-xs font-semibold bg-white/[0.08] text-[var(--text-primary)] rounded-pill">
                256 kbps
            </span>
        );
    }
    return (
        <span className="px-2.5 py-1 text-xs font-semibold bg-white/[0.05] text-[var(--text-secondary)] rounded-pill">
            {result.bitrate} kbps
        </span>
    );
};

export const parseFilename = (
    filename: string,
): { artist: string; title: string } => {
    const match = filename.match(/([^/\\]+)\.(?:mp3|flac|m4a|wav)$/i);
    if (match) {
        const nameWithoutExt = match[1];
        const parts = nameWithoutExt.split(" - ");
        if (parts.length >= 2) {
            return {
                artist: parts[0].trim(),
                title: parts.slice(1).join(" - ").trim(),
            };
        }
        return { artist: "Unknown", title: nameWithoutExt };
    }
    return { artist: "Unknown", title: filename };
};
