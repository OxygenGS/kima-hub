import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type SurfaceElement = "div" | "section" | "article" | "aside" | "header" | "footer";

export interface SurfaceProps extends HTMLAttributes<HTMLElement> {
    as?: SurfaceElement;
    /** panel: a card on the page; inset: a well inside a panel; glass: floats over content. */
    tone?: "panel" | "inset" | "glass";
    radius?: "control" | "card" | "tile";
    padding?: "none" | "sm" | "md" | "lg";
}

const TONE = {
    panel: "bg-surface-1 border border-hairline",
    inset: "bg-white/[0.04]",
    glass: "bg-[var(--surface-glass)] border border-hairline-strong backdrop-blur-xl",
} as const;

const RADIUS = { control: "rounded-control", card: "rounded-card", tile: "rounded-tile" } as const;
const PADDING = { none: "", sm: "p-3", md: "p-4 sm:p-5", lg: "p-5 sm:p-6" } as const;

/**
 * The redesign's one panel primitive: a near-black surface with a hairline
 * border. Colours come only from the Branding-derived surface tokens.
 */
export function Surface({ as: Element = "div", tone = "panel", radius = "card", padding = "md", className, ...props }: SurfaceProps) {
    return (
        <Element
            data-surface={tone}
            className={cn(TONE[tone], RADIUS[radius], PADDING[padding], className)}
            {...props}
        />
    );
}
