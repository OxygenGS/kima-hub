"use client";

import { memo, useState, useEffect, useRef } from "react";
import { Album, ArtistSource } from "../types";
import { MediaCard } from "@/components/cards/MediaCard";
import { Disc3, Download } from "lucide-react";
import { api } from "@/lib/api";
import { isMbid } from "@/lib/mbid";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useMusicPermissions } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";

interface AvailableAlbumsProps {
    albums: Album[];
    source: ArtistSource | null;
    onDownloadAlbum: (album: Album) => void;
    isPendingDownload: (mbid: string) => boolean;
}

/**
 * Only resolve uncached covers near the viewport. The backend may have to
 * consult external artwork services, so eager requests for every discography
 * card add unnecessary work to the slowest artist pages.
 * Browsers without IntersectionObserver retain the previous eager behavior.
 */
function useNearViewport(enabled: boolean) {
    const targetRef = useRef<HTMLDivElement>(null);
    const [nearViewport, setNearViewport] = useState(false);

    useEffect(() => {
        if (!enabled || nearViewport) return;
        const target = targetRef.current;
        if (!target || typeof IntersectionObserver === "undefined") {
            setNearViewport(true);
            return;
        }

        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setNearViewport(true);
                observer.disconnect();
            }
        }, { rootMargin: "300px 0px" });
        observer.observe(target);
        return () => observer.disconnect();
    }, [enabled, nearViewport]);

    return { targetRef, nearViewport };
}

// Component to handle lazy-loading cover art for albums without cached covers
function LazyAlbumCard({
    album,
    source,
    onDownloadAlbum,
    isPendingDownload,
    index,
}: {
    album: Album;
    source: ArtistSource | null;
    onDownloadAlbum: (album: Album) => void;
    isPendingDownload: (mbid: string) => boolean;
    index: number;
}) {
    const { canRequestAlbums } = useMusicPermissions();
    const { t } = useLanguage();
    // The overview and complete artist response arrive at different times.
    // Treat the current album props as authoritative so a new/edited cover
    // replaces the earlier missing or auto-fetched image without remounting.
    const knownCover = (source === "library" && album.coverArt)
        || album.coverUrl
        || null;
    const propCoverArt = knownCover ? api.getCoverArtUrl(knownCover, 300) : null;
    const [fetchedCoverArt, setFetchedCoverArt] = useState<string | null>(null);
    const coverArt = propCoverArt || fetchedCoverArt;
    const [fetchAttempted, setFetchAttempted] = useState(false);
    const mbid = [album.rgMbid, album.mbid].find(isMbid);
    const { targetRef, nearViewport } = useNearViewport(!coverArt && !fetchAttempted && !!mbid);

    useEffect(() => {
        if (coverArt || fetchAttempted || !mbid || !nearViewport) return;

        let cancelled = false;
        // Fetch cover art from our backend (which caches it). If enrichment
        // updates the album while this request is in flight, ignore its stale
        // result instead of overriding the newer supplied cover.
        const fetchCover = async () => {
            try {
                const response = await api.request<{ coverUrl: string }>(
                    `/library/album-cover/${mbid}`
                );
                if (!cancelled && response.coverUrl) {
                    setFetchedCoverArt(api.getCoverArtUrl(response.coverUrl, 300));
                }
            } catch {
                // Cover not found, leave as null
            } finally {
                if (!cancelled) setFetchAttempted(true);
            }
        };

        // Only nearby covers request artwork. Cap staggering so album #200
        // is not delayed by 20 seconds when a user scrolls straight there.
        const timeoutId = setTimeout(fetchCover, (index % 6) * 100);
        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [mbid, coverArt, fetchAttempted, nearViewport, index]);

    const albumMbid = album.rgMbid || album.mbid || "";

    const subtitleParts: string[] = [];
    if (album.year) subtitleParts.push(String(album.year));
    if (album.type) subtitleParts.push(album.type);
    const subtitle = subtitleParts.join(" • ");

    return (
        <div ref={targetRef} className="min-w-0">
        <MediaCard
            href={`/album/${album.id}`}
            imageUrl={coverArt}
            title={album.title}
            subtitle={subtitle}
            fallbackIcon={Disc3}
            type="album"
            index={index}
            action={canRequestAlbums ? {
                icon: Download,
                label: t("Request album"),
                onClick: () => onDownloadAlbum(album),
                busy: isPendingDownload(albumMbid),
            } : undefined}
        />
        </div>
    );
}

function AlbumGrid({
    albums,
    source,
    onDownloadAlbum,
    isPendingDownload,
}: Omit<AvailableAlbumsProps, "artistName">) {
    return (
        <div className="grid-media">
            {albums.map((album, index) => (
                <LazyAlbumCard
                    key={album.id}
                    album={album}
                    source={source}
                    onDownloadAlbum={onDownloadAlbum}
                    isPendingDownload={isPendingDownload}
                    index={index}
                />
            ))}
        </div>
    );
}

function AvailableAlbumsView({
    albums,
    source,
    onDownloadAlbum,
    isPendingDownload,
}: AvailableAlbumsProps) {
    const { t } = useLanguage();
    if (!albums || albums.length === 0) {
        return null;
    }

    const studioAlbums = albums.filter(
        (album) => album.type?.toLowerCase() === "album"
    );
    const epsAndSingles = albums.filter(
        (album) => album.type?.toLowerCase() !== "album"
    );

    return (
        <>
            {studioAlbums.length > 0 && (
                <section id="artist-available" className="scroll-mt-28">
                    <SectionHeader type="album" title={t("Albums Available")} />
                    <div data-tv-section="available-albums">
                        <AlbumGrid
                            albums={studioAlbums}
                            source={source}
                                    onDownloadAlbum={onDownloadAlbum}
                            isPendingDownload={isPendingDownload}
                        />
                    </div>
                </section>
            )}

            {epsAndSingles.length > 0 && (
                <section id={studioAlbums.length === 0 ? "artist-available" : undefined} className="scroll-mt-28">
                    <SectionHeader type="album" title={t("Singles and EPs")} />
                    <div data-tv-section="available-eps-singles">
                        <AlbumGrid
                            albums={epsAndSingles}
                            source={source}
                                    onDownloadAlbum={onDownloadAlbum}
                            isPendingDownload={isPendingDownload}
                        />
                    </div>
                </section>
            )}
        </>
    );
}

/** Memoized: the artist page re-renders on playback changes that do not affect these albums. */
export const AvailableAlbums = memo(AvailableAlbumsView);
