import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ t: (key: string) => key, locale: "en" }),
}));
vi.mock("@/hooks/useNotifications", () => ({
    useNotifications: () => ({ unreadCount: 0 }),
    useActiveDownloads: () => ({ downloads: [] }),
}));
vi.mock("@/lib/activity-panel-settings-context", () => ({
    useActivityPanelSettings: () => ({ settingsContent: null }),
}));
vi.mock("@/features/vibe/ActivityIconBar", () => ({
    ActivityIconBar: () => null,
}));
vi.mock("@/features/vibe/panel-shared", () => ({
    ActivityHeader: ({ type }: { type: string }) => <div data-activity={type} />,
    ActivityContent: () => null,
    TabBar: () => <div data-feed-tabs />,
    TabContent: () => null,
}));

import { UnifiedPanel } from "./UnifiedPanel";
import { openActivityPanel, setActivityPanelTab } from "@/hooks/useActivityPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(<UnifiedPanel isOpen onToggle={() => {}} />));
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe("UnifiedPanel tab requests", () => {
    it("shows downloads when the panel is opened on the active tab", () => {
        act(() => openActivityPanel("active"));
        expect(host.querySelector('[data-activity="downloads"]')).not.toBeNull();
    });

    it("stays on the feed when a tab is only switched back (lyrics' back button)", () => {
        act(() => setActivityPanelTab("active"));
        expect(host.querySelector("[data-activity]")).toBeNull();
        expect(host.querySelector("[data-feed-tabs]")).not.toBeNull();
    });
});
