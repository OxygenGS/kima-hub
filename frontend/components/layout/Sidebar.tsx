"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { ChevronRight, ListMusic, LogOut, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/useQueries";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { notify } from "@/lib/notify";
import { useFeatures } from "@/lib/features-context";
import { useBranding } from "@/lib/branding-context";
import { useLayoutPreferences } from "@/lib/layout-preferences";
import { openPaletteOrSearch } from "@/lib/command-palette-trigger";
import { MobileSidebar } from "./MobileSidebar";
import { DesktopNavigation } from "./DesktopNavigation";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { KimaMark } from "@/components/ui/KimaMark";
import { useLanguage } from "@/lib/i18n/language-context";

interface Playlist {
    id: string;
    name: string;
    trackCount: number;
    isHidden?: boolean;
    isOwner?: boolean;
    isSmart?: boolean;
    user?: { username: string };
}

const noopSubscribe = () => () => {};
const shortcutLabel = () => (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");
const serverShortcutLabel = () => "⌘K";

export function Sidebar() {
    const pathname = usePathname();
    const { t } = useLanguage();
    const router = useRouter();
    const queryClient = useQueryClient();
    const { isAuthenticated, user, logout } = useAuth();
    const { audiobookshelfEnabled } = useFeatures();
    const { branding } = useBranding();
    const { sidebarCollapsed: collapsed, setSidebarCollapsed } = useLayoutPreferences();
    const shortcut = useSyncExternalStore(noopSubscribe, shortcutLabel, serverShortcutLabel);
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const isMobileOrTablet = isMobile || isTablet;
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
    const [newPlaylistName, setNewPlaylistName] = useState("");
    const [isCreating, setIsCreating] = useState(false);
    const createPopoverRef = useRef<HTMLDivElement>(null);

    const { data: playlists = [], isLoading: isLoadingPlaylists } = useQuery<Playlist[]>({
        queryKey: ["playlists"],
        queryFn: () => api.getPlaylists(),
        enabled: isAuthenticated,
    });
    // The legacy list does not flag smart playlists; the same list without
    // them does (same order and page), so the difference is the smart ones.
    const { data: regularPlaylists } = useQuery<Playlist[]>({
        queryKey: ["playlists", "regular"],
        queryFn: () => api.getPlaylists({ excludeSmart: true }),
        enabled: isAuthenticated && !collapsed,
    });

    // Navigating closes the mobile menu and the create-playlist form.
    const [lastPathname, setLastPathname] = useState(pathname);
    if (pathname !== lastPathname) {
        setLastPathname(pathname);
        setIsMobileMenuOpen(false);
        setShowCreatePlaylist(false);
        setNewPlaylistName("");
    }

    useEffect(() => {
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === "Escape") setIsMobileMenuOpen(false);
        };
        if (isMobileMenuOpen) {
            document.addEventListener("keydown", handleEscape);
            document.body.style.overflow = "hidden";
        }
        return () => {
            document.removeEventListener("keydown", handleEscape);
            document.body.style.overflow = "unset";
        };
    }, [isMobileMenuOpen]);

    useEffect(() => {
        const handleToggle = () => setIsMobileMenuOpen(true);
        window.addEventListener("toggle-mobile-menu", handleToggle);
        return () => window.removeEventListener("toggle-mobile-menu", handleToggle);
    }, []);

    useEffect(() => {
        if (!showCreatePlaylist) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (createPopoverRef.current && !createPopoverRef.current.contains(e.target as Node)) {
                setShowCreatePlaylist(false);
                setNewPlaylistName("");
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [showCreatePlaylist]);

    const handleCreatePlaylist = async () => {
        const name = newPlaylistName.trim();
        if (!name || isCreating) return;
        try {
            setIsCreating(true);
            const result = await api.createPlaylist(name);
            await queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
            setShowCreatePlaylist(false);
            setNewPlaylistName("");
            router.push(`/playlist/${result.id}`);
        } catch {
            notify.error(t("Failed to create playlist"));
        } finally {
            setIsCreating(false);
        }
    };

    const handleLogout = async () => {
        try {
            await logout?.();
        } catch {
            notify.error(t("Failed to logout"));
        }
    };

    if (pathname === "/login") return null;
    if (isMobileOrTablet) {
        return <MobileSidebar isOpen={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} audiobookshelfEnabled={!!audiobookshelfEnabled} />;
    }

    const visiblePlaylists = playlists.filter((playlist) => !playlist.isHidden);
    const regularIds = regularPlaylists ? new Set(regularPlaylists.map((playlist) => playlist.id)) : null;
    const isSmart = (playlist: Playlist) => playlist.isSmart === true || (regularIds !== null && !regularIds.has(playlist.id));
    const settingsActive = pathname === "/settings" || pathname.startsWith("/settings/");
    const searchLabel = t("Search or jump to…");
    const searchText = t("Search...");

    return (
        <aside
            data-sidebar
            data-collapsed={collapsed || undefined}
            aria-label={t("Sidebar")}
            className={cn(
                "relative z-(--z-raised) flex h-full shrink-0 flex-col gap-5 overflow-hidden border-r border-hairline bg-surface-1/60 py-5 normal-case",
                "motion-safe:transition-[width] motion-safe:duration-200",
                collapsed ? "w-(--sidebar-rail-w) px-3" : "w-(--sidebar-w) px-4",
            )}
        >
            <div className={cn("flex items-center gap-2", collapsed ? "flex-col" : "pl-2")}>
                <Link
                    href="/"
                    prefetch={false}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control focus-visible:outline-2 focus-visible:outline-brand"
                    aria-label={collapsed ? branding.name : undefined}
                >
                    <KimaMark size={collapsed ? 36 : 32} />
                    {!collapsed && (
                        <span className="truncate text-xl font-extrabold tracking-tight text-[var(--text-primary)]">{branding.name}</span>
                    )}
                </Link>
                <IconButton
                    label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
                    aria-expanded={!collapsed}
                    icon={collapsed ? <PanelLeftOpen className="h-5 w-5" aria-hidden="true" /> : <PanelLeftClose className="h-5 w-5" aria-hidden="true" />}
                    onClick={() => setSidebarCollapsed(!collapsed)}
                    data-sidebar-toggle
                />
            </div>

            {/* Command palette slot: features/command-palette opens on this event.
                Until a palette handles it, the button focuses the search field. */}
            {collapsed ? (
                <IconButton
                    label={searchLabel}
                    variant="surface"
                    className="mx-auto"
                    icon={<Search className="h-5 w-5" aria-hidden="true" />}
                    onClick={openPaletteOrSearch}
                    data-command-palette-trigger
                />
            ) : (
                <button
                    type="button"
                    onClick={openPaletteOrSearch}
                    data-command-palette-trigger
                    aria-keyshortcuts="Meta+K Control+K"
                    className="flex h-11 items-center gap-2.5 rounded-control border border-hairline bg-white/[0.05] px-3 text-left text-sm text-[var(--text-secondary)] transition-colors hover:bg-white/[0.08] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand"
                >
                    <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="flex-1 truncate" aria-hidden="true">{searchText}</span>
                    <span className="sr-only">{searchLabel}</span>
                    <kbd className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-sans text-xs text-[var(--text-muted)]">{shortcut}</kbd>
                </button>
            )}

            <div className="min-h-0 shrink overflow-y-auto">
                <DesktopNavigation pathname={pathname} audiobookshelfEnabled={!!audiobookshelfEnabled} collapsed={collapsed} />
            </div>

            {collapsed ? (
                <Link
                    href="/playlists"
                    prefetch={false}
                    aria-label={t("Playlists")}
                    title={t("Playlists")}
                    className="mx-auto grid h-12 w-12 place-items-center rounded-[14px] text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand"
                >
                    <ListMusic className="h-5 w-5" aria-hidden="true" />
                </Link>
            ) : (
                <section ref={createPopoverRef} aria-labelledby="sidebar-playlists" className="flex min-h-28 flex-1 flex-col overflow-hidden">
                    <div className="mb-1 flex items-center gap-1">
                        {/* The heading itself opens the playlists page, so no separate "All playlists" link is needed. */}
                        <h2 id="sidebar-playlists" className="min-w-0 flex-1">
                            <Link
                                href="/playlists"
                                prefetch={false}
                                title={t("All playlists")}
                                className="group inline-flex min-h-9 max-w-full items-center gap-0.5 rounded-md px-2 text-xs font-bold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand"
                            >
                                <span className="truncate">{t("Playlists")}</span>
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                            </Link>
                        </h2>
                        <IconButton
                            label={t("Create playlist")}
                            aria-expanded={showCreatePlaylist}
                            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => { setShowCreatePlaylist((open) => !open); setNewPlaylistName(""); }}
                        />
                    </div>
                    <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
                        {showCreatePlaylist && (
                            <div className="relative mb-3 rounded-control border border-hairline bg-surface-2 p-3">
                                <input
                                    type="text"
                                    value={newPlaylistName}
                                    onChange={(e) => setNewPlaylistName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") handleCreatePlaylist();
                                        if (e.key === "Escape") { setShowCreatePlaylist(false); setNewPlaylistName(""); }
                                    }}
                                    placeholder={t("Playlist name")}
                                    aria-label={t("Playlist name")}
                                    autoFocus
                                    className="w-full rounded-lg border border-hairline bg-surface-0 px-2.5 py-2 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--brand-ring)]"
                                />
                                <Button variant="primary" size="sm" onClick={handleCreatePlaylist} disabled={!newPlaylistName.trim() || isCreating} className="mt-2 w-full">
                                    {isCreating ? t("Creating...") : t("Create")}
                                </Button>
                            </div>
                        )}
                        {isLoadingPlaylists ? (
                            Array.from({ length: 3 }, (_, index) => (
                                <div key={index} className="h-11 rounded-[10px] bg-white/5 motion-safe:animate-pulse" aria-hidden="true" />
                            ))
                        ) : visiblePlaylists.length > 0 ? visiblePlaylists.map((playlist) => {
                            const isActive = pathname === `/playlist/${playlist.id}`;
                            const isShared = playlist.isOwner === false;
                            return (
                                <Link
                                    key={playlist.id}
                                    href={`/playlist/${playlist.id}`}
                                    prefetch={false}
                                    aria-current={isActive ? "page" : undefined}
                                    className={cn(
                                        "flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                                        isActive ? "bg-brand-tint text-brand-fg" : "text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]",
                                    )}
                                >
                                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-3">
                                        {isSmart(playlist) ? <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> : <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[13px] font-semibold" title={playlist.name}>{playlist.name}</span>
                                        <span className="mt-0.5 block truncate text-micro text-[var(--text-muted)]">
                                            {playlist.trackCount} {t(playlist.trackCount === 1 ? "track" : "tracks")}
                                            {isShared && ` / ${playlist.user?.username || t("Shared")}`}
                                        </span>
                                    </span>
                                    {isSmart(playlist) && (
                                        <span className="shrink-0 text-[10px] font-bold text-brand-fg">{t("Smart")}</span>
                                    )}
                                </Link>
                            );
                        }) : (
                            <p className="px-2 py-4 text-xs leading-relaxed text-[var(--text-muted)]">
                                {t("Make your first playlist with the plus button.")}
                            </p>
                        )}
                    </div>
                </section>
            )}

            <div className={cn("mt-auto flex flex-col gap-1 border-t border-hairline pt-3", collapsed && "items-center")}>
                <Link
                    href="/settings"
                    prefetch={false}
                    aria-current={settingsActive ? "page" : undefined}
                    aria-label={collapsed ? t("Settings") : undefined}
                    title={collapsed ? t("Settings") : undefined}
                    className={cn(
                        "flex items-center gap-3 rounded-control text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                        collapsed ? "h-12 w-12 justify-center" : "h-11 px-3",
                        settingsActive ? "bg-brand-tint text-brand-fg" : "text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]",
                    )}
                >
                    <Settings className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {!collapsed && t("Settings")}
                </Link>
                {user && (
                    <div className={cn("flex items-center gap-2.5", collapsed ? "flex-col" : "pl-3")}>
                        <span
                            aria-hidden="true"
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-3 text-[13px] font-bold uppercase text-[var(--text-primary)]"
                        >
                            {user.username.slice(0, 1)}
                        </span>
                        {!collapsed && (
                            <span className="min-w-0 flex-1 leading-tight">
                                <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)] normal-case">{user.username}</span>
                                <span className="block text-micro text-[var(--text-muted)]">{t(user.role === "admin" ? "Administrator" : "User")}</span>
                            </span>
                        )}
                        <IconButton label={t("Logout")} icon={<LogOut className="h-[18px] w-[18px]" aria-hidden="true" />} onClick={handleLogout} />
                    </div>
                )}
            </div>
        </aside>
    );
}
