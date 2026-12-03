"use client";

import { AmbientGlow } from "@/components/ui/AmbientGlow";
import { useMediaInfo } from "@/hooks/useMediaInfo";
import { PLACEHOLDER_PALETTE, useImageColor } from "@/hooks/useImageColor";
import { useGlowPreferences } from "@/lib/layout-preferences";

/**
 * The page's ambient glow. By default it is tinted by the current cover's
 * dominant colour (falling back to the instance accent); listeners can pin it
 * to the accent or a colour of their own in Settings > Appearance.
 */
export function NowPlayingGlow({ at, className }: { at?: string; className?: string }) {
    const { glowSource, glowColor } = useGlowPreferences();
    const { coverUrl } = useMediaInfo(100);
    // Only read the cover's colours when they are actually used.
    const { colors } = useImageColor(glowSource === "cover" ? coverUrl : null);
    const cover = colors && colors !== PLACEHOLDER_PALETTE ? colors.vibrant : null;
    const color = glowSource === "custom" ? glowColor : glowSource === "accent" ? null : cover;
    return <AmbientGlow color={color} at={at} className={className} />;
}
