import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/translations";

const state = vi.hoisted(() => ({
    pathname: "/", mobile: false, audiobookshelf: false, push: vi.fn(),
    playlists: [
        { id: "plain", name: "Evening", trackCount: 4 },
        { id: "smart", name: "Never played", trackCount: 12, isSmart: true },
    ],
}));
vi.mock("next/link", () => ({
    default: ({ children, prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean }) =>
        <a {...props} data-prefetch={String(prefetch)}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname, useRouter: () => ({ push: state.push }) }));
vi.mock("@/lib/auth-context", () => ({
    useAuth: () => ({ isAuthenticated: true, user: { id: "u1", username: "anna", role: "admin" }, logout: vi.fn() }),
}));
vi.mock("@/lib/features-context", () => ({ useFeatures: () => ({ audiobookshelfEnabled: state.audiobookshelf }) }));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "en", setLocale: vi.fn(), t: (key: string) => translate("en", key) }),
}));
vi.mock("@/hooks/useMediaQuery", () => ({ useIsMobile: () => state.mobile, useIsTablet: () => false }));
vi.mock("@/hooks/useQueries", () => ({ queryKeys: { playlists: () => ["playlists"] } }));
vi.mock("@tanstack/react-query", () => ({
    // The legacy list has no isSmart flag; the excludeSmart list reveals which ones are smart.
    useQuery: ({ queryKey }: { queryKey: string[] }) => ({
        data: queryKey[1] === "regular"
            ? state.playlists.filter((p) => p.id !== "smart")
            : state.playlists.map(({ id, name, trackCount }) => ({ id, name, trackCount })),
        isLoading: false,
    }),
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/api", () => ({ api: { createPlaylist: vi.fn(), getPlaylists: vi.fn(), scanLibrary: vi.fn() } }));
vi.mock("@/lib/notify", () => ({ notify: { error: vi.fn() } }));
vi.mock("@/components/ui/KimaMark", () => ({ KimaMark: () => <span data-mark /> }));
vi.mock("@/components/whats-new/WhatsNewGate", () => ({ openWhatsNew: vi.fn() }));

import { Sidebar } from "@/components/layout/Sidebar";
import { BottomNavigation } from "@/components/layout/BottomNavigation";
import { MobileSidebar } from "@/components/layout/MobileSidebar";
import { activeAreaFor, areaCurrent, getArea } from "@/lib/navigation";
import { LAYOUT_PREFERENCES_KEY, readLayoutPreferences } from "@/lib/layout-preferences";
import { OPEN_COMMAND_PALETTE_EVENT, FOCUS_SEARCH_EVENT } from "@/lib/command-palette-trigger";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    localStorage.clear();
    state.pathname = "/"; state.mobile = false; state.audiobookshelf = false;
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.clear(); });

const render = (node: React.ReactNode) => act(() => root.render(node));
const areaLink = (href: string) => host.querySelector(`nav a[href="${href}"]`) as HTMLAnchorElement | null;

describe("desktop sidebar", () => {
    it("shows the four primary areas, the playlists with smart ones labelled, settings and the account", () => {
        render(<Sidebar />);
        const nav = host.querySelector('nav[aria-label="Main navigation"]')!;
        const areas = Array.from(nav.querySelectorAll(":scope > ul > li > a")).map((a) => a.getAttribute("href"));
        expect(areas).toEqual(["/", "/collection", "/discover", "/studio"]);
        expect(nav.textContent).toContain("Library");
        expect(nav.textContent).toContain("Studio");
        const smart = host.querySelector('a[href="/playlist/smart"]')!;
        expect(smart.textContent).toContain("Smart");
        expect(host.querySelector('a[href="/playlist/plain"]')!.textContent).not.toContain("Smart");
        expect(host.querySelector('a[href="/settings"]')).not.toBeNull();
        expect(host.textContent).toContain("anna");
        expect(host.querySelector('button[aria-label="Logout"]')).not.toBeNull();
    });

    it("marks exactly one current page and the parent area of a sub-page", () => {
        state.pathname = "/studio"; render(<Sidebar />);
        expect(areaLink("/studio")!.getAttribute("aria-current")).toBe("page");
        expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);

        state.pathname = "/flow"; render(<Sidebar />);
        expect(areaLink("/discover")!.getAttribute("aria-current")).toBe("true");
        expect(areaLink("/flow")!.getAttribute("aria-current")).toBe("page");
        // Discover's secondary destinations unfold while it is active.
        for (const href of ["/vibe", "/radio", "/releases"]) expect(areaLink(href)).not.toBeNull();
        expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);

        state.pathname = "/album/a1"; render(<Sidebar />);
        expect(areaLink("/collection")!.getAttribute("aria-current")).toBe("page");
        expect(areaLink("/flow")).toBeNull();
    });

    it("collapses to an icon rail and remembers it on this device", () => {
        render(<Sidebar />);
        const toggle = host.querySelector("[data-sidebar-toggle]") as HTMLButtonElement;
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        act(() => toggle.click());
        expect(readLayoutPreferences().sidebarCollapsed).toBe(true);
        expect(JSON.parse(localStorage.getItem(LAYOUT_PREFERENCES_KEY)!).sidebarCollapsed).toBe(true);
        expect(host.querySelector("[data-sidebar]")!.hasAttribute("data-collapsed")).toBe(true);
        // Labels move to the accessible name; the playlist list becomes one link.
        expect(areaLink("/discover")!.getAttribute("aria-label")).toBe("Discover");
        expect(host.querySelector('a[href="/playlist/plain"]')).toBeNull();
        expect(host.querySelector('a[aria-label="Playlists"][href="/playlists"]')).not.toBeNull();

        act(() => root.unmount());
        root = createRoot(host);
        render(<Sidebar />);
        expect(host.querySelector("[data-sidebar]")!.hasAttribute("data-collapsed")).toBe(true);
        expect((host.querySelector("[data-sidebar-toggle]") as HTMLElement).getAttribute("aria-label")).toBe("Expand sidebar");
    });

    it("leaves a command palette slot that falls back to the search field", () => {
        render(<Sidebar />);
        const trigger = host.querySelector("[data-command-palette-trigger]") as HTMLButtonElement;
        const focusSearch = vi.fn();
        window.addEventListener(FOCUS_SEARCH_EVENT, focusSearch);
        act(() => trigger.click());
        expect(focusSearch).toHaveBeenCalledOnce();

        const palette = vi.fn((event: Event) => event.preventDefault());
        window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, palette);
        act(() => trigger.click());
        expect(palette).toHaveBeenCalledOnce();
        expect(focusSearch).toHaveBeenCalledOnce();
        window.removeEventListener(FOCUS_SEARCH_EVENT, focusSearch);
        window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, palette);
    });
});

