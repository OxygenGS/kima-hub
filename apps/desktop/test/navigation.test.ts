import { describe, expect, it } from "vitest";
import { allowsPermission, judgeNavigation, readAppLink } from "../src/shared/navigation";

const server = "https://music.example.org/";

describe("where a link may lead", () => {
    it("loads pages of the chosen server only", () => {
        expect(judgeNavigation("https://music.example.org/", server)).toBe("load");
        expect(judgeNavigation("https://music.example.org/album/1?x=1#top", server)).toBe("load");
    });

    it("sends any other web address to the system's browser", () => {
        for (const target of [
            "https://example.com/",
            "http://music.example.org/", // the same name without encryption is another place
            "https://music.example.org:8443/",
            "https://music.example.org.evil.test/",
            "https://evil.test/https://music.example.org/",
            "mailto:someone@example.org",
        ]) {
            expect(judgeNavigation(target, server), target).toBe("external");
        }
    });

    it("refuses everything that is not a web address", () => {
        for (const target of ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,<p>x</p>", "blob:https://music.example.org/1", "kimahub://open",
            "chrome://settings", "about:blank", "not a url", "", "https://music.example.org@evil.test/", "https://user:pw@music.example.org/"]) {
            expect(judgeNavigation(target, server), target).toBe("refuse");
        }
    });

    it("keeps to the path a server lives under behind a reverse proxy", () => {
        const prefixed = "https://home.example.org/kima/";
        expect(judgeNavigation("https://home.example.org/kima/", prefixed)).toBe("load");
        expect(judgeNavigation("https://home.example.org/kima", prefixed)).toBe("load");
        expect(judgeNavigation("https://home.example.org/kima/album/1", prefixed)).toBe("load");
        expect(judgeNavigation("https://home.example.org/kimax", prefixed)).toBe("external");
        expect(judgeNavigation("https://home.example.org/other", prefixed)).toBe("external");
        expect(judgeNavigation("https://home.example.org/kima/../other", prefixed)).toBe("external");
    });
});

describe("what a page may ask the system for", () => {
    it("allows what playing music needs and nothing else", () => {
        expect(allowsPermission("fullscreen")).toBe(true);
        expect(allowsPermission("clipboard-sanitized-write")).toBe(true);
        for (const permission of ["media", "geolocation", "notifications", "clipboard-read", "openExternal", "hid", "serial", "usb", "display-capture", "fileSystem", "unknown"]) {
            expect(allowsPermission(permission), permission).toBe(false);
        }
    });
});

describe("links to the app", () => {
    it("understands only the link that brings the window forward", () => {
        expect(readAppLink("kimahub://open")).toBe("open");
        expect(readAppLink("kimahub://")).toBe("open");
        expect(readAppLink("kimahub://open/anything?server=https://evil.test")).toBe("open");
        expect(readAppLink("kimahub://connect?server=https://evil.test")).toBeNull();
        expect(readAppLink("https://open")).toBeNull();
        expect(readAppLink("nonsense")).toBeNull();
    });
});
