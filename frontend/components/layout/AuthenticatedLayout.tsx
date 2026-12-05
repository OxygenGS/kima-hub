"use client";

import { useAuth } from "@/lib/auth-context";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TVLayout } from "./TVLayout";
import { BottomNavigation } from "./BottomNavigation";
import { UniversalPlayer } from "../player/UniversalPlayer";
import { MediaControlsHandler } from "../player/MediaControlsHandler";
import { WhatsNewGate } from "@/components/whats-new/WhatsNewGate";
import { CommandPaletteHost } from "@/components/command-palette/CommandPaletteHost";
import { PlayerModeWrapper } from "../player/PlayerModeWrapper";
import { ActivityPanel } from "./ActivityPanel";
import { UnifiedPanel } from "./UnifiedPanel";
import { NowPlayingGlow } from "./NowPlayingGlow";
import { GradientSpinner } from "../ui/GradientSpinner";
import { ReactNode } from "react";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { useIsTV } from "@/lib/tv-utils";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { useActivityPanel, type ActivityPanelTab } from "@/hooks/useActivityPanel";

// Paths that render without the sidebar, top bar and player. Not the same list
// as auth-context's (no login) or ConditionalAudioProvider's (no audio): /share
// needs audio but no chrome.
const publicPaths = ["/login", "/onboarding", "/sync", "/share", "/party"];