describe("mobile navigation", () => {
    it("has four tabs with at least 44px targets and marks the current area", () => {
        state.mobile = true; state.pathname = "/studio";
        render(<BottomNavigation />);
        const links = Array.from(host.querySelectorAll("nav a"));
        expect(links.map((a) => a.getAttribute("href"))).toEqual(["/", "/collection", "/discover", "/studio"]);
        for (const link of links) expect(link.className).toContain("min-h-11");
        expect(host.querySelector('a[href="/studio"]')!.getAttribute("aria-current")).toBe("page");

        state.pathname = "/podcasts/p1"; render(<BottomNavigation />);
        expect(host.querySelector('a[href="/collection"]')!.getAttribute("aria-current")).toBe("true");
    });

    it("keeps every secondary destination in the menu and hides unconfigured Audiobooks", () => {
        render(<MobileSidebar isOpen onClose={vi.fn()} />);
        for (const href of ["/playlists", "/queue", "/podcasts", "/downloads", "/stats", "/flow", "/vibe", "/radio", "/releases", "/browse/playlists", "/search", "/settings"]) {
            expect(host.querySelector(`a[href="${href}"]`), href).not.toBeNull();
        }
        expect(host.querySelector('a[href="/audiobooks"]')).toBeNull();
        render(<MobileSidebar isOpen onClose={vi.fn()} audiobookshelfEnabled />);
        expect(host.querySelector('a[href="/audiobooks"]')).not.toBeNull();
    });
});

describe("navigation map", () => {
    it("groups every former destination under an area", () => {
        expect(activeAreaFor("/")).toBe("home");
        expect(activeAreaFor("/mix/abc")).toBe("home");
        for (const path of ["/collection", "/artist/x", "/playlists", "/playlist/1", "/podcasts", "/audiobooks", "/downloads", "/stats", "/queue"]) {
            expect(activeAreaFor(path), path).toBe("library");
        }
        for (const path of ["/discover", "/flow", "/vibe", "/radio", "/releases", "/browse/playlists", "/search"]) {
            expect(activeAreaFor(path), path).toBe("discover");
        }
        expect(activeAreaFor("/studio")).toBe("studio");
        expect(activeAreaFor("/settings")).toBeNull();
        expect(activeAreaFor("/radio-other")).toBeNull();
        expect(areaCurrent(getArea("library"), "/audiobooks", { audiobookshelfEnabled: false, hideBrowse: false })).toBe("page");
    });
});
