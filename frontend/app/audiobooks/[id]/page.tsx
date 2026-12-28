"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { sanitizeRichText } from "@/lib/sanitize-html";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { useImageColor } from "@/hooks/useImageColor";
import { formatTime } from "@/lib/format";

import { useAudiobookData } from "@/features/audiobook/hooks/useAudiobookData";
import { useAudiobookActions } from "@/features/audiobook/hooks/useAudiobookActions";

import { AudiobookHero } from "@/features/audiobook/components/AudiobookHero";
import { ColorWash } from "@/features/spoken/ColorWash";
import { AudiobookActionBar } from "@/features/audiobook/components/AudiobookActionBar";
import { SectionList } from "@/features/audiobook/components/SectionList";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { PageMessage } from "@/components/ui/PageMessage";

export default function AudiobookDetailPage() {
    const { t } = useLanguage();
    const { audiobookId, audiobook, isLoading, refetch, heroImage, colorExtractionImage } =
        useAudiobookData();

    const { colors } = useImageColor(colorExtractionImage);

    const {
        isThisBookPlaying,
        isPlaying,
        currentTime,
        handlePlayPause,
        handleMarkAsCompleted,
        handleResetProgress,
        seekToSection,
    } = useAudiobookActions(audiobookId, audiobook, refetch);

    if (isLoading) {
        return <LoadingScreen />;
    }

    if (!audiobook) {
        return (
            <PageMessage
                title={t("Audiobook not found")}
                description={t("It may have been removed from Audiobookshelf.")}
                action={{ label: t("Audiobooks"), href: "/audiobooks" }}
            />
        );
    }

    const showDescription =
        audiobook.description &&
        !audiobook.description.match(/^(Read by|Narrated by):/i) &&
        audiobook.description.replace(/<[^>]*>/g, "").trim().length > 20;

    return (
        <div className="min-h-screen flex flex-col bg-surface-0">
            <AudiobookHero
                audiobook={audiobook}
                heroImage={heroImage}
                colors={colors}
                formatTime={formatTime}
            >
                <AudiobookActionBar
                    audiobook={audiobook}
                    isThisBookPlaying={isThisBookPlaying}
                    isPlaying={isPlaying}
                    currentTime={currentTime}
                    onPlayPause={handlePlayPause}
                    onResetProgress={handleResetProgress}
                    onMarkAsCompleted={handleMarkAsCompleted}
                    formatTime={formatTime}
                />
            </AudiobookHero>

            <div className="relative flex-1">
                <ColorWash colors={colors} />

                <div className="relative page-shell py-8 section-stack">
                    {audiobook.sections && audiobook.sections.length > 0 && (
                        <div>
                            <SectionList
                                sections={audiobook.sections}
                                onSeekToSection={seekToSection}
                                formatTime={formatTime}
                            />
                        </div>
                    )}

                    {showDescription && (
                        <div>
                            <section>
                                <SectionHeader variant="plain" title={t("About")} size="sm" />
                                <div className="relative overflow-hidden rounded-card border border-hairline bg-surface-1 p-5 sm:p-6">
                                    <div
                                        className="prose prose-invert prose-sm max-w-none text-[var(--text-secondary)] [&_a]:text-brand-fg [&_a]:no-underline [&_a:hover]:underline text-sm leading-relaxed"
                                        dangerouslySetInnerHTML={{
                                            __html: sanitizeRichText(audiobook.description),
                                        }}
                                    />
                                </div>
                            </section>
                        </div>
                    )}

                    {audiobook.series && (
                        <div>
                            <section>
                                <SectionHeader variant="plain" title={t("Series")} size="sm" />
                                <div className="flex items-center gap-3 text-sm">
                                    <span className="text-brand-fg font-semibold tracking-tight">
                                        {audiobook.series.name}
                                    </span>
                                    <span className="text-[var(--text-muted)]">|</span>
                                    <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                                        {t("Book")} {audiobook.series.sequence}
                                    </span>
                                </div>
                            </section>
                        </div>
                    )}

                    <div>
                        <p className="text-xs text-[var(--text-muted)] pt-4">
                            {t("Use the player controls in the bottom bar for playback speed, seeking, and volume.")}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
