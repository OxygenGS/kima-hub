"use client";

import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";

import { Download } from "lucide-react";
import { cn } from "@/lib/cn";
import { FilterTab } from "../types";
import { intlLocale } from "@/lib/i18n/locales";

interface SearchFiltersProps {
    filterTab: FilterTab;
    onFilterChange: (tab: FilterTab) => void;
    soulseekEnabled: boolean;
    hasSearched: boolean;
    soulseekResultCount?: number;
}

export function SearchFilters({
    filterTab,
    onFilterChange,
    soulseekEnabled,
    hasSearched,
    soulseekResultCount,
}: SearchFiltersProps) {
    const { t, locale } = useLanguage();
    if (!hasSearched) {
        return null;
    }

    const filters: Array<{
        id: FilterTab;
        label: string;
        icon?: React.ReactNode;
        count?: number;
    }> = [
        {
            id: "all",
            label: "All Results",
        },
        {
            id: "library",
            label: "Library",
        },
        {
            id: "discover",
            label: "Discover",
        },
    ];

    if (soulseekEnabled) {
        filters.push({
            id: "soulseek",
            label: "P2P Network",
            icon: <Download className="w-4 h-4" />,
            count: soulseekResultCount,
        });
    }

    return (
        // Same segmented control as the library tabs.
        <div className="relative">
            <div
                className="inline-flex flex-wrap items-center gap-1 rounded-pill border border-hairline bg-surface-1 p-1"
                data-tv-section="search-filters"
            >
                {filters.map((filter, index) => {
                    const isActive = filterTab === filter.id;

                    return (
                        <button
                            key={filter.id}
                            data-tv-card
                            data-tv-card-index={index}
                            tabIndex={0}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => onFilterChange(filter.id)}
                            className={cn(
                                "flex items-center gap-2 rounded-pill px-3 sm:px-4 py-2 min-h-[44px] text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                isActive
                                    ? "bg-brand text-brand-ink"
                                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.07]",
                            )}
                        >
                            <span className="relative z-(--z-raised) flex items-center gap-2">
                                {filter.icon}
                                {t(filter.label as TranslationKey)}
                                {filter.count != null && filter.count > 0 && (
                                    <span
                                        className={cn(
                                            "px-2 py-0.5 text-xs font-semibold rounded-full",
                                            isActive
                                                ? "bg-black/20 text-brand-ink"
                                                : "bg-white/[0.08] text-[var(--text-primary)]"
                                        )}
                                    >
                                        {filter.count.toLocaleString(intlLocale(locale))}
                                    </span>
                                )}
                            </span>

                        </button>
                    );
                })}
            </div>
        </div>
    );
}
