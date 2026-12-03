"use client";

import { ExternalLink, Trash2, Plus, Play, Pause, RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { useLanguage } from "@/lib/i18n/language-context";

interface PodcastActionBarProps {
    isSubscribed: boolean;
    feedUrl?: string;
    isSubscribing: boolean;
    showDeleteConfirm: boolean;
    onSubscribe: () => void;
    onRemove: () => void;
    onShowDeleteConfirm: (show: boolean) => void;
    onPlayLatest?: () => void;
    isPlayingPodcast?: boolean;
    onPause?: () => void;
    onRefresh?: () => Promise<unknown>;
    isRefreshing?: boolean;
}

export function PodcastActionBar({
    isSubscribed,
    feedUrl,
    isSubscribing,
    showDeleteConfirm,
    onSubscribe,
    onRemove,
    onShowDeleteConfirm,
    onPlayLatest,
    isPlayingPodcast,
    onPause,
    onRefresh,
    isRefreshing,
}: PodcastActionBarProps) {
    const { t } = useLanguage();
    return (
        <div className="flex items-center gap-3">
            {isSubscribed && onPlayLatest && (
                <button
                    onClick={isPlayingPodcast ? onPause : onPlayLatest}
                    aria-label={t(isPlayingPodcast ? "Pause" : "Play the latest episode")}
                    className="h-12 w-12 rounded-pill bg-brand hover:bg-brand-hover text-brand-ink transition-all flex items-center justify-center hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                    {isPlayingPodcast ? (
                        <Pause className="w-5 h-5 fill-current" />
                    ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                </button>
            )}

            {isSubscribed && onRefresh && (
                <button
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-control text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-45"
                    title={t("Check for new episodes")}
                    aria-label={t("Check for new episodes")}
                >
                    <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin")} />
                </button>
            )}

            {!isSubscribed && (
                <Button
                    variant="primary"
                    onClick={onSubscribe}
                    isLoading={isSubscribing}
                >
                    {isSubscribing ? t("Subscribing") : (
                        <>
                            <Plus className="w-4 h-4" />
                            {t("Subscribe")}
                        </>
                    )}
                </Button>
            )}

            {feedUrl && (
                <a
                    href={feedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-control text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-45"
                    title={t("RSS feed")}
                    aria-label={t("Open the RSS feed")}
                >
                    <ExternalLink className="w-4 h-4" />
                </a>
            )}

            <div className="flex-1" />

            {isSubscribed && (
                <>
                    {!showDeleteConfirm ? (
                        <button
                            onClick={() => onShowDeleteConfirm(true)}
                            aria-label={t("Remove podcast")}
                            className="flex min-h-11 items-center gap-2 px-3 rounded-control text-danger-light/70 hover:text-danger-light hover:bg-danger/10 transition-colors text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden md:inline">{t("Remove")}</span>
                        </button>
                    ) : (
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-[var(--text-muted)] hidden md:inline">
                                {t("Remove podcast?")}
                            </span>
                            <button
                                onClick={onRemove}
                                aria-label={t("Confirm removing this podcast")}
                                className="min-h-11 px-3.5 rounded-control text-xs font-semibold bg-danger/20 text-danger-light hover:bg-danger/30 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            >
                                {t("Confirm")}
                            </button>
                            <button
                                onClick={() => onShowDeleteConfirm(false)}
                                className="min-h-11 px-3.5 rounded-control text-xs font-semibold border border-hairline bg-white/[0.05] text-[var(--text-primary)] hover:border-hairline-strong hover:bg-white/[0.09] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            >
                                {t("Cancel")}
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
