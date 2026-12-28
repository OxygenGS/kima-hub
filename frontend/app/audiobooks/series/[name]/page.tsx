"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useAuth } from "@/lib/auth-context";
import { useAudioState, useAudioPlayback, useAudioControls } from "@/lib/audio-context";
import { notify } from "@/lib/notify";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { SpokenHero } from "@/features/spoken/SpokenHero";
import {
    Book,
    Play,
    Pause,
    CheckCircle,
} from "lucide-react";
import { CachedImage } from "@/components/ui/CachedImage";
import type { Audiobook } from "@/features/audiobook/types";
import { coverArtUrl } from "@/lib/cover-art";
import { subscribeQueryEvent } from "@/lib/query-events";

export default function SeriesDetailPage() {
    const { t } = useLanguage();
    const params = useParams();
    const { isAuthenticated } = useAuth();
    const { currentAudiobook, playbackType } = useAudioState();
    const { isPlaying } = useAudioPlayback();
    const { playAudiobook, pause, resumeWithGesture } = useAudioControls();

    const seriesName = decodeURIComponent(params.name as string);
    const [books, setBooks] = useState<Audiobook[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (!isAuthenticated) return;

        let cancelled = false;

        const loadSeries = async () => {
            setIsLoading(true);
            try {
                const data = await api.getAudiobookSeries(seriesName);
                if (!cancelled) setBooks(Array.isArray(data) ? data : []);
            } catch (error: unknown) {
                if (!cancelled) {
                    console.error("Failed to load series:", error);
                    notify.error(t("Failed to load series"));
                }
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        };

        loadSeries();
        return () => { cancelled = true; };
    }, [seriesName, isAuthenticated, t]);

    // A saved position moves this series' bars while listening: read the books again in place,
    // without the loading screen, and keep what is shown when the read fails.
    useEffect(() => {
        if (!isAuthenticated) return;
        let cancelled = false;
        const unsubscribe = subscribeQueryEvent("audiobook-progress-updated", () => {
            api.getAudiobookSeries(seriesName)
                .then((data) => {
                    if (!cancelled && Array.isArray(data)) setBooks(data);
                })
                .catch(() => {});
        });
        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [seriesName, isAuthenticated]);

    if (isLoading) {
        return <LoadingScreen />;
    }

    if (books.length === 0) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-surface-0">
                <p className="text-xs text-[var(--text-muted)]">
                    {t("No books found in this series")}
                </p>
            </div>
        );
    }

    const firstBook = books[0];
    const author = firstBook.author;
    const genres = firstBook.genres || [];
    const totalDuration = books.reduce((sum, book) => sum + book.duration, 0);
    const heroImage = coverArtUrl(firstBook.coverUrl, 500);

    return (
        <div className="min-h-screen bg-surface-0 section-stack">
            <SpokenHero
                kind="series"
                title={seriesName}
                author={author}
                details={[
                    { text: `${books.length} ${books.length === 1 ? t("book") : t("books")}` },
                    { text: formatDuration(totalDuration) },
                ]}
                tags={genres.slice(0, 5).map((label) => ({ label }))}
                heroImage={heroImage}
                colors={null}
            />

            <div className="relative page-shell pb-24 animate-rise">
                <div>
                    <div>
                        <SectionHeader variant="plain" title={t("Books in Series")} count={books.length} />

                        <div className="space-y-0.5">
                            {books.map((book, index) => {
                                const isCurrentBook =
                                    currentAudiobook?.id === book.id &&
                                    playbackType === "audiobook";
                                const isBookPlaying = isCurrentBook && isPlaying;
                                const bookCover = coverArtUrl(book.coverUrl, 100);

                                return (
                                    <div
                                        key={book.id}
                                        className={`group relative overflow-hidden rounded-control transition-colors ${
                                            isCurrentBook
                                                ? "bg-brand-tint"
                                                : "hover:bg-white/[0.04]"
                                        }`}
                                    >
                                        {book.progress && book.progress.progress > 0 && !book.progress.isFinished && (
                                            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/[0.06] rounded-pill overflow-hidden">
                                                <div
                                                    className="h-full bg-brand transition-all"
                                                    style={{ width: `${book.progress.progress}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="flex items-center gap-4 px-3 py-3">
                                            <div className="w-8 flex items-center justify-center shrink-0">
                                                {book.progress?.isFinished ? (
                                                    <CheckCircle className="w-4 h-4 text-success" aria-label={t("Finished")} />
                                                ) : (
                                                    <button
                                                        type="button"
                                                        aria-label={isBookPlaying ? `${t("Pause")} ${book.title}` : `${t("Play")} ${book.title}`}
                                                        onClick={() => {
                                                            if (isBookPlaying) pause();
                                                            else if (isCurrentBook) resumeWithGesture();
                                                            else playAudiobook(book);
                                                        }}
                                                        className="group/play w-8 h-8 flex items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-brand"
                                                    >
                                                        {isBookPlaying ? (
                                                            <Pause className="w-4 h-4 text-brand-fg" />
                                                        ) : (
                                                            <>
                                                                {/* The number until the row is hovered or the button focused; on touch screens, the play icon. */}
                                                                <span className={`text-xs tabular-nums ${
                                                                    isCurrentBook ? "hidden" : "text-[var(--text-muted)] group-hover:hidden group-focus-visible/play:hidden [@media(hover:none)]:hidden"
                                                                }`}>
                                                                    {book.series?.sequence || index + 1}
                                                                </span>
                                                                <Play className={`w-4 h-4 ${
                                                                    isCurrentBook
                                                                        ? "text-brand-fg"
                                                                        : "text-[var(--text-primary)] hidden group-hover:block group-focus-visible/play:block [@media(hover:none)]:block"
                                                                }`} />
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                            </div>

                                            <Link href={`/audiobooks/${book.id}`}>
                                                <div className="relative w-10 h-10 rounded-control overflow-hidden bg-surface-2 border border-hairline shrink-0 cursor-pointer">
                                                    {bookCover ? (
                                                        <CachedImage
                                                            src={bookCover}
                                                            alt={book.title}
                                                            fill
                                                            sizes="40px"
                                                            className="object-cover"
                                                        />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center">
                                                            <Book className="w-4 h-4 text-[var(--text-muted)]" />
                                                        </div>
                                                    )}
                                                </div>
                                            </Link>

                                            <Link
                                                href={`/audiobooks/${book.id}`}
                                                className="flex-1 min-w-0"
                                            >
                                                <h3 className={`font-semibold truncate text-sm tracking-tight ${
                                                    isCurrentBook ? "text-brand-fg" : "text-[var(--text-primary)]"
                                                }`}>
                                                    {book.title}
                                                </h3>
                                                <p className="text-xs tabular-nums text-[var(--text-muted)] truncate mt-0.5">
                                                    {book.narrator || book.author}
                                                </p>
                                            </Link>

                                            {book.progress?.isFinished ? (
                                                <span className="text-xs text-success shrink-0">
                                                    {t("Finished")}
                                                </span>
                                            ) : book.progress && book.progress.progress > 0 ? (
                                                <span className="text-xs tabular-nums text-brand-fg shrink-0">
                                                    {Math.round(book.progress.progress)}%
                                                </span>
                                            ) : null}

                                            <span className="text-xs tabular-nums text-[var(--text-muted)] shrink-0">
                                                {formatDuration(book.duration)}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
