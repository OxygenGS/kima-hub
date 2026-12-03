"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { CASCADE_WINDOW_MS } from "@/lib/motion";
import { Download, CheckCircle, Music, ChevronDown, ChevronRight, List, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import { formatFileSize, getQualityBadge, parseFilename } from "./soulseekHelpers";
import type {
    SoulseekResult,
    SoulseekSortField,
    SoulseekViewMode,
    SoulseekFormatFilter,
} from "../types";
import { Button } from "@/components/ui/Button";
import { settingsFieldClass } from "@/features/settings/components/ui/fieldStyles";
import { useMusicPermissions } from "@/lib/auth-context";

interface SoulseekBrowserProps {
    results: SoulseekResult[];
    isSearching: boolean;
    isPolling: boolean;
    uniqueUserCount: number;
    downloadingFiles: Set<string>;
    onDownload: (result: SoulseekResult) => void;
    onBulkDownload: (results: SoulseekResult[]) => void;
}

const PAGE_SIZE = 100;

const FORMAT_PILLS: { label: string; value: SoulseekFormatFilter }[] = [
    { label: "All", value: "all" },
    { label: "FLAC", value: "flac" },
    { label: "320+", value: "320" },
    { label: "256+", value: "256" },
];

const SORT_OPTIONS: { label: string; value: SoulseekSortField }[] = [
    { label: "Quality", value: "quality" },
    { label: "Bitrate", value: "bitrate" },
    { label: "Size", value: "size" },
    { label: "Filename", value: "filename" },
];

const RESULT_GRID =
    "grid grid-cols-[32px_1fr_minmax(80px,120px)_80px_80px_80px_44px] gap-2 px-3 py-2";

function getResultKey(r: SoulseekResult): string {
    return `${r.username}:${r.path}`;
}

function qualityScore(r: SoulseekResult): number {
    return r.format === "flac" ? 10000 : r.bitrate;
}

export function SoulseekBrowser({
    results,
    isSearching,
    isPolling,
    uniqueUserCount,
    downloadingFiles,
    onDownload,
    onBulkDownload,
}: SoulseekBrowserProps) {
    const { t } = useLanguage();
    const { canDownloadTracks } = useMusicPermissions();
    const [formatFilters, setFormatFilters] = useState<Set<SoulseekFormatFilter>>(new Set(["all"]));
    const [sortField, setSortField] = useState<SoulseekSortField>("quality");
    const [viewMode, setViewMode] = useState<SoulseekViewMode>("flat");
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const [groupsInitialized, setGroupsInitialized] = useState(false);

    const isActive = isSearching || isPolling;

    const handleFormatToggle = useCallback((filter: SoulseekFormatFilter) => {
        setFormatFilters((prev) => {
            if (filter === "all") return new Set(["all"]);
            const next = new Set(prev);
            next.delete("all");
            if (next.has(filter)) {
                next.delete(filter);
            } else {
                next.add(filter);
            }
            return next.size === 0 ? new Set<SoulseekFormatFilter>(["all"]) : next;
        });
    }, []);

    const filtered = useMemo(() => {
        if (formatFilters.has("all")) return results;
        return results.filter((r) => {
            if (formatFilters.has("flac") && r.format === "flac") return true;
            if (formatFilters.has("320") && r.bitrate >= 320) return true;
            if (formatFilters.has("256") && r.bitrate >= 256) return true;
            return false;
        });
    }, [results, formatFilters]);

    const sorted = useMemo(() => {
        const copy = [...filtered];
        switch (sortField) {
            case "quality":
                return copy.sort((a, b) => qualityScore(b) - qualityScore(a));
            case "bitrate":
                return copy.sort((a, b) => b.bitrate - a.bitrate);
            case "size":
                return copy.sort((a, b) => b.size - a.size);
            case "filename":
                return copy.sort((a, b) => a.filename.localeCompare(b.filename));
            default:
                return copy;
        }
    }, [filtered, sortField]);

    const [prevSorted, setPrevSorted] = useState(sorted);
    if (prevSorted !== sorted) {
        setPrevSorted(sorted);
        setDisplayLimit(PAGE_SIZE);
    }

    const displayResults = sorted.slice(0, displayLimit);
    const hasMore = displayLimit < sorted.length;
    const sentinelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting) {
                    setDisplayLimit((prev) => prev + PAGE_SIZE);
                }
            },
            { rootMargin: "200px" },
        );

        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMore]);

    const grouped = useMemo(() => {
        const map = new Map<string, SoulseekResult[]>();
        for (const r of sorted) {
            const list = map.get(r.username) || [];
            list.push(r);
            map.set(r.username, list);
        }
        return map;
    }, [sorted]);

    // Auto-expand first 3 groups on initial render
    if (!groupsInitialized && grouped.size > 0) {
        const firstThree = new Set(Array.from(grouped.keys()).slice(0, 3));
        setExpandedGroups(firstThree);
        setGroupsInitialized(true);
    }

    const toggleGroup = useCallback((username: string) => {
        setExpandedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(username)) {
                next.delete(username);
            } else {
                next.add(username);
            }
            return next;
        });
    }, []);

    const toggleSelect = useCallback((key: string) => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) {
                next.delete(key);
            } else {
                next.add(key);
            }
            return next;
        });
    }, []);

    const toggleSelectAll = useCallback(() => {
        const visibleKeys = displayResults.map(getResultKey);
        setSelectedKeys((prev) => {
            const allSelected = visibleKeys.every((k) => prev.has(k));
            if (allSelected) return new Set();
            return new Set([...prev, ...visibleKeys]);
        });
    }, [displayResults]);

    const selectedResults = useMemo(
        () => sorted.filter((r) => selectedKeys.has(getResultKey(r))),
        [sorted, selectedKeys],
    );

    const handleBulkDownloadClick = useCallback(() => {
        if (canDownloadTracks && selectedResults.length > 0) {
            onBulkDownload(selectedResults);
        }
    }, [selectedResults, onBulkDownload, canDownloadTracks]);

    if (results.length === 0 && !isActive) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-center">
                <Music className="w-12 h-12 text-[var(--text-muted)] mb-3" />
                <p className="text-[var(--text-secondary)]">{t("No Soulseek results found")}</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3 px-4 py-3 bg-surface-1 border border-hairline rounded-card">
                {isActive ? (
                    <>
                        <GradientSpinner size="sm" />
                        <span className="text-sm text-[var(--text-primary)]">
                            {t("Searching...")} {results.length} {t("results from")} {uniqueUserCount} {t("users")}
                        </span>
                    </>
                ) : (
                    <span className="text-sm text-[var(--text-secondary)]">
                        {t("Search complete")} &mdash; {results.length} {t("results from")} {uniqueUserCount} {t("users")}
                    </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <div className="flex gap-1.5">
                    {FORMAT_PILLS.map((pill) => (
                        <button
                            key={pill.value}
                            onClick={() => handleFormatToggle(pill.value)}
                            className={cn(
                                "min-h-9 px-3 text-xs font-semibold rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                formatFilters.has(pill.value)
                                    ? "bg-brand text-brand-ink"
                                    : "bg-white/[0.07] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.12]",
                            )}
                        >
                            {pill.value === "all" ? t("All") : pill.label}
                        </button>
                    ))}
                </div>

                <select
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as SoulseekSortField)}
                    className={cn(settingsFieldClass, "w-auto min-h-9 py-1.5")}
                >
                    {SORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {t(opt.label as "Quality" | "Bitrate" | "Size" | "Filename")}
                        </option>
                    ))}
                </select>

                <div className="flex gap-1 bg-surface-2 border border-hairline rounded-pill p-0.5">
                    <button
                        onClick={() => setViewMode("flat")}
                        className={cn(
                            "p-2 rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                            viewMode === "flat" ? "bg-white/[0.1] text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                        )}
                        title={t("flat list")}
                    >
                        <List className="w-4 h-4" />
                    </button>
                    <button
                        onClick={() => setViewMode("grouped")}
                        className={cn(
                            "p-2 rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                            viewMode === "grouped" ? "bg-white/[0.1] text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                        )}
                        title={t("group by user")}
                    >
                        <Users className="w-4 h-4" />
                    </button>
                </div>

                {canDownloadTracks && selectedKeys.size > 0 && (
                    <Button
                        variant="primary"
                        onClick={handleBulkDownloadClick}
                        className="ml-auto"
                    >
                        <Download className="w-4 h-4" />
                        {t("Download")} {selectedKeys.size} {t("selected")}
                    </Button>
                )}
            </div>

            {viewMode === "flat" ? (
                <FlatView
                    results={displayResults}
                    selectedKeys={selectedKeys}
                    downloadingFiles={downloadingFiles}
                    onToggleSelect={toggleSelect}
                    onToggleSelectAll={toggleSelectAll}
                    onDownload={onDownload}
                />
            ) : (
                <GroupedView
                    grouped={grouped}
                    expandedGroups={expandedGroups}
                    selectedKeys={selectedKeys}
                    downloadingFiles={downloadingFiles}
                    onToggleGroup={toggleGroup}
                    onToggleSelect={toggleSelect}
                    onDownload={onDownload}
                />
            )}

            {viewMode === "flat" && hasMore && (
                <div ref={sentinelRef} className="flex items-center justify-center py-4">
                    <span className="text-xs text-[var(--text-muted)]">
                        {t("Showing")} {displayResults.length} {t("of")} {sorted.length} {t("results")}
                    </span>
                </div>
            )}
        </div>
    );
}

