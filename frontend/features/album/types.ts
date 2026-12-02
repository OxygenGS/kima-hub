export type AlbumSource = "library" | "discovery";

export interface Album {
    id: string;
    title: string;
    artist?: {
        id: string;
        mbid?: string;
        name: string;
    };
    year?: number;
    genre?: string;
    /** Enriched genres; `userGenres` (when non-empty) replaces them. */
    genres?: string[];
    // User overrides (non-destructive edits)
    displayTitle?: string | null;
    displayYear?: number | null;
    userGenres?: string[] | null;
    hasUserOverrides?: boolean;
    coverArt?: string;
    coverUrl?: string;
    /** An admin's chosen cover (Artwork Studio or metadata editor); wins over coverUrl. */
    userCoverUrl?: string | null;
    duration?: number;
    trackCount?: number;
    playCount?: number;
    type?: string;
    mbid?: string;
    rgMbid?: string;
    owned?: boolean;
    tracks?: Track[];
    availableTrackCount?: number;
    missingTracks?: MissingTrack[];
    similarAlbums?: SimilarAlbum[];
}

export interface MissingTrack {
    title: string;
    trackNumber: number | null;
    previewUrl: string | null;
}

export interface Track {
    id: string;
    title: string;
    duration: number;
    trackNo?: number;
    trackNumber?: number;
    discNumber?: number | null;
    discSubtitle?: string | null;
    isMissing?: boolean;
    /** A real indexed, streamable file, even if the album itself is unowned. */
    isAvailable?: boolean;
    previewUrl?: string | null;
    playCount?: number;
    artist?: {
        id?: string;
        name?: string;
    };
    album?: {
        id?: string;
        title?: string;
        coverArt?: string;
    };
    // Metadata override fields
    displayTitle?: string | null;
    displayTrackNo?: number | null;
    hasUserOverrides?: boolean;
}

export interface SimilarAlbum {
    id: string;
    title: string;
    artist?: {
        id: string;
        name: string;
    };
    coverArt?: string;
    coverUrl?: string;
    year?: number;
    owned?: boolean;
    mbid?: string;
}
