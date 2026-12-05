import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ pathname: "/", mobile: true }));

vi.mock("next/navigation", () => ({ usePathname: () => env.pathname }));
vi.mock("@/lib/auth-context", () => ({
    useAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "en", t: (key: string) => key }),
}));
vi.mock("@/hooks/useMediaQuery", () => ({
    useIsMobile: () => env.mobile,
    useIsTablet: () => false,
}));
vi.mock("@/lib/tv-utils", () => ({ useIsTV: () => false }));
vi.mock("./Sidebar", () => ({ Sidebar: () => null }));
vi.mock("./TopBar", () => ({ TopBar: () => null }));
vi.mock("./TVLayout", () => ({ TVLayout: () => null }));
vi.mock("./BottomNavigation", () => ({ BottomNavigation: () => null }));
vi.mock("../player/UniversalPlayer", () => ({ UniversalPlayer: () => null }));
vi.mock("../player/MediaControlsHandler", () => ({ MediaControlsHandler: () => null }));
vi.mock("../player/PlayerModeWrapper", () => ({
    PlayerModeWrapper: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/whats-new/WhatsNewGate", () => ({ WhatsNewGate: () => null }));
vi.mock("@/components/command-palette/CommandPaletteHost", () => ({ CommandPaletteHost: () => null }));
vi.mock("./ActivityPanel", () => ({
    ActivityPanel: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-activity-overlay /> : null),
}));
vi.mock("./UnifiedPanel", () => ({ UnifiedPanel: () => null }));
vi.mock("./NowPlayingGlow", () => ({ NowPlayingGlow: () => null }));
vi.mock("../ui/GradientSpinner", () => ({ GradientSpinner: () => null }));

import { AuthenticatedLayout } from "./AuthenticatedLayout";
import { openActivityPanel } from "@/hooks/useActivityPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function render() {
    act(() => root.render(<AuthenticatedLayout><p>page</p></AuthenticatedLayout>));
}

beforeEach(() => {
    env.pathname = "/";
    env.mobile = true;
    window.localStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe("phone activity overlay", () => {
    it("closes when the page changes", () => {
        render();
        act(() => openActivityPanel("notifications"));
        expect(host.querySelector("[data-activity-overlay]")).not.toBeNull();
        env.pathname = "/playlist/p-1";
        render();
        expect(host.querySelector("[data-activity-overlay]")).toBeNull();
    });

    it("does not reopen from the desktop panel's remembered open state", () => {
        window.localStorage.setItem("kima_activity_panel_open", "true");
        render();
        expect(host.querySelector("[data-activity-overlay]")).toBeNull();
    });
});
