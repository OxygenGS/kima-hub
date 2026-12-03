"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { memo, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";

type SectionType = "featured" | "track" | "album" | "artist" | "podcast" | "audiobook";

const BAR: Record<SectionType, string> = {
    featured: "bg-brand",
    track: "bg-type-track",
    album: "bg-type-album",
    artist: "bg-type-artist",
    podcast: "bg-type-podcast",
    audiobook: "bg-type-audiobook",
};

interface SectionHeaderProps {
    title: ReactNode;
    type?: SectionType;
    count?: ReactNode;
    badge?: string;
    showAllHref?: string;
    action?: ReactNode;
    size?: "md" | "sm";
    /** bar: the classic accent bar and rule; plain: the calm redesign header
     * (title, optional action link in accent text, no decoration). */
    variant?: "bar" | "plain";
    /** Heading level for the title. */
    as?: "h2" | "h3";
    /** Label for the showAllHref link; defaults to "Show all". */
    showAllLabel?: string;
    className?: string;
}

export const SectionHeader = memo(function SectionHeader({
    title,
    type = "featured",
    count,
    badge,
    showAllHref,
    action,
    size = "md",
    variant = "bar",
    as: Heading = "h2",
    showAllLabel,
    className,
}: SectionHeaderProps) {
    const { t } = useLanguage();
    if (variant === "plain") {
        return (
            <div className={cn("flex items-baseline justify-between gap-4", size === "md" ? "mb-4" : "mb-3", className)}>
                {/* The count sits next to the heading, so the heading's accessible name stays the title. */}
                <div className="flex min-w-0 items-baseline gap-3">
                    <Heading className={cn("min-w-0 font-extrabold tracking-tight text-[var(--text-primary)]", size === "md" ? "text-xl sm:text-[22px]" : "text-lg")}>
                        {title}
                    </Heading>
                    {count !== undefined && <span className="t-meta shrink-0 font-normal">{count}</span>}
                </div>
                {action ? (
                    <span className="shrink-0">{action}</span>
                ) : showAllHref ? (
                    <Link
                        href={showAllHref}
                        className="-my-3 inline-flex min-h-11 shrink-0 items-center rounded-control px-1 text-sm font-semibold text-brand-fg underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                    >
                        {showAllLabel ?? t("Show all")}
                    </Link>
                ) : null}
            </div>
        );
    }
    return (
        <div className={cn("flex items-center gap-3", size === "md" ? "mb-6" : "mb-4", className)}>
            <span
                aria-hidden="true"
                className={cn("w-1 rounded-full shrink-0", size === "md" ? "h-8" : "h-6", BAR[type])}
            />
            <h2 className={cn("font-bold tracking-tight text-white", size === "md" ? "text-2xl" : "text-lg")}>
                {title}
            </h2>
            {count !== undefined && <span className="t-meta">{count}</span>}
            {badge && <Badge variant="ai">{badge}</Badge>}
            <span className="flex-1 border-t border-white/10" />
            {action ? (
                <span className="shrink-0">{action}</span>
            ) : showAllHref ? (
                <Link
                    href={showAllHref}
                    className="flex items-center gap-1 -my-3 py-3 min-h-[44px] text-xs text-[var(--text-muted)] hover:text-white transition-colors group shrink-0"
                >
                    {t("Show all")}
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </Link>
            ) : null}
        </div>
    );
});
