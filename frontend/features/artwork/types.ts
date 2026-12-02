export type ArtworkKind = "album" | "artist";

export type ArtworkSource =
    | "current"
    | "embedded"
    | "folder"
    | "coverartarchive"
    | "fanart"
    | "deezer"
    | "wikidata";

export interface ArtworkCandidate {
    /** Opaque, server-side; expires after ten minutes. */
    candidateId: string;
    source: ArtworkSource;
    label: string;
    width?: number;
    height?: number;
    /** Backend path of a ≤600 px JPEG preview. */
    previewUrl: string;
}

export interface ArtworkCrop {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ArtworkSaved {
    effectiveUrl: string;
    updatedAt: string;
}
