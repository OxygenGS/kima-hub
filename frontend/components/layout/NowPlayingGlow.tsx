"use client";

import { AmbientGlow } from "@/components/ui/AmbientGlow";
import { useMediaInfo } from "@/hooks/useMediaInfo";
import { PLACEHOLDER_PALETTE, useImageColor } from "@/hooks/useImageColor";

/**
 * The page's ambient glow, tinted by the current cover's dominant colour.
 * Falls back to the instance accent when nothing is playing or the cover's
 * colour cannot be read.
 */
export function NowPlayingGlow({ at, className }: { at?: string; className?: string }) {
    const { coverUrl } = useMediaInfo(100);
    const { colors } = useImageColor(coverUrl);
    const color = colors && colors !== PLACEHOLDER_PALETTE ? colors.vibrant : null;
    return <AmbientGlow color={color} at={at} className={className} />;
}
