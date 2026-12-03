"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useGlowPreferences, useLayoutPreferences, type GlowStyle } from "@/lib/layout-preferences";

export interface AmbientGlowProps {
    /** Any CSS colour. Defaults to the instance accent (var(--color-brand)). */
    color?: string | null;
    /** Override the per-device strength (percent, 0 disables). */
    strength?: number;
    /** Override the per-device shape. */
    glowStyle?: GlowStyle;
    /** Override the per-device grain texture. */
    grain?: boolean;
    /** Where the glow is centred, as a CSS position. */
    at?: string;
    className?: string;
}

const mix = (tint: string) => `color-mix(in oklab, ${tint} var(--ambient-strength), transparent)`;

/** One static gradient stack per style. Nothing here blurs or animates. */
export function glowBackground(style: GlowStyle, tint: string, at: string): string {
    switch (style) {
        case "spotlight":
            return `radial-gradient(min(560px, 70vw) min(340px, 46vh) at ${at}, ${mix(tint)} 0%, transparent 58%)`;
        case "aurora":
            // A second, hue-turned layer on the opposite side gives a two-tone sky.
            return [
                `radial-gradient(min(820px, 85vw) min(420px, 55vh) at ${at}, ${mix(tint)} 0%, transparent 62%)`,
                `radial-gradient(min(760px, 80vw) min(460px, 60vh) at 12% 18%, ${mix(`oklch(from ${tint} l c calc(h + 70))`)} 0%, transparent 60%)`,
            ].join(", ");
        case "wash":
            return `linear-gradient(180deg, ${mix(tint)} 0%, transparent min(560px, 70vh))`;
        default:
            return `radial-gradient(min(900px, 90vw) min(480px, 60vh) at ${at}, ${mix(tint)} 0%, transparent 65%)`;
    }
}

// A tiny tiled SVG noise; painted once and composited, never re-rendered.
const GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E\")";

/**
 * A faint, static page glow. Gradient layers only, no blur filter and no
 * animation, so it costs a single paint and nothing per frame; reduced-motion
 * users see exactly the same thing. Strength, shape and grain are per-device
 * preferences (Settings > Appearance); 0% strength turns the glow off.
 */
export function AmbientGlow({ color, strength, glowStyle, grain, at = "70% 0%", className }: AmbientGlowProps) {
    const { ambientGlow } = useLayoutPreferences();
    const preferences = useGlowPreferences();
    const percent = strength ?? ambientGlow;
    const shape = glowStyle ?? preferences.glowStyle;
    const showGrain = grain ?? preferences.grain;
    if (percent <= 0 && !showGrain) return null;
    const tint = color || "var(--color-brand)";
    return (
        <>
            {percent > 0 && (
                <div
                    aria-hidden="true"
                    data-ambient-glow
                    data-glow-color={tint}
                    data-glow-style={shape}
                    className={cn("pointer-events-none absolute inset-0 z-0", className)}
                    style={{
                        "--ambient-strength": `${percent}%`,
                        backgroundImage: glowBackground(shape, tint, at),
                    } as CSSProperties}
                />
            )}
            {showGrain && (
                <div
                    aria-hidden="true"
                    data-ambient-grain
                    className={cn("pointer-events-none absolute inset-0 z-0 opacity-[0.05] mix-blend-overlay", className)}
                    style={{ backgroundImage: GRAIN }}
                />
            )}
        </>
    );
}
