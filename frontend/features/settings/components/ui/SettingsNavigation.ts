import { translate, type Locale, type TranslationKey } from "@/lib/i18n/translations";
import { LOCALES } from "@/lib/i18n/locales";
import type { LucideIcon } from "lucide-react";
import {
    AudioLines,
    BookOpenText,
    Brush,
    Download,
    HardDrive,
    Headphones,
    Image as ImageIcon,
    Languages,
    ListMusic,
    MonitorPlay,
    Network,
    Radio,
    ScanSearch,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    UserRound,
    UsersRound,
    Wrench,
} from "lucide-react";

export type SettingsGroupId = "personal" | "appearance" | "connections" | "library" | "administration";

export interface SettingsItem {
    id: string;
    label: string;
    group: SettingsGroupId;
    icon: LucideIcon;
    adminOnly?: boolean;
}

export interface SettingsGroup {
    id: SettingsGroupId;
    icon: LucideIcon;
    /** Translation keys: the English catalog holds the text, Dutch the translation. */
    title: TranslationKey;
    description: TranslationKey;
}

export const SETTINGS_GROUPS: SettingsGroup[] = [
    { id: "personal", icon: UserRound, title: "Personal", description: "Account, language and listening preferences" },
    { id: "appearance", icon: Brush, title: "Appearance", description: "Give your music space its own identity" },
    { id: "connections", icon: Network, title: "Downloads & services", description: "Connect download sources and media services" },
    { id: "library", icon: BookOpenText, title: "Music library", description: "Artwork, storage, maintenance and library health" },
    { id: "administration", icon: ShieldCheck, title: "Administration", description: "Manage people and access" },
];

// Keep these IDs aligned with the existing SettingsSection IDs. Never expose
// nonexistent navigation targets or admin-only entries to ordinary members.
export const SETTINGS_ITEMS: SettingsItem[] = [
    { id: "account", label: "Account", group: "personal", icon: UserRound },
    { id: "language", label: "Language", group: "personal", icon: Languages },
    { id: "appearance", label: "Appearance", group: "appearance", icon: Brush },
    { id: "subsonic", label: "Native Apps", group: "personal", icon: Headphones },
    { id: "playback", label: "Playback", group: "personal", icon: MonitorPlay },
    { id: "scrobbling", label: "Scrobbling", group: "personal", icon: Radio },
    { id: "download-preferences", label: "Download Preferences", group: "connections", icon: SlidersHorizontal, adminOnly: true },
    { id: "lidarr", label: "Download Services", group: "connections", icon: Download, adminOnly: true },
    { id: "audiobookshelf", label: "Media Servers", group: "connections", icon: AudioLines, adminOnly: true },
    { id: "soulseek", label: "P2P Networks", group: "connections", icon: Network, adminOnly: true },
    { id: "artwork", label: "Artwork", group: "library", icon: ImageIcon, adminOnly: true },
    { id: "storage", label: "Storage", group: "library", icon: HardDrive, adminOnly: true },
    { id: "cache", label: "Library Enrichment", group: "library", icon: Sparkles, adminOnly: true },
    { id: "library-doctor", label: "Library Doctor", group: "library", icon: ScanSearch, adminOnly: true },
    { id: "smart-download-inbox", label: "Smart Download Inbox", group: "library", icon: ListMusic, adminOnly: true },
    { id: "corrupt-tracks", label: "Corrupt Tracks", group: "library", icon: Wrench, adminOnly: true },
    { id: "users", label: "Users", group: "administration", icon: UsersRound, adminOnly: true },
];

interface GroupCopy {
    title: string;
    description: string;
}

/** The fixed Settings chrome copy, as translation keys. */
export const SETTINGS_COPY_KEYS = {
    overview: "Overview",
    navigation: "Settings navigation",
    search: "Find a setting",
    noResults: "No matching settings",
    jump: "Choose a setting",
    intro: "Everything that makes this music space yours, organised in one place.",
    overviewTitle: "Your settings, at a glance",
    overviewDescription: "Choose an area to make changes. Other sections stay out of the way.",
    workspace: "Your music space",
} as const satisfies Record<string, TranslationKey>;

type SettingsCopy = Record<keyof typeof SETTINGS_COPY_KEYS, string>;

function copyFor(locale: Locale): SettingsCopy {
    return Object.fromEntries(
        Object.entries(SETTINGS_COPY_KEYS).map(([name, key]) => [name, translate(locale, key)]),
    ) as SettingsCopy;
}

function groupCopyFor(locale: Locale): Record<SettingsGroupId, GroupCopy> {
    return Object.fromEntries(SETTINGS_GROUPS.map(group => [
        group.id,
        { title: translate(locale, group.title), description: translate(locale, group.description) },
    ])) as Record<SettingsGroupId, GroupCopy>;
}

/**
 * Resolved on read, so a language whose table loads later is not frozen in
 * English at import time.
 */
function perLocale<T>(make: (locale: Locale) => T): Record<Locale, T> {
    const result = {} as Record<Locale, T>;
    for (const locale of LOCALES) {
        Object.defineProperty(result, locale, { enumerable: true, get: () => make(locale) });
    }
    return result;
}

/** Resolved per locale from the shared catalog (also used by the command palette). */
export const SETTINGS_COPY = perLocale(copyFor);
export const SETTINGS_GROUP_COPY = perLocale(groupCopyFor);

export function visibleSettingsItems(isAdmin: boolean, items: SettingsItem[] = SETTINGS_ITEMS): SettingsItem[] {
    return items.filter(item => isAdmin || !item.adminOnly);
}

export function resolveSettingsHash(hash: string, isAdmin: boolean, items: SettingsItem[] = SETTINGS_ITEMS): string {
    const value = hash.replace(/^#/, "");
    // Branding now lives on the Appearance page; keep old links working.
    const target = value === "enrichment-failures" ? "cache" : value === "branding" ? "appearance" : value;
    if (target === "overview" || !target) return "overview";
    return visibleSettingsItems(isAdmin, items).some(item => item.id === target) ? target : "overview";
}

export function getSettingsGroup(id: SettingsGroupId): SettingsGroup {
    return SETTINGS_GROUPS.find(group => group.id === id) ?? SETTINGS_GROUPS[0];
}
