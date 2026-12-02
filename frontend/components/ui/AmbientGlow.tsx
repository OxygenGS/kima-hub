"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useLayoutPreferences } from "@/lib/layout-preferences";

export interface AmbientGlowProps {
    /** Any CSS colour. Defaults to the instance accent (var(--color-brand)). */
    color?: string | null;
    /** Override the per-device strength (percent, 0 disables). */
    strength?: number;
    /** Where the glow is centred, as a CSS position. */
    at?: string;
    className?: string;
}

/**
 * A very faint, static radial glow. One gradient layer, no blur filter and no
 * animation, so it costs a single paint and nothing per frame; reduced-motion
 * users see exactly the same thing. Strength is a per-device preference
 * (Settings > Appearance), 0 turns it off.
 */
export function AmbientGlow({ color, strength, at = "70% 0%", className }: AmbientGlowProps) {
    const { ambientGlow } = useLayoutPreferences();
    const percent = strength ?? ambientGlow;
    if (percent <= 0) return null;
    const tint = color || "var(--color-brand)";
    const style = {
        "--ambient-strength": `${percent}%`,
        backgroundImage: `radial-gradient(min(900px, 90vw) min(480px, 60vh) at ${at}, color-mix(in oklab, ${tint} var(--ambient-strength), transparent) 0%, transparent 65%)`,
    } as CSSProperties;
    return (
        <div
            aria-hidden="true"
            data-ambient-glow
            data-glow-color={tint}
            className={cn("pointer-events-none absolute inset-0 z-0", className)}
            style={style}
        />
    );
}
