"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { NAV_AREAS, activeAreaFor } from "@/lib/navigation";
import { NavIcon } from "./NavIcon";

/**
 * Phone and tablet tab bar: the same four areas as the desktop sidebar.
 * Secondary destinations sit on the Library and Discover hubs and in the
 * menu drawer. Every tab is at least 44px square; the bar clears the home
 * indicator in the installed app.
 */
export function BottomNavigation() {
    const pathname = usePathname();
    const { t } = useLanguage();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    const active = activeAreaFor(pathname);

    if (!isMobile && !isTablet) return null;

    return (
        <nav
            className="fixed bottom-0 left-0 right-0 z-(--z-nav) border-t border-hairline bg-[var(--surface-glass)] backdrop-blur-xl normal-case"
            aria-label={t("Main navigation")}
            style={{ paddingBottom: "var(--standalone-safe-area-bottom, 0px)" }}
        >
            <ul className="grid grid-cols-4" style={{ height: "var(--nav-h)" }}>
                {NAV_AREAS.map((area) => {
                    const isActive = active === area.id;
                    // "page" only on the area's own page; "true" inside it (an album under Library).
                    const current = isActive ? (pathname === area.href ? "page" : "true") : undefined;
                    return (
                        <li key={area.id} className="flex">
                            <Link
                                href={area.href}
                                prefetch={false}
                                aria-current={current}
                                className={cn(
                                    "flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-micro font-bold transition-colors",
                                    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
                                    "landscape-short:flex-row landscape-short:gap-2",
                                    isActive ? "text-brand-fg" : "text-[var(--text-muted)] active:text-[var(--text-primary)]",
                                )}
                            >
                                <span
                                    className={cn(
                                        "grid h-[30px] w-11 place-items-center rounded-pill transition-colors landscape-short:h-7",
                                        isActive && "bg-brand-tint",
                                    )}
                                >
                                    <NavIcon name={area.icon} className="h-5 w-5" strokeWidth={isActive ? 2.3 : 1.9} />
                                </span>
                                <span>{t(area.label)}</span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