// --- Flat View ---

interface FlatViewProps {
    results: SoulseekResult[];
    selectedKeys: Set<string>;
    downloadingFiles: Set<string>;
    onToggleSelect: (key: string) => void;
    onToggleSelectAll: () => void;
    onDownload: (result: SoulseekResult) => void;
}

function FlatView({
    results,
    selectedKeys,
    downloadingFiles,
    onToggleSelect,
    onToggleSelectAll,
    onDownload,
}: FlatViewProps) {
    const { t } = useLanguage();
    const { canDownloadTracks } = useMusicPermissions();
    const allSelected = results.length > 0 && results.every((r) => selectedKeys.has(getResultKey(r)));

    return (
        <div>
            <div className={cn(RESULT_GRID, "text-xs text-[var(--text-muted)] border-b border-hairline")}>
                <div className="flex items-center justify-center">
                    {canDownloadTracks && (
                        <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={onToggleSelectAll}
                            className="w-3.5 h-3.5 accent-[var(--color-brand)] cursor-pointer"
                        />
                    )}
                </div>
                <div>{t("Title")}</div>
                <div>{t("User")}</div>
                <div className="hidden md:block">{t("Format")}</div>
                <div className="hidden md:block text-right">{t("Bitrate")}</div>
                <div className="hidden md:block text-right">{t("Size")}</div>
                <div />
            </div>

            {results.map((result, index) => (
                <ResultRow
                    key={`${result.username}-${result.path}-${index}`}
                    result={result}
                    isSelected={selectedKeys.has(getResultKey(result))}
                    isDownloading={downloadingFiles.has(getResultKey(result))}
                    onToggleSelect={onToggleSelect}
                    onDownload={onDownload}
                    animationDelay={index * Math.round(CASCADE_WINDOW_MS / Math.max(results.length, 1))}
                />
            ))}
        </div>
    );
}

