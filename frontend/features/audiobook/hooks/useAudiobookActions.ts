"use client";

import { useCallback } from "react";
import { useAudio } from "@/lib/audio-context";
import { useAudioControls } from "@/lib/audio-controls-context";
import { useAudioState } from "@/lib/audio-state-context";
import { usePlaybackTime } from "@/lib/audio-playback-context";
import { notify } from "@/lib/notify";
import { useLanguage } from "@/lib/i18n/language-context";
import { api } from "@/lib/api";
import type { Audiobook } from "../types";

export function useAudiobookActions(
  audiobookId: string,
  audiobook: Audiobook | null,
  refetch: () => void
) {
  const {
    currentAudiobook,
    playbackType,
    isPlaying,
    pause,
    resumeWithGesture,
    playAudiobook,
    updateCurrentTime,
    seek,
  } = useAudio();
  const currentTime = usePlaybackTime();
  const { t } = useLanguage();
  const { playAudiobookAt } = useAudioControls();
  const { setCurrentAudiobook } = useAudioState();

  const isThisBookPlaying =
    currentAudiobook?.id === audiobookId && playbackType === "audiobook";

  const handlePlayPause = useCallback(() => {
    if (!audiobook) return;

    // If no audiobook playing, or a DIFFERENT audiobook is playing, start this one
    if (!currentAudiobook || currentAudiobook.id !== audiobookId) {
      playAudiobook(audiobook);
    } else if (isPlaying) {
      // Same audiobook is playing - pause it
      pause();
    } else {
      // Same audiobook is paused - resume it
      resumeWithGesture();
    }
  }, [audiobook, audiobookId, currentAudiobook, isPlaying, pause, resumeWithGesture, playAudiobook]);

  const handleMarkAsCompleted = useCallback(async () => {
    if (!audiobook) return;

    try {
      const isCurrentlyPlaying =
        currentAudiobook?.id === audiobookId && playbackType === "audiobook";

      if (isCurrentlyPlaying && isPlaying) {
        pause();
      }

      await api.updateAudiobookProgress(
        audiobookId,
        audiobook.duration || 0,
        audiobook.duration || 0,
        true
      );

      if (currentAudiobook?.id === audiobookId) {
        const finalDuration = audiobook.duration || currentAudiobook.duration || 0;
        setCurrentAudiobook({
          ...currentAudiobook,
          progress: {
            currentTime: finalDuration,
            progress: finalDuration > 0 ? 100 : 0,
            isFinished: true,
            lastPlayedAt: new Date(),
          },
        });
      }

      refetch();
    } catch (error) {
      console.error("Failed to mark as completed:", error);
      notify.error(t("Failed to mark as completed"));
    }
  }, [
    audiobook,
    audiobookId,
    currentAudiobook,
    playbackType,
    isPlaying,
    pause,
    setCurrentAudiobook,
    refetch,
    t,
  ]);

  const handleResetProgress = useCallback(async () => {
    try {
      const isCurrentlyPlaying =
        currentAudiobook?.id === audiobookId && playbackType === "audiobook";

      if (isCurrentlyPlaying && isPlaying) {
        pause();
      }

      await api.deleteAudiobookProgress(audiobookId);

      if (currentAudiobook?.id === audiobookId) {
        // Keep the playback type long enough to save the cleared audiobook to the server.
        setCurrentAudiobook(null);
        updateCurrentTime(0);
      }

      refetch();
    } catch (error) {
      console.error("Failed to reset progress:", error);
      notify.error(t("Failed to reset progress"));
    }
  }, [
    audiobookId,
    currentAudiobook,
    playbackType,
    isPlaying,
    pause,
    setCurrentAudiobook,
    updateCurrentTime,
    refetch,
    t,
  ]);

  const seekToSection = useCallback(
    (startTime: number) => {
      if (!audiobook) return;

      if (!isThisBookPlaying) {
        playAudiobookAt(audiobook, startTime);
        return;
      }

      seek(startTime);
    },
    [audiobook, isThisBookPlaying, playAudiobookAt, seek]
  );

  return {
    isThisBookPlaying,
    isPlaying,
    currentTime,
    handlePlayPause,
    handleMarkAsCompleted,
    handleResetProgress,
    seekToSection,
  };
}
