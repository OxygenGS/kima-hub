import { afterEach, describe, expect, it, vi } from "vitest";
import { castFormat, isCastCapableBrowser } from "@/lib/google-cast";
import { api } from "@/lib/api";

describe("castFormat", () => {
    it("sends formats every Chromecast decodes as the original file", () => {
        expect(castFormat("/music/a.flac")).toEqual({ quality: "original", contentType: "audio/flac" });
        expect(castFormat("/music/B.MP3")).toEqual({ quality: "original", contentType: "audio/mpeg" });
        expect(castFormat("/music/c.opus")).toEqual({ quality: "original", contentType: "audio/ogg" });
    });

    it("falls back to the 320 kbps MP3 for anything else", () => {
        for (const path of ["/music/a.m4a", "/music/b.wma", "/music/c.aiff", "/music/noext", undefined]) {
            expect(castFormat(path)).toEqual({ quality: "high", contentType: "audio/mpeg" });
        }
    });
});

describe("isCastCapableBrowser", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        delete (window as unknown as { chrome?: unknown }).chrome;
    });

    it("is false on iOS even in Chrome", () => {
        (window as unknown as { chrome: unknown }).chrome = {};
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone) CriOS/120 Chrome/120" });
        expect(isCastCapableBrowser()).toBe(false);
    });

    it("is true in Chrome on Android", () => {
        (window as unknown as { chrome: unknown }).chrome = {};
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile" });
        expect(isCastCapableBrowser()).toBe(true);
    });

    it("is false without the Chrome runtime (Firefox)", () => {
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Android 14; Mobile) Firefox/133.0" });
        expect(isCastCapableBrowser()).toBe(false);
    });
});

describe("api.castUrls", () => {
    it("builds absolute, ticketed stream and cover URLs the Chromecast can fetch on its own", () => {
        const { stream, image } = api.castUrls("tick", "track 1", "original", "cover1");
        expect(stream).toMatch(/^https?:\/\/[^/]+.*\/api\/library\/tracks\/track%201\/stream\?/);
        expect(new URL(stream).searchParams.get("token")).toBe("tick");
        expect(new URL(stream).searchParams.get("quality")).toBe("original");
        expect(image).toMatch(/\/api\/library\/cover-art\/cover1\?/);
        expect(new URL(image!).searchParams.get("token")).toBe("tick");
    });

    it("proxies remote cover URLs and leaves local podcast/audiobook paths out", () => {
        const remote = api.castUrls("tick", "t", "high", "https://img.example/x.jpg").image!;
        expect(new URL(remote).searchParams.get("url")).toBe("https://img.example/x.jpg");
        expect(api.castUrls("tick", "t", "high", "/audiobooks/1/cover").image).toBeNull();
        expect(api.castUrls("tick", "t", "high").image).toBeNull();
    });
});