// --- Result Row ---

interface ResultRowProps {
    result: SoulseekResult;
    isSelected: boolean;
    isDownloading: boolean;
    onToggleSelect: (key: string) => void;
    onDownload: (result: SoulseekResult) => void;
    animationDelay: number;
}

function ResultRow({
    result,
    isSelected,
    isDownloading,
    onToggleSelect,
    onDownload,
    animationDelay,
}: ResultRowProps) {
    const { t } = useLanguage();
    const { canDownloadTracks } = useMusicPermissions();
    const key = getResultKey(result);
    const parsed = result.parsedTitle
        ? { artist: result.parsedArtist || "Unknown", title: result.parsedTitle }
        : parseFilename(result.filename);

    return (
        <div
            className={cn(RESULT_GRID, "items-center hover:bg-white/[0.04] transition-colors rounded-control")}
            style={
                animationDelay > 0
                    ? {
                          animation: `fadeSlideIn 150ms ${animationDelay}ms both`,
                      }
                    : undefined
            }
        >
            <div className="flex items-center justify-center">
                {canDownloadTracks && (
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(key)}
                        className="w-3.5 h-3.5 accent-[var(--color-brand)] cursor-pointer"
                    />
                )}
            </div>

            <div className="min-w-0">
                <p className="text-sm text-[var(--text-primary)] truncate">{parsed.title}</p>
                <p className="text-xs text-[var(--text-muted)] truncate">{parsed.artist}</p>
            </div>

            <div className="text-xs text-[var(--text-secondary)] truncate">{result.username}</div>

            <div className="hidden md:block">{getQualityBadge(result)}</div>

            <div className="hidden md:block text-xs text-[var(--text-secondary)] text-right tabular-nums">
                {result.bitrate}k
            </div>

            <div className="hidden md:block text-xs text-[var(--text-secondary)] text-right tabular-nums">
                {formatFileSize(result.size)}
            </div>

            <div className="flex items-center justify-center">
                {canDownloadTracks && (
                <button
                    aria-label={t("Download track")}
                    onClick={() => onDownload(result)}
                    disabled={isDownloading}
                    className={cn(
                        "p-1.5 rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                        isDownloading
                            ? "text-success cursor-not-allowed"
                            : "text-brand-fg hover:bg-brand-tint",
                    )}
                >
                    {isDownloading ? (
                        <CheckCircle className="w-4 h-4" />
                    ) : (
                        <Download className="w-4 h-4" />
                    )}
                </button>
                )}
            </div>
        </div>
    );
}

