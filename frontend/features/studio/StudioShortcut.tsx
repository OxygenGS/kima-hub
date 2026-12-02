"use client";

import Link from "next/link";
import { ChevronRight, SlidersVertical } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";

/** Where the Queue page's sound tools went: one compact row linking to Studio. */
export function StudioShortcut() {
    const { t } = useLanguage();
    return (
        <Link
            href="/studio"
            prefetch={false}
            data-studio-shortcut
            className="flex min-h-11 items-center gap-3 rounded-control border border-hairline bg-surface-1 px-3 py-1.5 text-sm normal-case transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-brand"
        >
            <SlidersVertical className="h-4 w-4 shrink-0 text-brand-fg" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">
                {t("Sound Lab, transitions, DJ Studio and Party mode live in Studio.")}
            </span>
            <span className="shrink-0 font-semibold text-brand-fg">{t("Open Studio")}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-brand-fg" aria-hidden="true" />
        </Link>
    );
}
