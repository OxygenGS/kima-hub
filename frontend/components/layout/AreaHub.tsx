"use client";

import Link from "next/link";
import { useFeatures } from "@/lib/features-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { useUiPreferences } from "@/lib/ui-preferences";
import { getArea, visibleChildren, type NavArea } from "@/lib/navigation";
import { NavIcon } from "./NavIcon";

/**
 * The hub row at the top of Library and Discover: the area's secondary
 * destinations as quiet tiles, so Flow, Vibe, Radio, Release Radar, playlists,
 * podcasts and the rest stay one tap away on every screen size.
 */
export function AreaHub({ area, className }: { area: Extract<NavArea, "library" | "discover">; className?: string }) {
    const { t } = useLanguage();
    const { audiobookshelfEnabled } = useFeatures();
    const { hideBrowse } = useUiPreferences();
    const config = getArea(area);
    // Search has its own field in the header; the hub lists places to go.
    const items = visibleChildren(config, { audiobookshelfEnabled, hideBrowse }).filter((item) => item.href !== "/search");

    return (
        <nav aria-label={t(config.label)} className={className} data-area-hub={area}>
            <ul className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide sm:flex-wrap sm:overflow-visible">
                {items.map((item) => (
                    <li key={item.href} className="shrink-0">
                        <Link
                            href={item.href}
                            prefetch={false}
                            className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-hairline bg-surface-1 px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-brand normal-case"
                        >
                            <NavIcon name={item.icon} className="h-4 w-4 text-brand-fg" strokeWidth={2} />
                            {t(item.label)}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
