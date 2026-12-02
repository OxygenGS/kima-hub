import { api } from "@/lib/api";
import type { MusicEntityType, RecentTrack } from "@/lib/command-palette";
import type { LibraryTrack, SearchResult } from "@/features/search/types";

/** One library hit in the palette's Music group. */
export interface PaletteMusicItem {
    type: MusicEntityType;
    id: string;
    title: string;
    /** Artist / owner line, without the type label (the row adds that). */
    detail: string;
    href: string;
    image?: string;
    track?: RecentTrack;
}

export const MUSIC_RESULT_LIMIT = 8;
const PER_TYPE_FETCH = 4;

interface StudioPlaylist {
    id: string;
    name: string;
    trackCount: number;
    user?: { username: string };
    items?: Array<{ track?: { album?: { coverUrl?: string | null } } }>;
}

function cover(id: string | null | undefined): string | undefined {
    return id ? api.getCoverArtUrl(id, 96) : undefined;
}

function trackItem(track: LibraryTrack): PaletteMusicItem {
    const title = track.displayTitle || track.title;
    return {
        type: "track",
        id: track.id,
        title,
        detail: track.album?.artist?.name ?? "",
        href: track.album?.id ? `/album/${track.album.id}` : "/search?q=" + encodeURIComponent(title),
        image: cover(track.album?.coverUrl),
        track: {
            id: track.id,
            title,
            duration: track.duration,
            artist: { id: track.album?.artist?.id, name: track.album?.artist?.name ?? "" },
            album: { id: track.album?.id, title: track.album?.title ?? "", coverArt: track.album?.coverUrl ?? undefined },
        },
    };
}

/**
 * Round-robin across types so each kind of hit gets a place, then keep the
 * groups in a stable order (artists, albums, tracks, playlists).
 */
export function pickMusicResults(groups: PaletteMusicItem[][], limit = MUSIC_RESULT_LIMIT): PaletteMusicItem[] {
    const taken = groups.map(() => 0);
    let total = 0;
    let progressed = true;
    while (total < limit && progressed) {
        progressed = false;
        for (let g = 0; g < groups.length && total < limit; g++) {
            if (taken[g] < groups[g].length) {
                taken[g]++;
                total++;
                progressed = true;
            }
        }
    }
    return groups.flatMap((group, g) => group.slice(0, taken[g]));
}

/** Library search for the palette: artists, albums and tracks plus visible playlists. */
export async function searchPaletteMusic(query: string, signal?: AbortSignal): Promise<PaletteMusicItem[]> {
    const [library, playlists] = await Promise.all([
        api.search(query, "all", PER_TYPE_FETCH, signal) as Promise<SearchResult>,
        api.getPlaylistStudio({ q: query, scope: "visible", owner: "all", sort: "recent", page: 1, limit: 3 }, signal)
            .then((result) => result.items as StudioPlaylist[])
            // Playlists are a bonus; library hits still show if this fails.
            .catch((error: unknown) => {
                if (signal?.aborted) throw error;
                return [] as StudioPlaylist[];
            }),
    ]);

    const artists: PaletteMusicItem[] = (library?.artists ?? []).slice(0, PER_TYPE_FETCH).map((artist) => ({
        type: "artist",
        id: artist.id,
        title: artist.name,
        detail: "",
        href: `/artist/${artist.id}`,
        image: cover(artist.heroUrl ?? artist.image),
    }));
    const albums: PaletteMusicItem[] = (library?.albums ?? []).slice(0, PER_TYPE_FETCH).map((album) => ({
        type: "album",
        id: album.id,
        title: album.title,
        detail: album.artist?.name ?? "",
        href: `/album/${album.id}`,
        image: cover(album.coverUrl || album.albumId),
    }));
    const tracks = (library?.tracks ?? []).slice(0, PER_TYPE_FETCH).map(trackItem);
    const lists: PaletteMusicItem[] = playlists.map((playlist) => ({
        type: "playlist",
        id: playlist.id,
        title: playlist.name,
        detail: playlist.user?.username ?? "",
        href: `/playlist/${playlist.id}`,
        image: cover(playlist.items?.find((item) => item.track?.album?.coverUrl)?.track?.album?.coverUrl),
    }));

    return pickMusicResults([artists, albums, tracks, lists]);
}
