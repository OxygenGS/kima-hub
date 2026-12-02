import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/translations";

const state = vi.hoisted(() => ({ role: "admin" as string | null }));
const api = vi.hoisted(() => ({
    getCoverArtUrl: vi.fn((id: string) => `/cover/${id}`),
    getArtworkPreviewUrl: vi.fn((p: string) => p),
    listArtworkCandidates: vi.fn(),
    selectArtworkCandidate: vi.fn(),
    uploadArtwork: vi.fn(),
    resetArtwork: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));
vi.mock("@/lib/auth-context", () => ({
    useAuth: () => ({ user: state.role ? { id: "u", username: "u", role: state.role } : null }),
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "nl", t: (key: string) => translate("nl", key) }),
}));

import { ArtworkStudio } from "@/features/artwork/ArtworkStudio";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;

function render(node: React.ReactNode) {
    const client = new QueryClient();
    act(() => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
}
// The page trigger lives in `host`; the open dialog is portalled into <body>.
const buttons = () => Array.from(document.body.querySelectorAll("button"));
const byText = (text: string) => buttons().find((b) => b.textContent?.includes(text));

beforeEach(() => {
    vi.clearAllMocks();
    state.role = "admin";
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Artwork Studio", () => {
    it("is hidden from non-admins", () => {
        state.role = "user";
        render(<ArtworkStudio kind="album" id="a1" name="Record" hasOverride={false} />);
        expect(host.querySelector("button")).toBeNull();
        state.role = null;
        render(<ArtworkStudio kind="album" id="a1" name="Record" hasOverride={false} />);
        expect(host.querySelector("button")).toBeNull();
    });

    it("shows its trigger without hover, so touch screens can reach it", () => {
        render(<ArtworkStudio kind="artist" id="a1" name="Band" hasOverride={false} />);
        const open = host.querySelector("button")!;
        // Regression: the trigger used group-hover inside a hero without a
        // `group` ancestor, which left it permanently invisible.
        expect(open.className).not.toMatch(/(^|\s)opacity-0(\s|$)/);
        expect(open.className).not.toContain("group-hover:");
    });

    it("opens a labelled dialog with tabs, the reset action and the music-files promise", () => {
        render(<ArtworkStudio kind="album" id="a1" name="Record" currentValue="native:user/albums/a1-0123abcd.jpg" hasOverride />);
        const open = host.querySelector("button")!;
        expect(open.getAttribute("aria-label")).toBe("Afbeelding wijzigen: Record");
        act(() => open.click());
        // The dialog is portalled to <body> so page content cannot paint over it.
        expect(host.querySelector('[role="dialog"]')).toBeNull();
        const dialog = document.body.querySelector('[role="dialog"]')!;
        expect(dialog.getAttribute("aria-modal")).toBe("true");
        expect(Array.from(document.body.querySelectorAll('[role="tab"]')).map((t) => t.textContent))
            .toEqual(["Huidig", "Afbeelding uploaden", "Kiezen uit bronnen"]);
        expect(byText("Terug naar automatisch")).toBeTruthy();
        expect(dialog.textContent).toContain("Muziekbestanden worden nooit gewijzigd.");
        expect(document.body.querySelector('[role="dialog"] img')?.getAttribute("src")).toBe("/cover/native:user/albums/a1-0123abcd.jpg");
    });

    it("lists candidates with source labels and notes failed sources", async () => {
        api.listArtworkCandidates.mockResolvedValue({
            candidates: [
                { candidateId: "c".repeat(32), source: "embedded", label: "Cover (front)", width: 700, height: 700, previewUrl: "/api/p1" },
                { candidateId: "d".repeat(32), source: "deezer", label: "Band - Record", previewUrl: "/api/p2" },
            ],
            failedSources: ["coverartarchive"],
        });
        render(<ArtworkStudio kind="album" id="a1" name="Record" hasOverride={false} />);
        act(() => host.querySelector("button")!.click());
        expect(byText("Terug naar automatisch")).toBeUndefined();
        await act(async () => { byText("Kiezen uit bronnen")!.click(); });
        const text = document.body.textContent ?? "";
        expect(api.listArtworkCandidates).toHaveBeenCalledWith("album", "a1", expect.any(AbortSignal));
        expect(text).toContain("Ingebed in bestand");
        expect(text).toContain("Deezer");
        expect(text).toContain("700 × 700");
        expect(text).toContain("Nu niet bereikbaar: Cover Art Archive");
    });
});
