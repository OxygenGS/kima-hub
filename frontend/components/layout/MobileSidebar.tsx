"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Settings, RefreshCw, LogOut, X, Sparkles, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { notify } from "@/lib/notify";
import { KimaMark } from "@/components/ui/KimaMark";
import { useBranding } from "@/lib/branding-context";
import { APP_VERSION } from "@/lib/version";
import { openWhatsNew } from "@/components/whats-new/WhatsNewGate";
import { useLanguage } from "@/lib/i18n/language-context";
import { useUiPreferences } from "@/lib/ui-preferences";
import { useNavExpansion } from "@/lib/nav-expansion";
import { NAV_AREAS, isNavigationActive, visibleChildren } from "@/lib/navigation";
import { LOCALES, nativeLanguageName } from "@/lib/i18n/locales";
import { useDialog } from "@/hooks/useDialog";
import { NavIcon } from "./NavIcon";

interface MobileSidebarProps {
    isOpen: boolean;
    onClose: () => void;
    audiobookshelfEnabled?: boolean;
}


/**
 * The phone "menu" drawer: every secondary destination grouped under its
 * area (the tab bar holds the four areas), plus sync, settings, language,
 * What's new and sign-out. Each group opens and closes with a chevron; groups
 * start open here (this drawer is where the sub-pages live on a phone) and a
 * choice made with the chevron is remembered in this browser, shared with the
 * desktop sidebar.
 */
