"use client";

/** A fixed gradient behind the page, tinted by `primaryColor` (any CSS colour,
 * default the instance accent). */

interface GalaxyBackgroundProps {
    /** Background tint colour; defaults to var(--color-brand). */
    primaryColor?: string;
}

export function GalaxyBackground({ primaryColor = "var(--color-brand)" }: GalaxyBackgroundProps = {}) {
    const tint = (percent: number) => `color-mix(in oklab, ${primaryColor} ${percent}%, transparent)`;
    return (
        <div
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
            style={{ willChange: "auto", transform: "translateZ(0)" }}
        >
            <div
                className="absolute inset-0"
                style={{ backgroundImage: `linear-gradient(to top, ${tint(15)}, ${tint(5)}, transparent)` }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent" />
        </div>
    );
}
