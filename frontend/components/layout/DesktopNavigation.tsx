"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n/language-context";
import { useUiPreferences } from "@/lib/ui-preferences";
import { NAV_AREAS, areaCurrent, isNavigationActive, visibleChildren } from "@/lib/navigation";
import { NavIcon } from "./NavIcon";
import styles from "./DesktopNavigation.module.css";

export { isNavigationActive };

/**
 * The four primary areas. The active area unfolds its secondary destinations
 * underneath (Library: playlists, queue, podcasts...; Discover: Flow, Vibe,
 * Radio...), so each page stays one click away without a long fixed list.
 * In the collapsed rail only the area icons show.
 */
export function DesktopNavigation({
    pathname,
    audiobookshelfEnabled,
    collapsed = false,
}: {
    pathname: string;
    audiobookshelfEnabled: boolean;
    collapsed?: boolean;
}) {
    const { t } = useLanguage();
    const { hideBrowse } = useUiPreferences();
    const visibility = { audiobookshelfEnabled, hideBrowse };

    return (
        <nav className={styles.navigation} aria-label={t("Main navigation")} data-collapsed={collapsed || undefined}>
            <ul className={styles.list}>
                {NAV_AREAS.map((area) => {
                    const current = areaCurrent(area, pathname, visibility);
                    const children = current && !collapsed ? visibleChildren(area, visibility) : [];
                    const label = t(area.label);
                    return (
                        <li key={area.id}>
                            <Link
                                href={area.href}
                                prefetch={false}
                                aria-current={current}
                                aria-label={collapsed ? label : undefined}
                                title={collapsed ? label : undefined}
                                className={styles.link}
                                data-area={area.id}
                            >
                                <NavIcon name={area.icon} className={styles.icon} size={20} strokeWidth={1.9} />
                                <span className={styles.label}>{label}</span>
                                {area.id === "studio" && !collapsed && current === undefined && (
                                    <span className={styles.badge}>{t("New")}</span>
                                )}
                            </Link>
                            {children.length > 0 && (
                                <ul className={styles.children} aria-label={label}>
                                    {children.map((child) => (
                                        <li key={child.href}>
                                            <Link
                                                href={child.href}
                                                prefetch={false}
                                                aria-current={isNavigationActive(pathname, child.href) ? "page" : undefined}
                                                className={styles.childLink}
                                            >
                                                <NavIcon name={child.icon} className={styles.childIcon} size={16} strokeWidth={1.9} />
                                                <span>{t(child.label)}</span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
