"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useState } from "react";
import { Play, Pause, RotateCcw, CheckCircle } from "lucide-react";
import type { Audiobook } from "../types";
import { Button } from "@/components/ui/Button";
import { AudiobookSpeedSelect } from "@/components/player/AudiobookSpeedSelect";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { fill } from "@/lib/i18n/translations";

interface AudiobookActionBarProps {
    audiobook: Audiobook;
    isThisBookPlaying: boolean;
    isPlaying: boolean;
    currentTime: number;
    onPlayPause: () => void;
    onResetProgress: () => void;
    onMarkAsCompleted: () => void;
    formatTime: (seconds: number) => string;
}

export function AudiobookActionBar({
    audiobook,
    isThisBookPlaying,
    isPlaying,
    currentTime,
    onPlayPause,
    onResetProgress,
    onMarkAsCompleted,
    formatTime,
}: AudiobookActionBarProps) {
    const { t } = useLanguage();
    const hasProgress = audiobook.progress && audiobook.progress.progress > 0;
    const isFinished = audiobook.progress?.isFinished;
    const showingPause = isThisBookPlaying && isPlaying;
    const [confirmingReset, setConfirmingReset] = useState(false);

    return (
        <div className="flex items-center gap-4">
            <button
                onClick={onPlayPause}
                className="h-12 w-12 rounded-pill bg-brand hover:bg-brand-hover text-brand-ink transition-all flex items-center justify-center hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                title={showingPause ? t("Pause") : (hasProgress && !isFinished ? t("Resume") : t("Play"))}
            >
                {showingPause ? (
                    <Pause className="w-5 h-5 fill-current" />
                ) : (
                    <Play className="w-5 h-5 ml-0.5 fill-current" />
                )}
            </button>

            {hasProgress && !isFinished && (
                <div className="hidden sm:flex items-center gap-3">
                    <div className="text-xs tabular-nums text-[var(--text-secondary)]">
                        <span>
                            {formatTime(isThisBookPlaying ? currentTime : audiobook.progress!.currentTime)}
                        </span>
                        <span className="text-[var(--text-muted)] mx-1">/</span>
                        <span>{formatTime(audiobook.duration)}</span>
                    </div>
                    <div className="w-24 h-1 bg-white/[0.08] rounded-pill overflow-hidden">
                        <div
                            className="h-full bg-brand rounded-full transition-all"
                            style={{
                                width: `${isThisBookPlaying ? (currentTime / audiobook.duration) * 100 : audiobook.progress!.progress}%`,
                            }}
                        />
                    </div>
                </div>
            )}

            <div className="flex-1" />

            <div className="flex items-center gap-2">
                <AudiobookSpeedSelect compact />
                {hasProgress && !isFinished && (
                    <>
                        <button
                            onClick={() => setConfirmingReset(true)}
                            className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-control text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-45"
                            title={t("Reset progress")}
                            aria-label={t("Reset progress")}
                        >
                            <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                            onClick={onMarkAsCompleted}
                            className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-control text-success/70 hover:text-success hover:bg-success/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            title={t("Mark as completed")}
                        >
                            <CheckCircle className="w-4 h-4" />
                        </button>
                    </>
                )}

                {isFinished && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={onResetProgress}
                        title={t("Listen Again")}
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t("Listen Again")}</span>
                    </Button>
                )}
            </div>
            <ConfirmDialog
                isOpen={confirmingReset}
                onClose={() => setConfirmingReset(false)}
                onConfirm={() => { setConfirmingReset(false); onResetProgress(); }}
                title={t("Reset progress?")}
                message={fill(t("Your place in {title} is forgotten and the book starts from the beginning."), {
                    title: `${audiobook.title}${currentTime > 0 ? ` (${formatTime(Math.floor(currentTime))})` : ""}`,
                })}
                confirmText={t("Reset")}
                variant="warning"
            />
        </div>
    );
}
