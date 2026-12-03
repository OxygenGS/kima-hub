"use client";

import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { LibraryFilter, SortOption } from "@/hooks/useQueries";
import { Tab } from "../types";

interface RefinePanelProps {
    activeTab: Tab;
    filter: LibraryFilter;
    sortBy: SortOption;
    itemsPerPage: number;
    onFilterChange: (filter: LibraryFilter) => void;
    onSortChange: (sort: SortOption) => void;
    onItemsPerPageChange: (items: number) => void;
}

const SORT_OPTIONS: { label: string; value: SortOption }[] = [
    { label: "Name (A–Z)", value: "name" },
    { label: "Name (Z–A)", value: "name-desc" },
    { label: "Year (Newest)", value: "recent" },
    { label: "Most Tracks", value: "tracks" },
];

/** The sorts a tab offers: year for albums, track count for artists. */
export function sortOptionsFor(tab: Tab) {
    return SORT_OPTIONS.filter((opt) => {
        if (opt.value === "recent") return tab === "albums";
        if (opt.value === "tracks") return tab === "artists";
        return true;
    });
}

// Human-readable labels -- backend filter values ("owned"/"discovery") unchanged
const FILTER_OPTIONS: { label: string; description: string; value: LibraryFilter }[] = [
    {
        label: "In your library",
        description: "Music you own or have saved",
        value: "owned",
    },
    {
        label: "Recommended",
        description: "Artists suggested by your listening history",
        value: "discovery",
    },
    {
        label: "All",
        description: "Everything, owned and recommended",
        value: "all",
    },
];

export const PER_PAGE_OPTIONS = [24, 40, 80, 200];

/** What the collection shows when the address names nothing else. */
export const DEFAULT_REFINE = { filter: "owned" as LibraryFilter, sortBy: "name" as SortOption, itemsPerPage: 40 };

function isNonDefault(filter: LibraryFilter, sortBy: SortOption, itemsPerPage: number): boolean {
    return (
        filter !== DEFAULT_REFINE.filter || sortBy !== DEFAULT_REFINE.sortBy || itemsPerPage !== DEFAULT_REFINE.itemsPerPage
    );
}

