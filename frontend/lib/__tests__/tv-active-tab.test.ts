import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));

import { tvActiveIndex } from "@/components/layout/TVLayout";

describe("TV navigation active tab", () => {
    it("matches the same tab for highlight, focus and back navigation", () => {
        expect(tvActiveIndex("/")).toBe(0);
        expect(tvActiveIndex("/search")).toBe(1);
        expect(tvActiveIndex("/collection")).toBe(2);
        expect(tvActiveIndex("/podcasts/abc")).toBe(4);
        expect(tvActiveIndex("/discover")).toBe(5);
        expect(tvActiveIndex("/playlists")).toBe(6);
    });

    it("maps detail pages to their tab and ignores mere prefixes", () => {
        expect(tvActiveIndex("/playlist/42")).toBe(6);
        expect(tvActiveIndex("/album/7")).toBe(2);
        expect(tvActiveIndex("/artist/7")).toBe(2);
        expect(tvActiveIndex("/searchhistory")).toBe(-1);
        expect(tvActiveIndex("/settings")).toBe(-1);
    });
});
