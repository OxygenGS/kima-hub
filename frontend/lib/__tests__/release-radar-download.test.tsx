import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    error: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
    api: {
        get: fake.get,
        post: fake.post,
        getCoverArtUrl: (url: string) => url,
    },
}));
vi.mock("@/lib/auth-context", () => ({
    useMusicPermissions: () => ({ canRequestAlbums: true }),
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "en", t: (key: string) => key }),
}));
vi.mock("@/lib/notify", () => ({
    notify: { error: fake.error, success: vi.fn(), info: vi.fn() },
}));
vi.mock("next/link", () => ({
    default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import ReleasesPage from "@/app/releases/page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const radar = {
    upcoming: [],
    recent: [
        {
            id: 7,
            title: "FRIEDEN",
            artistName: "Sido",
            albumMbid: "0f8e4c1a-1111-4222-8333-944455556666",
            releaseDate: "2026-11-20",
            coverUrl: null,
            source: "lidarr",
            status: "available",
            inLibrary: false,
            canDownload: true,
        },
    ],
    monitoredArtistCount: 1,
    similarArtistCount: 0,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.clearAllMocks();
    fake.get.mockResolvedValue(radar);
    fake.post.mockResolvedValue({ success: true, jobId: "job-1" });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
});

describe("Release Radar download request", () => {
    it("sends the shown artist and album title that the backend requires", async () => {
        await act(async () => { root.render(<ReleasesPage />); });
        await act(async () => { await Promise.resolve(); });

        const button = host.querySelector<HTMLButtonElement>('button[aria-label^="Request album"]');
        expect(button).not.toBeNull();
        await act(async () => { button!.click(); await Promise.resolve(); });

        expect(fake.post).toHaveBeenCalledWith(
            "/releases/download/0f8e4c1a-1111-4222-8333-944455556666",
            { artistName: "Sido", albumTitle: "FRIEDEN" },
        );
        expect(fake.error).not.toHaveBeenCalled();
    });
});