export function RefinePanel({
    activeTab,
    filter,
    sortBy,
    itemsPerPage,
    onFilterChange,
    onSortChange,
    onItemsPerPageChange,
}: RefinePanelProps) {
    const { locale } = useLanguage();
    const [open, setOpen] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    const showFilterSection = activeTab === "artists" || activeTab === "albums";
    const hasRefinements = isNonDefault(filter, sortBy, itemsPerPage);

    useEffect(() => {
        if (!open) return;

        function handlePointerDown(e: PointerEvent) {
            if (
                panelRef.current &&
                !panelRef.current.contains(e.target as Node) &&
                buttonRef.current &&
                !buttonRef.current.contains(e.target as Node)
            ) {
                setOpen(false);
            }
        }

        document.addEventListener("pointerdown", handlePointerDown);
        return () => document.removeEventListener("pointerdown", handlePointerDown);
    }, [open]);

    useEffect(() => {
        if (!open) return;

        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                setOpen(false);
                buttonRef.current?.focus();
            }
        }

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [open]);

    const sortOptions = sortOptionsFor(activeTab);

    return (
        <div className="relative">
            <button
                ref={buttonRef}
                type="button"
                aria-expanded={open}
                aria-controls="refine-panel"
                aria-label={translate(locale, "Refine: filter, sort, and per-page options")}
                onClick={() => setOpen((prev) => !prev)}
                className={cn(
                    // Matches the segmented control beside it: sentence case,
                    // medium weight, a hairline border.
                    "relative flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-pill border transition-colors min-h-[44px] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                    open
                        ? "border-[var(--brand-ring)] bg-brand-tint text-brand-fg"
                        : hasRefinements
                          ? "border-[var(--brand-ring)] bg-white/[0.05] text-brand-fg hover:bg-brand-tint"
                          : "border-hairline bg-white/[0.05] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.09] hover:border-hairline-strong",
                )}
            >
                <SlidersHorizontal className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{translate(locale, "Refine")}</span>
                {hasRefinements && !open && (
                    <span
                        aria-label={translate(locale, "Refinements active")}
                        className="w-1.5 h-1.5 rounded-full bg-brand flex-shrink-0"
                    />
                )}
            </button>

            {open && (
                <div
                    id="refine-panel"
                    ref={panelRef}
                    role="dialog"
                    aria-label={translate(locale, "Refine options")}
                    // Anchored to the button's left edge: the trigger starts the
                    // toolbar at every width, so right-0 would push the panel off the page.
                    className="absolute left-0 top-full mt-2 z-(--z-dropdown) w-72 max-w-[calc(100vw-2rem)] rounded-card border border-hairline bg-surface-1 p-4 shadow-2xl flex flex-col gap-5 animate-panel-up"
                >
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-[var(--text-primary)]">{translate(locale, "Refine")}</span>
                        <button
                            type="button"
                            aria-label={translate(locale, "Close refine panel")}
                            onClick={() => {
                                setOpen(false);
                                buttonRef.current?.focus();
                            }}
                            className="p-1 rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {showFilterSection && (
                        <fieldset className="flex flex-col gap-1.5">
                            <legend className="text-xs font-medium text-[var(--text-muted)] mb-2">{translate(locale, "Show")}</legend>
                            {FILTER_OPTIONS.map((opt) => {
                                const isActive = filter === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        aria-pressed={isActive}
                                        onClick={() => onFilterChange(opt.value)}
                                        className={cn(
                                            "flex flex-col items-start px-3 py-2.5 rounded-control border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                            isActive
                                                ? "border-[var(--brand-ring)] bg-brand-tint"
                                                : "border-hairline bg-white/[0.03] hover:bg-white/[0.06] hover:border-hairline-strong",
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "text-sm font-medium",
                                                isActive ? "text-brand-fg" : "text-[var(--text-primary)]",
                                            )}
                                        >
                                            {translate(locale, opt.label)}
                                        </span>
                                        <span className="text-xs text-[var(--text-muted)] mt-0.5">
                                            {translate(locale, opt.description)}
                                        </span>
                                    </button>
                                );
                            })}
                        </fieldset>
                    )}

                    <fieldset className="flex flex-col gap-1">
                        <legend className="text-xs font-medium text-[var(--text-muted)] mb-2">{translate(locale, "Sort by")}</legend>
                        <div className="grid grid-cols-2 gap-1.5">
                            {sortOptions.map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={sortBy === opt.value}
                                    onClick={() => onSortChange(opt.value)}
                                    className={cn(
                                        "px-3 py-2 min-h-[44px] text-sm font-medium rounded-control border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                        sortBy === opt.value
                                            ? "border-[var(--brand-ring)] bg-brand-tint text-brand-fg"
                                            : "border-hairline bg-white/[0.03] text-[var(--text-secondary)] hover:bg-white/[0.06] hover:border-hairline-strong hover:text-[var(--text-primary)]",
                                    )}
                                >
                                    {translate(locale, opt.label)}
                                </button>
                            ))}
                        </div>
                    </fieldset>

                    <fieldset className="flex flex-col gap-1">
                        <legend className="text-xs font-medium text-[var(--text-muted)] mb-2">{translate(locale, "Items per page")}</legend>
                        <div className="grid grid-cols-4 gap-1.5">
                            {PER_PAGE_OPTIONS.map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    aria-pressed={itemsPerPage === n}
                                    onClick={() => onItemsPerPageChange(n)}
                                    className={cn(
                                        "py-2 min-h-[44px] text-sm font-medium tabular-nums rounded-control border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                        itemsPerPage === n
                                            ? "border-[var(--brand-ring)] bg-brand-tint text-brand-fg"
                                            : "border-hairline bg-white/[0.03] text-[var(--text-secondary)] hover:bg-white/[0.06] hover:border-hairline-strong hover:text-[var(--text-primary)]",
                                    )}
                                >
                                    {n}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                </div>
            )}
        </div>
    );
}
