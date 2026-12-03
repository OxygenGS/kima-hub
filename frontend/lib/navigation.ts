import type { TranslationKey } from "@/lib/i18n/translations";

/**
 * The app's four primary areas and where every secondary destination lives.
 * Desktop sidebar, mobile tab bar, the mobile "More" drawer and the Library and
 * Discover hubs all read this one map, so a destination cannot silently drop
 * out of the navigation.
 */
export type NavArea = "home" | "library" | "discover" | "studio";

export type NavIconName =
    | "home" | "library" | "discover" | "studio"
    | "playlists" | "podcasts" | "audiobooks" | "downloads" | "stats" | "queue"
    | "flow" | "vibe" | "radio" | "releases" | "browse" | "search" | "settings";

export interface NavDestination {
    label: TranslationKey;
    href: string;
    icon: NavIconName;
    /** Shown only when the Audiobookshelf integration is enabled. */
    requires?: "audiobookshelf";
    /** Hidden when the per-browser "show Browse" preference is off. */
    optional?: "browse";
}

export interface NavAreaConfig extends NavDestination {
    id: NavArea;
    /** Route prefixes (besides href) that belong to this area. */
    matches: readonly string[];
    /** Secondary destinations shown under the area (open while it is active, or
     * when the user opens them with the chevron), and on its hub page. */
    children: readonly NavDestination[];
    /** Accessible names of the chevron that opens and closes the children. */
    toggleLabels?: { show: TranslationKey; hide: TranslationKey };
}

export const NAV_AREAS: readonly NavAreaConfig[] = [
    { id: "home", label: "Home", href: "/", icon: "home", matches: ["/mix"], children: [] },
    {
        id: "library", label: "Library", href: "/collection", icon: "library",
        toggleLabels: { show: "Show Library pages", hide: "Hide Library pages" },
        matches: ["/artist", "/album", "/track", "/library", "/playlists", "/playlist", "/podcasts", "/audiobooks", "/downloads", "/stats", "/queue"],
        children: [
            { label: "Playlists", href: "/playlists", icon: "playlists" },
            { label: "Queue", href: "/queue", icon: "queue" },
            { label: "Podcasts", href: "/podcasts", icon: "podcasts" },
            { label: "Audiobooks", href: "/audiobooks", icon: "audiobooks", requires: "audiobookshelf" },
            { label: "Download Manager", href: "/downloads", icon: "downloads" },
            { label: "Stats", href: "/stats", icon: "stats" },
        ],
    },
    {
        id: "discover", label: "Discover", href: "/discover", icon: "discover",
        toggleLabels: { show: "Show Discover pages", hide: "Hide Discover pages" },
        matches: ["/flow", "/vibe", "/radio", "/releases", "/browse", "/import", "/search"],
        children: [
            { label: "Flow", href: "/flow", icon: "flow" },
            { label: "Vibe", href: "/vibe", icon: "vibe" },
            { label: "Radio", href: "/radio", icon: "radio" },
            { label: "Release Radar", href: "/releases", icon: "releases" },
            { label: "Browse", href: "/browse/playlists", icon: "browse", optional: "browse" },
            { label: "Search", href: "/search", icon: "search" },
        ],
    },
    { id: "studio", label: "Studio", href: "/studio", icon: "studio", matches: [], children: [] },
];

function cleanPath(pathname: string): string {
    return pathname.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
}

function underPrefix(path: string, prefix: string): boolean {
    return path === prefix || path.startsWith(`${prefix}/`);
}

/** Segment boundaries prevent /radio-other from selecting /radio. */
export function isNavigationActive(pathname: string, href: string): boolean {
    const path = cleanPath(pathname);
    if (href === "/") return path === "/";
    if (href === "/collection" && /^\/(artist|album|track)\//.test(path)) return true;
    if (href === "/browse/playlists") return underPrefix(path, "/browse");
    if (href === "/playlists") return underPrefix(path, "/playlists") || underPrefix(path, "/playlist");
    return underPrefix(path, href);
}

/** The primary area a route belongs to, or null for Settings and unknown routes. */
export function activeAreaFor(pathname: string): NavArea | null {
    const path = cleanPath(pathname);
    if (path === "/") return "home";
    for (const area of NAV_AREAS) {
        if (area.href !== "/" && underPrefix(path, area.href)) return area.id;
        if (area.matches.some((prefix) => underPrefix(path, prefix))) return area.id;
    }
    return null;
}

export interface NavVisibility {
    audiobookshelfEnabled: boolean;
    hideBrowse: boolean;
}

export function visibleChildren(area: NavAreaConfig, visibility: NavVisibility): NavDestination[] {
    return area.children.filter((item) =>
        (item.requires !== "audiobookshelf" || visibility.audiobookshelfEnabled) &&
        (item.optional !== "browse" || !visibility.hideBrowse));
}

/** aria-current for an area link: "page" when it is the page itself (or an
 * item page of it, like an album under Library), "true" when a child
 * destination is the current page. One element ever carries "page". */
export function areaCurrent(area: NavAreaConfig, pathname: string, visibility: NavVisibility): "page" | "true" | undefined {
    if (activeAreaFor(pathname) !== area.id) return undefined;
    const childActive = visibleChildren(area, visibility).some((child) => isNavigationActive(pathname, child.href));
    return childActive ? "true" : "page";
}

export function getArea(id: NavArea): NavAreaConfig {
    return NAV_AREAS.find((area) => area.id === id)!;
}
