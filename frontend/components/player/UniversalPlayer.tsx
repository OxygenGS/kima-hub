"use client";

import { useAudio } from "@/lib/audio-context";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { MobilePlayer } from "./MobilePlayer";
import { FullPlayer } from "./FullPlayer";
import { OverlayPlayer } from "./OverlayPlayer";
import { useServerCast } from "@/lib/server-cast";
import { CastNowPlayingBar } from "./CastControls";

export function UniversalPlayer() {
    const { playerMode, currentTrack, currentAudiobook, currentPodcast } = useAudio();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const isMobileOrTablet = isMobile || isTablet;
    // Starting media shows the mini player; the full-screen overlay opens only
    // when the listener taps it, on every screen size.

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
