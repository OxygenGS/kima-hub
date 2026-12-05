"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { playOrder } from "@/features/queue/queuePresentation";
import { useAudioControls, useAudioState } from "@/lib/audio-context";
import { getNextTrackInfo } from "@/lib/audio-controls-context";
import { partyApi } from "@/features/party/partyApi";
import type { TranslationKey } from "@/lib/i18n/translations";
import { SOUND_LAB_PRESET_LABEL, useSoundLab } from "./useSoundLab";

/** The transition the Sound Lab session will make into the next track, when one is set up. */
export interface NextTransition {
    mode: "crossfade" | "auto";
    /** Configured crossfade length; for Auto DJ the fade is chosen per pair at the boundary. */
    seconds: number;
    title: string;
}

/**
 * Whether this account is hosting a party. Shares the ["party", "current"]
 * cache with the Party panel, so opening Studio and the dock never fetch twice.
 */
function usePartyActive(): boolean {
    const { data } = useQuery({
        queryKey: ["party", "current"],
        queryFn: () => partyApi.current(),
        staleTime: 60_000,
        retry: false,
        refetchInterval: (query) => (query.state.data?.party ? 15_000 : false),
    });
    return !!data?.party;
}

/**
 * Read-only Studio state for the player surfaces (dock quick buttons, Now
 * Playing tabs and chips). Every value comes from the existing Sound Lab
 * session, audio state and party query; this hook adds no state of its own.
 */
export function usePlayerStudio() {
    const sound = useSoundLab();
    const { queue, currentIndex, isShuffle, shuffleIndices, repeatMode, playbackType } = useAudioState();
    const partyActive = usePartyActive();
    const { settings, status, autoDj, crossfadeSeconds, transitionsReady, setTransition } = sound;

    /** The equalizer is audibly shaping the sound: a non-flat profile or night mode on a running chain. */
    const soundActive = status === "active" && (settings.preset !== "flat" || settings.nightMode);
    const soundLabel: TranslationKey | null = !soundActive ? null
        : settings.preset !== "flat" ? SOUND_LAB_PRESET_LABEL[settings.preset] : "Night mode";
    const autoDjActive = transitionsReady && autoDj;

    let nextTransition: NextTransition | null = null;
    if (transitionsReady && playbackType === "track" && repeatMode !== "one" && (autoDj || crossfadeSeconds > 0)) {
        const next = getNextTrackInfo(queue, currentIndex, isShuffle, shuffleIndices, repeatMode);
        if (next && next.index !== currentIndex) {
            nextTransition = {
                mode: autoDj ? "auto" : "crossfade",
                seconds: crossfadeSeconds,
                title: next.displayTitle ?? next.title,
            };
        }
    }

    return {
        sound,
        soundActive,
        soundLabel,
        transitionsReady,
        autoDjActive,
        /** Auto DJ on, or back to no crossfade. Does nothing until the audio chain runs. */
        toggleAutoDj: () => {
            if (!transitionsReady) return;
            setTransition(autoDj ? 0 : "auto");
        },
        partyActive,
        nextTransition,
    };
}

/** The live queue for the Now Playing panel, with the existing play-from-index action. */
export function usePlayerQueue() {
    const { queue, currentIndex, playbackType, isShuffle, shuffleIndices } = useAudioState();
    const { playTracks } = useAudioControls();
    // Queue indices in the order they play (shuffle-aware).
    const order = useMemo(() => playOrder(queue.length, isShuffle, shuffleIndices), [queue.length, isShuffle, shuffleIndices]);
    return {
        queue,
        currentIndex,
        order,
        playbackType,
        playIndex: (index: number) => playTracks(queue, index),
    };
}