export function MobileSidebar({ isOpen, onClose, audiobookshelfEnabled = false }: MobileSidebarProps) {
    const pathname = usePathname();
    const { t, locale, setLocale } = useLanguage();
    const { branding } = useBranding();
    const { hideBrowse } = useUiPreferences();
    const { isExpanded, setExpanded } = useNavExpansion();
    const { logout } = useAuth();
    const [isSyncing, setIsSyncing] = useState(false);
    const isFirstRender = useRef(true);
    const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialog(dialogRef, isOpen, onClose);

    // Close on route change (skip initial mount)
    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }
        onClose();
    }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        return () => {
            if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
        };
    }, []);

    const handleSync = async () => {
        if (isSyncing) return;

        try {
            setIsSyncing(true);
            await api.scanLibrary();
            onClose();
        } catch {
            notify.error(t("Could not start the library scan"));
        } finally {
            syncTimeoutRef.current = setTimeout(() => setIsSyncing(false), 2000);
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
            onClose();
        } catch {
            notify.error(t("Failed to logout"));
        }
    };

    if (!isOpen) return null;

    const rowClass = (active: boolean) => cn(
        "flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-brand",
        active ? "bg-brand-tint text-brand-fg" : "text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]",
    );
    const visibility = { audiobookshelfEnabled, hideBrowse };
    const settingsActive = pathname === "/settings";

    return (
        <>
            <div
                className="fixed inset-0 z-(--z-drawer-backdrop) bg-black/60 transition-opacity duration-200"
                onClick={onClose}
                aria-hidden="true"
            />

            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label={t("Mobile menu")}
                className="fixed inset-y-0 left-0 z-(--z-drawer) flex w-[300px] max-w-[86vw] flex-col overflow-hidden border-r border-hairline bg-surface-0 normal-case"
                style={{ paddingTop: "var(--standalone-safe-area-top, 0px)" }}
            >
                <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
                    <Link href="/" className="flex min-w-0 items-center gap-3 rounded-control" onClick={onClose}>
                        <KimaMark size={32} />
                        <span className="truncate text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                            {branding.name}
                        </span>
                    </Link>
                    <button
                        type="button"
                        onClick={onClose}
                        className="grid h-11 w-11 place-items-center rounded-control text-[var(--text-muted)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
                        aria-label={t("Close menu")}
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t("Mobile menu")}>
                    {NAV_AREAS.map((area) => {
                        const children = visibleChildren(area, visibility);
                        if (children.length === 0) return null;
                        const open = isExpanded(area.id, true);
                        const childListId = `mobile-nav-children-${area.id}`;
                        return (
                            <div key={area.id} className="mb-4">
                                <div className="flex items-center">
                                    <Link
                                        href={area.href}
                                        className="flex min-h-11 flex-1 items-center rounded-control px-3 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand"
                                    >
                                        {t(area.label)}
                                    </Link>
                                    <button
                                        type="button"
                                        aria-expanded={open}
                                        aria-controls={childListId}
                                        aria-label={area.toggleLabels ? t(open ? area.toggleLabels.hide : area.toggleLabels.show) : t(area.label)}
                                        onClick={() => setExpanded(area.id, !open)}
                                        data-nav-toggle={area.id}
                                        className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-[var(--text-muted)] transition-colors hover:bg-white/5 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand"
                                    >
                                        <ChevronRight
                                            className={cn("h-4 w-4 motion-safe:transition-transform motion-safe:duration-200", open && "rotate-90")}
                                            aria-hidden="true"
                                        />
                                    </button>
                                </div>
                                {open && (
                                    <ul id={childListId} className="space-y-0.5">
                                        {children.map((child) => {
                                            const active = isNavigationActive(pathname, child.href);
                                            return (
                                                <li key={child.href}>
                                                    <Link href={child.href} aria-current={active ? "page" : undefined} className={rowClass(active)}>
                                                        <NavIcon name={child.icon} className="h-5 w-5 shrink-0" />
                                                        <span>{t(child.label)}</span>
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        );
                    })}

                    <div className="border-t border-hairline pt-4">
                        <button
                            type="button"
                            onClick={handleSync}
                            disabled={isSyncing}
                            className={cn(rowClass(false), "w-full text-left", isSyncing && "text-brand-fg")}
                        >
                            <RefreshCw className={cn("h-5 w-5", isSyncing && "motion-safe:animate-spin")} aria-hidden="true" />
                            <span>{isSyncing ? t("Syncing...") : t("Sync Library")}</span>
                        </button>
                        <div role="group" aria-label={t("Language")} className="mt-2 flex flex-wrap items-center gap-2 px-3">
                            <span className="flex-1 text-sm font-semibold text-[var(--text-secondary)]">{t("Language")}</span>
                            {LOCALES.map((code) => (
                                <button
                                    key={code}
                                    type="button"
                                    lang={code}
                                    title={nativeLanguageName(code)}
                                    aria-pressed={locale === code}
                                    onClick={() => setLocale(code)}
                                    className={cn(
                                        "h-11 min-w-11 rounded-pill px-3 text-xs font-bold uppercase transition-colors",
                                        locale === code ? "bg-brand-tint text-brand-fg" : "bg-white/[0.05] text-[var(--text-muted)]",
                                    )}
                                >
                                    {code}
                                </button>
                            ))}
                        </div>
                    </div>
                </nav>

                <div className="border-t border-hairline p-3" style={{ paddingBottom: "calc(0.75rem + var(--standalone-safe-area-bottom, 0px))" }}>
                    <Link href="/settings" aria-current={settingsActive ? "page" : undefined} className={rowClass(settingsActive)}>
                        <Settings className="h-5 w-5" aria-hidden="true" />
                        <span>{t("Settings")}</span>
                    </Link>
                    <button
                        type="button"
                        onClick={() => {
                            onClose();
                            openWhatsNew();
                        }}
                        className={cn(rowClass(false), "w-full text-left font-medium")}
                    >
                        <Sparkles className="h-5 w-5" aria-hidden="true" />
                        <span>
                            {t("What's new in")} <span className="text-brand-fg">v{APP_VERSION}</span>
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-sm font-semibold text-danger-light transition-colors duration-200 hover:bg-danger/10"
                    >
                        <LogOut className="h-5 w-5" aria-hidden="true" />
                        <span>{t("Logout")}</span>
                    </button>
                </div>
            </div>
        </>
    );
}
