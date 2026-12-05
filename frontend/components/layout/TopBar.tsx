"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Search, RefreshCw, Menu, Bell, Command } from "lucide-react";
import { ActivityPanelToggle } from "./ActivityPanel";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { notify } from "@/lib/notify";
import { useDownloadContext } from "@/lib/download-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { useActivityPanelOpen } from "@/hooks/useActivityPanel";
import { useIsRecent } from "@/hooks/useIsRecent";
import { APP_VERSION } from "@/lib/version";
import { openWhatsNew } from "@/components/whats-new/WhatsNewGate";
import { CastButton } from "@/components/player/CastButton";
import { IconButton } from "@/components/ui/IconButton";
import { useLanguage } from "@/lib/i18n/language-context";
import { LOCALES, nativeLanguageName } from "@/lib/i18n/locales";
import { FOCUS_SEARCH_EVENT, openPaletteOrSearch } from "@/lib/command-palette-trigger";
import { SEARCH_URL_QUERY_EVENT } from "@/features/search/searchUrlEvent";

const scanEnded = (status?: string) => status === "completed" || status === "failed";

/**
 * Desktop: the utility bar above the page (search on the left; What's new,
 * language, library sync and the activity panel on the right). Settings and
 * sign-out live in the sidebar's account area.
 * Mobile/tablet: the fixed header with the drawer menu, search, the command
 * palette slot, the cast menu and notifications.
 */
