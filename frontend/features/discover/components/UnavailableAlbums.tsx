"use client";

import { useState } from "react";
import { Play, Pause, Music, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { Surface } from "@/components/ui/Surface";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { UnavailableAlbum } from "../types";
import { tierColors, tierLabels } from "../constants";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";

interface UnavailableAlbumsProps {
    unavailable: UnavailableAlbum[];
    currentPreview: string | null;
    onTogglePreview: (albumId: string, artistName: string, trackTitle: string) => void;
    onRetryAll?: () => void;
    isRetrying?: boolean;
}

export function UnavailableAlbums({
    unavailable,
    currentPreview,
    onTogglePreview,
    onRetryAll,
    isRetrying,
}: UnavailableAlbumsProps) {
    const { t, locale } = useLanguage();
    const [isExpanded, setIsExpanded] = useState(false);

    if (!unavailable || unavailable.length === 0) {
        return null;
    }

    return (
        <Surface padding="none" className="overflow-hidden">
            <div className="p-4 flex items-center justify-between">
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    aria-expanded={isExpanded}
                    aria-controls="discover-unavailable-list"
                    className="flex min-h-11 items-center gap-2 px-2 -mx-2 hover:bg-white/[0.04] transition-colors rounded-control flex-1 focus-visible:outline-2 focus-visible:outline-brand"
                >
                    <Music className="w-5 h-5 text-warning" />
                    <span className="text-sm font-medium text-[var(--text-secondary)]">
                        {unavailable.length.toLocaleString(locale)} {t(unavailable.length === 1 ? "album" : "albums")} {t("unavailable")}
                    </span>
                    {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                    ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                    )}
                </button>
                {onRetryAll && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); onRetryAll(); }}
                        disabled={isRetrying}
                        className="text-warning hover:text-warning hover:bg-warning/10"
                    >
                        <RefreshCw className={cn("w-3 h-3", isRetrying && "animate-spin")} />
                        {t("Retry All")}
                    </Button>
                )}
            </div>
            {isExpanded && (
                <>
                    <div className="px-6 pb-4">
                        <p className="text-sm text-[var(--text-secondary)]">
                            {t("These albums were recommended but couldn't be found by your indexers.")}{" "}
                            {t("Listen to 30-second previews below!")}
                        </p>
                    </div>
                    <div id="discover-unavailable-list" className="divide-y divide-[var(--border-subtle)] border-t border-hairline">
                {unavailable.map((album) => {
                    const isPreviewPlaying = currentPreview === album.id;
                    const attemptLabel =
                        album.attemptNumber === 0
                            ? t("Original Recommendation")
                            : `${t("Replacement #")}${album.attemptNumber}`;

                    return (
                        <div
                            key={album.id}
                            className={cn(
                                "flex items-center gap-4 px-4 py-3 hover:bg-white/[0.04] transition-colors group",
                                (album.attemptNumber ?? 0) > 0 &&
                                    "pl-12 bg-white/[0.02]"
                            )}
                        >
                            <div className="w-8 flex items-center justify-center">
                                {album.previewUrl ? (
                                    <button
                                        onClick={() =>
                                            onTogglePreview(
                                                album.id,
                                                album.artist,
                                                album.title
                                            )
                                        }
                                        aria-label={`${t(isPreviewPlaying ? "Pause preview" : "Play preview")}: ${album.album}`}
                                        className="w-8 h-8 flex items-center justify-center rounded-pill hover:bg-white/[0.07] focus-visible:outline-2 focus-visible:outline-brand"
                                    >
                                        {isPreviewPlaying ? (
                                            <Pause className="w-4 h-4 text-warning fill-current" />
                                        ) : (
                                            <Play className="w-4 h-4 text-warning fill-current ml-0.5" />
                                        )}
                                    </button>
                                ) : (
                                    <Music className="w-4 h-4 text-[var(--text-muted)]" />
                                )}
                            </div>

                            <div className="w-12 h-12 bg-surface-2 rounded-control border border-hairline flex items-center justify-center shrink-0">
                                <Music className="w-6 h-6 text-[var(--text-muted)]" />
                            </div>

                            <div className="flex-1 min-w-0">
                                <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">
                                    {album.album}
                                </h3>
                                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] truncate">
                                    <span>{album.artist}</span>
                                    {album.previewUrl && (
                                        <>
                                            <span>•</span>
                                            <span className="text-warning">
                                                {t("30s Preview")}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>

                            <div className="hidden md:flex items-center gap-2">
                                <span
                                    className={cn(
                                        "px-2.5 py-1 rounded-pill text-xs font-medium bg-white/[0.06]",
                                        tierColors[album.tier]
                                    )}
                                >
                                    {translate(locale, tierLabels[album.tier])}
                                </span>
                            </div>

                            <div className="flex items-center gap-2">
                                <span
                                    className={cn(
                                        "px-2.5 py-1 rounded-pill text-xs font-medium whitespace-nowrap",
                                        album.attemptNumber === 0
                                            ? "bg-warning/20 border border-warning/30 text-warning"
                                            : "bg-white/[0.06] border border-hairline text-[var(--text-secondary)]"
                                    )}
                                >
                                    {attemptLabel}
                                </span>
                            </div>
                        </div>
                    );
                })}
                    </div>
                </>
            )}
        </Surface>
    );
}