export function AuthenticatedLayout({ children }: { children: ReactNode }) {
    const { locale } = useLanguage();
    const t = (label: string) => translate(locale, label);
    const { isAuthenticated, isLoading } = useAuth();
    const pathname = usePathname();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const isTV = useIsTV();
    const isMobileOrTablet = isMobile || isTablet;
    const activityPanel = useActivityPanel();
    const { toggle, open, close, setActiveTab } = activityPanel;

    useEffect(() => {
        const handleToggle = () => toggle();
        const handleOpen = () => open();
        const handleClose = () => close();
        const handleSetTab = (
            e: CustomEvent<{ tab: ActivityPanelTab }>
        ) => {
            setActiveTab(e.detail.tab);
        };
        window.addEventListener("toggle-activity-panel", handleToggle);
        window.addEventListener("open-activity-panel", handleOpen);
        window.addEventListener("close-activity-panel", handleClose);
        window.addEventListener(
            "set-activity-panel-tab",
            handleSetTab as EventListener
        );

        return () => {
            window.removeEventListener("toggle-activity-panel", handleToggle);
            window.removeEventListener("open-activity-panel", handleOpen);
            window.removeEventListener("close-activity-panel", handleClose);
            window.removeEventListener(
                "set-activity-panel-tab",
                handleSetTab as EventListener
            );
        };
    }, [toggle, open, close, setActiveTab]);

    // On a phone or tablet the activity panel is a full-screen overlay: it
    // closes when the page changes (a notification's "View" link), and an open
    // state remembered from the docked desktop panel does not reopen it.
    useEffect(() => {
        if (isMobileOrTablet) close();
    }, [isMobileOrTablet, pathname, close]);

    const isPublicPage = publicPaths.some(
        (p) => pathname === p || pathname.startsWith(p + "/")
    );

    // Show loading state only on protected pages
    if (!isPublicPage && isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
                <div className="flex flex-col items-center gap-4">
                    <GradientSpinner size="lg" />
                    <p className="text-[var(--text-secondary)] text-sm">{t("Loading...")}</p>
                </div>
            </div>
        );
    }

    // Public pages render without the sidebar, player and top bar
    if (isPublicPage) {
        return <>{children}</>;
    }

    // On protected pages, show appropriate layout based on device
    if (isAuthenticated) {
        // Android TV Layout - Optimized for 10-foot UI
        if (isTV) {
            return (
                <PlayerModeWrapper>
                    <a
                        href="#main-content"
                        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-(--z-panel) focus:px-4 focus:py-2 focus:bg-white focus:text-black focus:rounded-lg focus:font-medium"
                    >
                        {t("Skip to main content")}
                    </a>
                    <MediaControlsHandler />
                    <WhatsNewGate />
                    <TVLayout>{children}</TVLayout>
                </PlayerModeWrapper>
            );
        }

        if (isMobileOrTablet) {
            return (
                <PlayerModeWrapper>
                    <a
                        href="#main-content"
                        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-(--z-panel) focus:px-4 focus:py-2 focus:bg-white focus:text-black focus:rounded-lg focus:font-medium"
                    >
                        {t("Skip to main content")}
                    </a>
                    <div className="relative h-screen bg-surface-0 overflow-clip flex flex-col">
                        <NowPlayingGlow at="70% 0%" />
                        <MediaControlsHandler />
                    <WhatsNewGate />
                        <CommandPaletteHost />
                        <TopBar />

                        {/* Sidebar - renders MobileSidebar for hamburger menu */}
                        <Sidebar />

                        {/* Activity Panel - for mobile notifications (rendered as overlay) */}
                        <ActivityPanel
                            isOpen={activityPanel.isOpen}
                            onToggle={activityPanel.toggle}
                            activeTab={activityPanel.activeTab}
                            onTabChange={activityPanel.setActiveTab}
                        />

                        <main
                            id="main-content"
                            tabIndex={-1}
                            className="relative flex-1 overflow-y-auto focus:outline-none"
                            style={{
                                marginTop: "calc(var(--topbar-h) + var(--standalone-safe-area-top, 0px))",
                                marginBottom: "calc(var(--nav-h) + var(--standalone-safe-area-bottom, 0px))",
                            }}
                        >
                            <div className="relative h-full">{children}</div>
                        </main>

                        {/* Mini Player - fixed, positioned above bottom nav */}
                        <UniversalPlayer />

                        {/* Bottom Navigation - fixed at bottom */}
                        <BottomNavigation />
                    </div>
                </PlayerModeWrapper>
            );
        }

        return (
            <PlayerModeWrapper>
                <a
                    href="#main-content"
                    className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-(--z-panel) focus:px-4 focus:py-2 focus:bg-white focus:text-black focus:rounded-lg focus:font-medium"
                >
                    {t("Skip to main content")}
                </a>
                {/* Sidebar on the left at full height; the right column holds the
                    utility bar, the page, the activity panel and the player dock. */}
                <div
                    className="h-screen bg-surface-0 overflow-clip flex"
                    style={{ paddingTop: "var(--titlebar-height, 0px)" }}
                >
                    <MediaControlsHandler />
                    <WhatsNewGate />
                    <CommandPaletteHost />
                    <Sidebar />
                    <div className="relative flex min-w-0 flex-1 flex-col">
                        {pathname !== "/vibe" && <NowPlayingGlow />}
                        <div className="relative z-(--z-raised)">
                            <TopBar />
                        </div>
                        <div className="relative flex min-h-0 flex-1 gap-2 pr-2">
                            <main
                                id="main-content"
                                tabIndex={-1}
                                className="relative flex-1 overflow-y-auto focus:outline-none"
                            >
                                {children}
                            </main>
                            <UnifiedPanel
                                isOpen={activityPanel.isOpen}
                                onToggle={activityPanel.toggle}
                            />
                        </div>
                        {/* Above the activity panel, so the dock's popovers (Sound Lab, cast menu) open over it. */}
                        <div className="relative z-(--z-player)">
                            <UniversalPlayer />
                        </div>
                    </div>
                </div>
            </PlayerModeWrapper>
        );
    }

    // If not authenticated on a protected page, auth context will redirect
    return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
            <div className="flex flex-col items-center gap-4">
                <GradientSpinner size="lg" />
                <p className="text-[var(--text-secondary)] text-sm">{t("Redirecting...")}</p>
            </div>
        </div>
    );
}
