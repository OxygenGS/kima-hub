"use client";

import { useAudio } from "@/lib/audio-context";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { MobilePlayer } from "./MobilePlayer";
import { FullPlayer } from "./FullPlayer";
import { OverlayPlayer } from "./OverlayPlayer";
import { useEffect, useRef } from "react";
import { useServerCast } from "@/lib/server-cast";
import { CastNowPlayingBar } from "./CastControls";

export function UniversalPlayer() {
    const { playerMode, setPlayerMode, currentTrack, currentAudiobook, currentPodcast, isPlaying } =
        useAudio();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const isMobileOrTablet = isMobile || isTablet;
    const lastMediaIdRef = useRef<string | null>(null);
    const pendingSwitchRef = useRef(false);
    const hasAutoSwitchedRef = useRef(false);

    // Auto-switch to overlay mode on mobile/tablet when user starts playing media.
    // Only fires once per mount -- auto-advances don't re-open the overlay.
    // A new item commits while it is still loading (isPlaying false), so the
    // change is remembered until playback actually starts.
    useEffect(() => {
        if (!isMobileOrTablet) return;

        const currentMediaId =
            currentTrack?.id ||
            currentAudiobook?.id ||
            currentPodcast?.id ||
            null;

        if (currentMediaId && currentMediaId !== lastMediaIdRef.current) pendingSwitchRef.current = true;
        if (!currentMediaId) pendingSwitchRef.current = false;
        lastMediaIdRef.current = currentMediaId;

        if (pendingSwitchRef.current && isPlaying && !hasAutoSwitchedRef.current) {
            setPlayerMode("overlay");
            hasAutoSwitchedRef.current = true;
            pendingSwitchRef.current = false;
        }
    }, [currentTrack?.id, currentAudiobook?.id, currentPodcast?.id, isPlaying, isMobileOrTablet, setPlayerMode]);

    const hasMedia = !!(currentTrack || currentAudiobook || currentPodcast);
    // Asks the server once whether it is casting for this person (e.g. after a reload mid-cast).
    const cast = useServerCast(true);

    return (
        <>
            {/* The audio element is owned by ConditionalAudioProvider, never by a surface. */}
            {cast?.active && <CastNowPlayingBar status={cast} />}
            {playerMode === "overlay" && hasMedia ? (
                <OverlayPlayer />
            ) : isMobileOrTablet ? (
                <MobilePlayer />
            ) : (
                <FullPlayer />
            )}
        </>
    );
}
