"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";
import { useUiPreferences } from "@/lib/ui-preferences";
import { useNavExpansion } from "@/lib/nav-expansion";
import { NAV_AREAS, areaCurrent, isNavigationActive, visibleChildren } from "@/lib/navigation";
import { NavIcon } from "./NavIcon";
import styles from "./DesktopNavigation.module.css";

export { isNavigationActive };

/**
 * The four primary areas. Areas with secondary destinations (Library:
 * playlists, queue, podcasts...; Discover: Flow, Vibe, Radio...) carry a
 * chevron that opens and closes them without leaving the page. The active
 * area starts open; a choice made with the chevron is remembered in this
 * browser. In the collapsed rail only the area icons show.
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
    const { isExpanded, setExpanded } = useNavExpansion();

    return (
        <nav className={styles.navigation} aria-label={t("Main navigation")} data-collapsed={collapsed || undefined}>
            <ul className={styles.list}>
                {NAV_AREAS.map((area) => {
                    const current = areaCurrent(area, pathname, visibility);
                    const children = collapsed ? [] : visibleChildren(area, visibility);
                    const expandable = children.length > 0;
                    const open = expandable && isExpanded(area.id, current !== undefined);
                    const label = t(area.label);
                    const childListId = `nav-children-${area.id}`;
                    return (
                        <li key={area.id} className={styles.item}>
                            <Link
                                href={area.href}
                                prefetch={false}
                                aria-current={current}
                                aria-label={collapsed ? label : undefined}
                                title={collapsed ? label : undefined}
                                className={styles.link}
                                data-area={area.id}
                                data-expandable={expandable || undefined}
                            >
                                <NavIcon name={area.icon} className={styles.icon} size={20} strokeWidth={1.9} />
                                <span className={styles.label}>{label}</span>
                                {area.id === "studio" && !collapsed && current === undefined && (
                                    <span className={styles.badge}>{t("New")}</span>
                                )}
                            </Link>
                            {expandable && (
                                <button
                                    type="button"
                                    className={styles.chevron}
                                    aria-expanded={open}
                                    aria-controls={childListId}
                                    aria-label={area.toggleLabels ? t(open ? area.toggleLabels.hide : area.toggleLabels.show) : label}
                                    onClick={() => setExpanded(area.id, !open)}
                                    data-nav-toggle={area.id}
                                >
                                    <ChevronRight className={styles.chevronIcon} size={16} strokeWidth={2.2} aria-hidden="true" />
                                </button>
                            )}
                            {open && (
                                <ul id={childListId} className={styles.children} aria-label={label}>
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
