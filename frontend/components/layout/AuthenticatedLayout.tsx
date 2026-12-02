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
import { GalaxyBackground } from "../ui/GalaxyBackground";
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
                    <div className="h-screen bg-[var(--bg-primary)] overflow-hidden flex flex-col">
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

                        {/* Main content area with rounded corners */}
                        <main
                            id="main-content"
                            tabIndex={-1}
                            className="flex-1 bg-gradient-to-b from-[var(--bg-hover)] via-[var(--bg-primary)] to-[var(--bg-primary)] mx-2 mb-2 rounded-lg overflow-y-auto relative focus:outline-none"
                            style={{
                                marginTop: "calc(var(--topbar-h) + var(--standalone-safe-area-top, 0px))",
                                marginBottom: "calc(var(--nav-h) + var(--standalone-safe-area-bottom, 0px))",
                            }}
                        >
                            <GalaxyBackground />
                            <div className="h-full">{children}</div>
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
                <div
                    className="h-screen bg-[var(--bg-primary)] overflow-hidden flex flex-col"
                    style={{ paddingTop: "calc(64px + var(--titlebar-height, 0px))" }}
                >
                    <MediaControlsHandler />
                    <WhatsNewGate />
                    <CommandPaletteHost />
                    <TopBar />
                    <div className="flex-1 flex gap-2 p-2 pt-0 overflow-hidden">
                        <Sidebar />
                        <main
                            id="main-content"
                            tabIndex={-1}
                            className="flex-1 bg-gradient-to-b from-[var(--bg-hover)] via-[var(--bg-primary)] to-[var(--bg-primary)] rounded-lg overflow-y-auto relative focus:outline-none"
                        >
                            {pathname !== "/vibe" && <GalaxyBackground />}
                            {children}
                        </main>
                        <UnifiedPanel
                            isOpen={activityPanel.isOpen}
                            onToggle={activityPanel.toggle}
                        />
                    </div>
                    <UniversalPlayer />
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
