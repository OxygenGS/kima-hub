"use client";

import { useId, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Surface } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { SettingsSidebar, settingsNavRowClass } from "./SettingsSidebar";
import {
    SETTINGS_COPY_KEYS,
    SETTINGS_GROUPS,
    visibleSettingsItems,
    type SettingsItem,
} from "./SettingsNavigation";
import { settingsFieldClass } from "./fieldStyles";

interface SettingsLayoutProps {
    children: ReactNode;
    footer?: ReactNode;
    sidebarItems: SettingsItem[];
    isAdmin: boolean;
    activeSection: string;
    onSectionChange: (section: string) => void;
}

/**
 * Settings in the redesign's language (the Studio page is the reference):
 * a brand eyebrow, a big title and one line of intro; a section list styled
 * like the main sidebar on desktop and a single picker on phones; an overview
 * of tiles per group. Sections stay mounted while hidden so drafts survive.
 */
export function SettingsLayout({
    children,
    footer,
    sidebarItems,
    isAdmin,
    activeSection,
    onSectionChange,
}: SettingsLayoutProps) {
    const { locale, t } = useLanguage();
    const pickerId = useId();
    const visibleItems = visibleSettingsItems(isAdmin, sidebarItems);
    const currentItem = visibleItems.find(item => item.id === activeSection);
    const currentGroup = currentItem ? SETTINGS_GROUPS.find(group => group.id === currentItem.group) : undefined;
    const groups = SETTINGS_GROUPS.map(group => ({
        ...group,
        items: visibleItems.filter(item => item.group === group.id),
    })).filter(group => group.items.length > 0);
    const isOverview = activeSection === "overview";

    return (
        <div className="page-shell min-w-0 pb-32 pt-6 normal-case sm:pt-10" data-settings-page>
            <header className="max-w-2xl">
                <p className="text-sm font-bold text-brand-fg">{t(SETTINGS_COPY_KEYS.workspace)}</p>
                <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-[44px] sm:leading-[1.05]">
                    {t("Settings")}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                    {t(SETTINGS_COPY_KEYS.intro)}
                </p>
            </header>

            <div className="mt-6 flex min-w-0 items-start gap-6 sm:mt-8 xl:gap-8">
                <SettingsSidebar
                    items={sidebarItems}
                    activeSection={activeSection}
                    onSectionClick={onSectionChange}
                    isAdmin={isAdmin}
                />

                <main id="settings-main" className="min-w-0 flex-1 scroll-mt-24">
                    {/* Phones and tablets: one picker instead of a scrolling chip row. */}
                    <div className="mb-5 lg:hidden">
                        <label htmlFor={pickerId} className="sr-only">{t(SETTINGS_COPY_KEYS.jump)}</label>
                        <div className="relative">
                            <select
                                id={pickerId}
                                value={activeSection}
                                onChange={event => onSectionChange(event.target.value)}
                                className={cn(settingsFieldClass, "h-12 cursor-pointer appearance-none bg-surface-1 pr-10 font-semibold")}
                            >
                                <option value="overview">{t(SETTINGS_COPY_KEYS.overview)}</option>
                                {groups.map(group => (
                                    <optgroup key={group.id} label={t(group.title)}>
                                        {group.items.map(item => (
                                            <option key={item.id} value={item.id}>{translate(locale, item.label)}</option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                        </div>
                    </div>

                    {isOverview ? (
                        <div>
                            <div className="mb-4">
                                <h2 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                                    {t(SETTINGS_COPY_KEYS.overviewTitle)}
                                </h2>
                                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                                    {t(SETTINGS_COPY_KEYS.overviewDescription)}
                                </p>
                            </div>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-[18px]">
                                {groups.map(group => (
                                    <OverviewTile
                                        key={group.id}
                                        group={group}
                                        items={group.items}
                                        onSectionChange={onSectionChange}
                                    />
                                ))}
                            </div>
                        </div>
                    ) : (
                        currentGroup && (
                            <p className="mb-3 flex min-w-0 items-center gap-1.5 text-xs font-bold text-[var(--text-muted)]">
                                <button
                                    type="button"
                                    onClick={() => onSectionChange("overview")}
                                    className="rounded-md hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                >
                                    {t(SETTINGS_COPY_KEYS.overview)}
                                </button>
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate text-brand-fg">{t(currentGroup.title)}</span>
                            </p>
                        )
                    )}

                    <div hidden={isOverview}>{children}</div>
                    {footer}
                </main>
            </div>
        </div>
    );
}

function OverviewTile({
    group,
    items,
    onSectionChange,
}: {
    group: (typeof SETTINGS_GROUPS)[number];
    items: SettingsItem[];
    onSectionChange: (section: string) => void;
}) {
    const { locale, t } = useLanguage();
    const headingId = useId();
    const Icon = group.icon;
    return (
        <Surface as="section" radius="tile" padding="lg" aria-labelledby={headingId} data-settings-tile={group.id} className="min-w-0">
            <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-brand-tint text-brand-fg">
                    <Icon className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h3 id={headingId} className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                        {t(group.title)}
                    </h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-secondary)]">{t(group.description)}</p>
                </div>
            </div>
            <ul className="mt-4 space-y-0.5 border-t border-hairline pt-3">
                {items.map(item => (
                    <li key={item.id}>
                        <button type="button" onClick={() => onSectionChange(item.id)} className={settingsNavRowClass(false)}>
                            <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">{translate(locale, item.label)}</span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>
        </Surface>
    );
}