export function TopBar() {
    const pathname = usePathname();
    const { t, locale, setLocale } = useLanguage();
    const router = useRouter();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const isMobileOrTablet = isMobile || isTablet;
    const [searchQuery, setSearchQuery] = useState("");
    const [scanJobId, setScanJobId] = useState<string | null>(null);
    const isActivityPanelOpen = useActivityPanelOpen();
    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    /** The last query this field navigated to. */
    const sentQueryRef = useRef<string | null>(null);
    const queryClient = useQueryClient();

    // The scan's state from the server. SSE events update it as they arrive; it
    // is also read every 2 s until the scan ends, so a missed event cannot leave
    // the button spinning.
    const { data: scanStatus } = useQuery<{
        status: string;
        progress: number;
        jobId: string;
        error?: string;
    } | null>({
        queryKey: ["scan-status", scanJobId],
        queryFn: async () => {
            try {
                return { ...(await api.getScanStatus(scanJobId!)), jobId: scanJobId! };
            } catch (error) {
                if ((error as { status?: number }).status === 404) return { status: "completed", progress: 100, jobId: scanJobId! };
                throw error;
            }
        },
        enabled: !!scanJobId,
        refetchInterval: (query) => (scanEnded(query.state.data?.status) ? false : 2000),
    });

    const isPolling = !!scanJobId && !scanEnded(scanStatus?.status);

    if (scanStatus && scanJobId && scanEnded(scanStatus.status)) {
        setScanJobId(null);
    }

    // Track download status from context (single source of truth)
    const { pendingDownloads, downloadStatus } = useDownloadContext();
    // Only use API-driven state for the icon
    // pendingDownloads is optimistic local state that can become stale
    const hasActiveDownloads = downloadStatus.hasActiveDownloads;

    // Only count recent pending (the newest one in the last 30 s); clears on its own.
    const newestPending = pendingDownloads.length > 0
        ? Math.max(...pendingDownloads.map((p) => p.timestamp))
        : null;
    const hasPendingUploads = useIsRecent(newestPending, 30000);

    const handleSync = async () => {
        if (isPolling) return;

        try {
            const response = await api.scanLibrary();
            // Every manual scan has the same job id; the last scan's "completed"
            // must not stand in for this one.
            queryClient.removeQueries({ queryKey: ["scan-status", response.jobId] });
            setScanJobId(response.jobId);
        } catch (error) {
            // A refused scan never starts, so nothing else reports it.
            const message =
                error instanceof Error ? error.message : String(error);
            const refused = /403|forbidden|admin/i.test(message);
            notify.error(
                refused
                    ? t("Only an admin can scan the library")
                    : t("Could not start the library scan")
            );
        }
    };

    const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (searchQuery.trim()) {
            sentQueryRef.current = searchQuery.trim();
            router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
        }
    };

    // Auto-search with debounce (500ms after user stops typing)
    useEffect(() => {
        // Don't auto-search if we're already on the search page with the same query
        const params = new URLSearchParams(window.location.search);
        const currentQuery = params.get("q");
        if (pathname === "/search" && currentQuery === searchQuery.trim()) {
            return;
        }

        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }

        if (!searchQuery.trim()) {
            return;
        }

        // Set new timeout to trigger search after 500ms of no typing. On the
        // search page each pause refines the same search, so it replaces the
        // history entry instead of adding one per pause.
        searchTimeoutRef.current = setTimeout(() => {
            sentQueryRef.current = searchQuery.trim();
            const href = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
            if (pathname === "/search") router.replace(href);
            else router.push(href);
        }, 500);

        // Cleanup timeout on unmount or when searchQuery changes
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, [searchQuery, router, pathname]);

    // Sync search query with URL on page change
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const q = params.get("q");

        if (pathname === "/search" && q) {
            // Only update if different to avoid loops
            if (q !== searchQuery.trim()) {
                setSearchQuery(q);
            }
        } else if (pathname !== "/search" && searchQuery) {
            // Clear search when leaving search page
            setSearchQuery("");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]); // Only re-run when pathname changes

    // On the search page, a new ?q= that did not come from this field (the
    // command palette, Back/Forward) replaces what the field shows.
    useEffect(() => {
        const follow = (event: Event) => {
            const q = (event as CustomEvent<string>).detail;
            // Our own search arriving must not undo what was typed since.
            if (!q || q === sentQueryRef.current) return;
            sentQueryRef.current = null;
            setSearchQuery((current) => (current.trim() === q ? current : q));
        };
        window.addEventListener(SEARCH_URL_QUERY_EVENT, follow);
        return () => window.removeEventListener(SEARCH_URL_QUERY_EVENT, follow);
    }, []);

    // "/" opens the command palette; while no palette handles the event the
    // search field takes focus (the same fallback the palette triggers use).
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const tag = (e.target as HTMLElement)?.tagName;
                if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) {
                    return;
                }
                e.preventDefault();
                openPaletteOrSearch();
            }
        };
        const focusSearch = () => searchInputRef.current?.focus();
        document.addEventListener("keydown", handleKeyDown);
        window.addEventListener(FOCUS_SEARCH_EVENT, focusSearch);
        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener(FOCUS_SEARCH_EVENT, focusSearch);
        };
    }, []);

    const searchField = (placeholder: string) => (
        <form onSubmit={handleSearch} role="search" className="min-w-0 flex-1">
            <div className="relative" data-tv-section="search-input">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={placeholder}
                    aria-label={t("Search")}
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="h-11 w-full rounded-pill border border-hairline bg-white/[0.05] pl-11 pr-4 text-sm text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] hover:bg-white/[0.07] focus:border-[var(--brand-ring)] focus:bg-white/[0.07] [&::-webkit-search-cancel-button]:hidden"
                />
            </div>
        </form>
    );

    if (isMobileOrTablet) {
        return (
            <header
                className="fixed left-0 right-0 top-0 z-(--z-header) flex items-center gap-1.5 normal-case border-b border-hairline bg-[var(--surface-glass)] px-3 backdrop-blur-xl"
                style={{
                    height: "calc(var(--topbar-h) + var(--standalone-safe-area-top, 0px))",
                    paddingTop: "var(--standalone-safe-area-top, 0px)",
                }}
            >
                <IconButton
                    label={t("Open menu")}
                    variant="surface"
                    icon={<Menu className="h-5 w-5" aria-hidden="true" />}
                    onClick={() => window.dispatchEvent(new CustomEvent("toggle-mobile-menu"))}
                />
                {searchField(t("Search..."))}
                {/* Command palette slot (mobile): features/command-palette opens on this event. */}
                <IconButton
                    label={t("Search or jump to…")}
                    icon={<Command className="h-[18px] w-[18px]" aria-hidden="true" />}
                    onClick={openPaletteOrSearch}
                    data-command-palette-trigger
                />
                <CastButton placement="below" className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]" />
                <IconButton
                    label={t("Notifications")}
                    aria-expanded={isActivityPanelOpen}
                    aria-controls="activity-panel-mobile"
                    icon={<Bell className="h-5 w-5" aria-hidden="true" />}
                    onClick={() => window.dispatchEvent(new CustomEvent("toggle-activity-panel"))}
                />
            </header>
        );
    }

    const syncLabel = isPolling
        ? t("Library scan in progress")
        : hasActiveDownloads
            ? `${downloadStatus.activeDownloads.length} ${t("downloads in progress")}`
            : hasPendingUploads
                ? `${pendingDownloads.length} ${t("downloads starting")}`
                : t("Sync library");

    return (
        <header
            className="flex shrink-0 items-center gap-4 px-6 normal-case pwa-titlebar-drag lg:px-8"
            style={{ height: "var(--utility-bar-h)" }}
        >
            <div className="w-full max-w-md">{searchField(t("What do you want to play?"))}</div>

            <div className="ml-auto flex items-center gap-1" data-utility-cluster>
                <button
                    type="button"
                    onClick={openWhatsNew}
                    aria-label={`${t("What’s new in")} v${APP_VERSION}`}
                    title={`${t("What’s new in")} v${APP_VERSION}`}
                    className="mr-1 inline-flex h-8 items-center rounded-pill border border-hairline bg-white/[0.04] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:text-brand-fg focus-visible:outline-2 focus-visible:outline-brand"
                >
                    v{APP_VERSION}
                </button>
                <div role="group" aria-label={t("Language")} className="mr-1 flex rounded-pill border border-hairline bg-white/[0.04] p-0.5">
                    {LOCALES.map((code) => (
                        <button
                            key={code}
                            type="button"
                            lang={code}
                            title={nativeLanguageName(code)}
                            aria-pressed={locale === code}
                            onClick={() => setLocale(code)}
                            className={cn(
                                "h-7 min-w-9 rounded-pill px-2 text-xs font-bold uppercase transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                                locale === code ? "bg-brand-tint text-brand-fg" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                            )}
                        >
                            {code}
                        </button>
                    ))}
                </div>
                <IconButton
                    label={syncLabel}
                    onClick={handleSync}
                    disabled={isPolling}
                    className={cn(hasActiveDownloads && "text-brand-fg")}
                    icon={<RefreshCw className={cn("h-[18px] w-[18px]", (isPolling || hasActiveDownloads) && "motion-safe:animate-spin")} aria-hidden="true" />}
                />
                <ActivityPanelToggle />
            </div>
        </header>
    );
}
