"use client";

import { useMemo, useState } from "react";
import { LayoutGrid, Search, type LucideIcon } from "lucide-react";
import { Surface } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import {
    SETTINGS_COPY_KEYS,
    SETTINGS_GROUPS,
    visibleSettingsItems,
    type SettingsItem,
} from "./SettingsNavigation";

export type SidebarItem = SettingsItem;

interface SettingsSidebarProps {
    items: SettingsItem[];
    activeSection: string;
    onSectionClick: (id: string) => void;
    isAdmin: boolean;
}

/** A row in the same language as the main sidebar: control radius, accent tint when current. */
export function settingsNavRowClass(active: boolean) {
    return cn(
        "flex min-h-10 w-full items-center gap-3 rounded-control px-3 text-left text-[13.5px] font-semibold transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        active
            ? "bg-brand-tint text-brand-fg"
            : "text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-[var(--text-primary)]",
    );
}

function NavRow({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active: boolean; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className={settingsNavRowClass(active)}>
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
        </button>
    );
}

export function SettingsSidebar({ items, activeSection, onSectionClick, isAdmin }: SettingsSidebarProps) {
    const { locale, t } = useLanguage();
    const [search, setSearch] = useState("");
    const visible = useMemo(() => visibleSettingsItems(isAdmin, items), [items, isAdmin]);
    const needle = search.trim().toLocaleLowerCase(locale);
    const matches = visible.filter(item => {
        if (!needle) return true;
        const group = SETTINGS_GROUPS.find(entry => entry.id === item.group);
        const texts = [translate(locale, item.label), group ? t(group.title) : "", group ? t(group.description) : ""];
        return texts.some(text => text.toLocaleLowerCase(locale).includes(needle));
    });

    return (
        <aside className="hidden w-[248px] shrink-0 lg:block xl:w-[264px]">
            <Surface
                radius="card"
                padding="sm"
                className="sticky top-5 max-h-[calc(100dvh-2.5rem)] overflow-y-auto overscroll-contain"
            >
                <label className="relative block">
                    <span className="sr-only">{t(SETTINGS_COPY_KEYS.search)}</span>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                    <input
                        type="search"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder={t(SETTINGS_COPY_KEYS.search)}
                        className="h-11 w-full rounded-control border border-hairline bg-white/[0.05] pl-10 pr-3 text-sm text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-secondary)] hover:bg-white/[0.08] focus:border-[var(--brand-ring)] focus:ring-2 focus:ring-[var(--brand-ring)]"
                    />
                </label>

                <nav aria-label={t(SETTINGS_COPY_KEYS.navigation)} className="mt-3">
                    <NavRow
                        icon={LayoutGrid}
                        label={t(SETTINGS_COPY_KEYS.overview)}
                        active={activeSection === "overview"}
                        onClick={() => onSectionClick("overview")}
                    />
                    {SETTINGS_GROUPS.map(group => {
                        const itemsInGroup = matches.filter(item => item.group === group.id);
                        if (itemsInGroup.length === 0) return null;
                        return (
                            <div key={group.id} className="mt-3 border-t border-hairline pt-3" role="group" aria-label={t(group.title)}>
                                <p className="px-3 pb-1.5 text-xs font-bold text-[var(--text-muted)]" aria-hidden="true">
                                    {t(group.title)}
                                </p>
                                <div className="space-y-0.5">
                                    {itemsInGroup.map(item => (
                                        <NavRow
                                            key={item.id}
                                            icon={item.icon}
                                            label={translate(locale, item.label)}
                                            active={activeSection === item.id}
                                            onClick={() => onSectionClick(item.id)}
                                        />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                    {matches.length === 0 && (
                        <p className="px-3 py-5 text-center text-xs text-[var(--text-muted)]" role="status">
                            {t(SETTINGS_COPY_KEYS.noResults)}
                        </p>
                    )}
                </nav>
            </Surface>
        </aside>
    );
}
