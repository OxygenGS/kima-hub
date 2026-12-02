"use client";

import { useAudioControls, useAudioState } from "@/lib/audio-context";
import { useAuth } from "@/lib/auth-context";
import { DjStudio } from "./DjStudio";

/** DJ Studio wired to the live queue: shared by the Queue page and Studio. */
export function QueueDjStudio({ embedded = false }: { embedded?: boolean }) {
    const { user } = useAuth();
    const { queue, currentIndex, playbackType, setActiveOperation, setIsShuffle, setRepeatMode } = useAudioState();
    const { playTracks } = useAudioControls();
    if (!user?.id || playbackType !== "track") return null;
    return (
        <DjStudio
            key={user.id}
            embedded={embedded}
            queue={queue}
            currentIndex={currentIndex}
            onPlay={(tracks) => {
                setActiveOperation({ type: "idle" });
                setIsShuffle(false);
                setRepeatMode("off");
                playTracks(tracks, 0);
            }}
        />
    );
}