// --- Grouped View ---

interface GroupedViewProps {
    grouped: Map<string, SoulseekResult[]>;
    expandedGroups: Set<string>;
    selectedKeys: Set<string>;
    downloadingFiles: Set<string>;
    onToggleGroup: (username: string) => void;
    onToggleSelect: (key: string) => void;
    onDownload: (result: SoulseekResult) => void;
}

function GroupedView({
    grouped,
    expandedGroups,
    selectedKeys,
    downloadingFiles,
    onToggleGroup,
    onToggleSelect,
    onDownload,
}: GroupedViewProps) {
    const { t } = useLanguage();
    return (
        <div className="space-y-1">
            {Array.from(grouped.entries()).map(([username, userResults]) => {
                const isExpanded = expandedGroups.has(username);

                return (
                    <div key={username} className="bg-surface-1 border border-hairline rounded-card overflow-hidden">
                        <button
                            onClick={() => onToggleGroup(username)}
                            className="w-full flex items-center gap-3 px-4 py-3 min-h-11 hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                        >
                            {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" />
                            ) : (
                                <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" />
                            )}
                            <span className="text-sm font-medium text-[var(--text-primary)]">{username}</span>
                            <span className="text-xs text-[var(--text-muted)]">
                                ({userResults.length} {t(userResults.length === 1 ? "file" : "files")})
                            </span>
                        </button>

                        {isExpanded && (
                            <div className="px-2 pb-2">
                                {userResults.map((result, index) => (
                                    <ResultRow
                                        key={`${result.path}-${index}`}
                                        result={result}
                                        isSelected={selectedKeys.has(getResultKey(result))}
                                        isDownloading={downloadingFiles.has(getResultKey(result))}
                                        onToggleSelect={onToggleSelect}
                                        onDownload={onDownload}
                                        animationDelay={0}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
