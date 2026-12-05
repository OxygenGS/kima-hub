"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { useAudioState, useAudioControls, useAudioPlayback } from "@/lib/audio-context";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { QueueSurface } from "@/features/queue/QueueSurface";
import { StudioShortcut } from "@/features/studio/StudioShortcut";
import { moveUpcomingInOrder, moveUpcomingTrack, playOrder } from "@/features/queue/queuePresentation";

export default function QueuePage() {
    const router = useRouter();
    const { t } = useLanguage();
    const { isAuthenticated, user } = useAuth();
    const {
        queue, currentTrack, currentIndex, playbackType, activeOperation, setActiveOperation, setQueue,
        isShuffle, shuffleIndices, setShuffleIndices,
    } = useAudioState();
    const { playTracks, removeFromQueue, clearQueue, pause, resumeWithGesture } = useAudioControls();
    const { isPlaying } = useAudioPlayback();
    const [confirmClear, setConfirmClear] = useState(false);
    // While shuffle is on, the list shows and reorders the order songs really play in.
    const order = useMemo(() => playOrder(queue.length, !!isShuffle, shuffleIndices ?? []), [queue.length, isShuffle, shuffleIndices]);
    const shuffled = !!isShuffle && order.some((index, position) => index !== position);

    useEffect(() => {
        if (!isAuthenticated) router.push("/login");
    }, [isAuthenticated, router]);

    if (!isAuthenticated) return null;
    const currentIsActive = playbackType === "track" && !!currentTrack && currentTrack.id === queue[currentIndex]?.id;

    return (
        <>
            {activeOperation?.type === "flow" && activeOperation.ownerId === user?.id && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-hairline bg-surface-1 p-4">
                    <p className="text-sm text-[var(--text-secondary)]">
                        {t("Continuous Flow automatically adds upcoming music.")}
                    </p>
                    <Button size="sm" variant="secondary" onClick={() => setActiveOperation({ type: "idle" })}>
                        {t("Stop automatic Flow")}
                    </Button>
                </div>
            )}
            <div className="page-shell pt-4">
                <StudioShortcut />
            </div>
            <QueueSurface
                queue={queue} currentIndex={currentIndex} order={order} currentIsActive={currentIsActive} isPlaying={isPlaying}
                onToggleCurrent={() => {
                    if (currentIsActive) {
                        if (isPlaying) pause();
                        else resumeWithGesture();
                    } else if (queue[currentIndex]) playTracks(queue, currentIndex);
                }}
                onPlay={(index) => playTracks(queue, index)}
                onMove={(index, direction) => shuffled
                    ? setShuffleIndices(moveUpcomingInOrder(order, currentIndex, index, direction))
                    : setQueue((previous) => moveUpcomingTrack(previous, currentIndex, index, direction))}
                onRemove={removeFromQueue}
                onClear={() => setConfirmClear(true)}
                onBrowse={() => router.push("/collection")}
            />
            <ConfirmDialog
                isOpen={confirmClear} onClose={() => setConfirmClear(false)}
                onConfirm={clearQueue} title={t("Clear the queue?")}
                message={queue.length === 1 ? t("This removes the only track from the queue.") : `${t("This removes")} ${queue.length} ${t("tracks")} ${t("from the queue.")}`}
                confirmText={t("Clear queue")} variant="danger"
            />
        </>
    );
}
