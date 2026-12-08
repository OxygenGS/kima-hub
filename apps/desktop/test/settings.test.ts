import { describe, expect, it } from "vitest";
import { autostartEntry, execQuote } from "../src/shared/autostart";
import { currentServer, defaults, placeOnScreens, readSettings, withoutServer, withServer } from "../src/shared/settings";
import { shortcutFor } from "../src/shared/shortcuts";
import { fill, stringsFor } from "../src/shared/strings";
import { compareVersions, pickUpdate, readVersion } from "../src/shared/updates";

const pin = "0f".repeat(32);

describe("the settings file", () => {
    it("starts from the defaults when there is no file or a damaged one", () => {
        expect(readSettings(null)).toEqual(defaults());
        expect(readSettings("{ not json")).toEqual(defaults());
        expect(readSettings("[]")).toEqual(defaults());
    });

    it("keeps what is sound and drops what is not, piece by piece", () => {
        const settings = readSettings(JSON.stringify({
            servers: [
                { address: "https://music.example.org", name: "Home", pin },
                { address: "http://nas.local:3030/", name: "x".repeat(200), pin }, // a pin means nothing without https
                { address: "https://music.example.org/", name: "Twice" },
                { address: "file:///etc/passwd", name: "No" },
                { address: "https://bad pin.example", pin: "zz" },
                "nonsense",
            ],
            current: "http://nas.local:3030/",
            closeToTray: false,
            startAtLogin: "yes",
            window: { x: 10.4, y: 20, width: 50, height: 2000, maximized: true },
            password: "never kept",
        }));
        expect(settings.servers).toEqual([
            { address: "https://music.example.org/", name: "Home", pin },
            { address: "http://nas.local:3030/", name: "x".repeat(80) },
        ]);
        expect(settings.current).toBe("http://nas.local:3030/");
        expect(settings.closeToTray).toBe(false);
        expect(settings.startAtLogin).toBe(false);
        expect(settings.window).toEqual({ x: 10, y: 20, width: 420, height: 2000, maximized: true });
        expect(JSON.stringify(settings)).not.toContain("never kept");
    });

    it("forgets a current server that is not in the list", () => {
        expect(readSettings(JSON.stringify({ servers: [], current: "https://gone.example/" })).current).toBeNull();
    });

    it("adds, replaces and removes servers", () => {
        let settings = withServer(defaults(), { address: "https://a.example/", name: "A" });
        settings = withServer(settings, { address: "https://b.example/", name: "B" });
        settings = withServer(settings, { address: "https://a.example/", name: "A again", pin });
        expect(settings.servers.map((server) => server.name)).toEqual(["A again", "B"]);
        expect(currentServer(settings)?.pin).toBe(pin);
        settings = withoutServer(settings, "https://a.example/");
        expect(settings.servers).toHaveLength(1);
        expect(currentServer(settings)).toBeNull();
    });
});

describe("where the window opens", () => {
    const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];

    it("uses the remembered place while it is on a screen", () => {
        expect(placeOnScreens({ x: 100, y: 50, width: 1000, height: 700, maximized: false }, screens)).toEqual({ x: 100, y: 50, width: 1000, height: 700, maximized: false });
    });

    it("lets the system place a window whose screen is gone, and keeps its size", () => {
        expect(placeOnScreens({ x: 2500, y: 50, width: 1000, height: 700, maximized: true }, screens)).toEqual({ width: 1000, height: 700, maximized: true });
        expect(placeOnScreens({ x: 100, y: -400, width: 1000, height: 700, maximized: false }, screens)).toEqual({ width: 1000, height: 700, maximized: false });
        expect(placeOnScreens({ x: -950, y: 50, width: 1000, height: 700, maximized: false }, screens)).toEqual({ width: 1000, height: 700, maximized: false });
    });

    it("has a size before anything is remembered", () => {
        expect(placeOnScreens(null, screens)).toEqual({ width: 1280, height: 820, maximized: false });
    });
});

describe("which release to update to", () => {
    const releases = [
        { tag_name: "v1.44.0", prerelease: false },
        { tag_name: "android-v0.9.0", prerelease: false },
        { tag_name: "desktop-v0.2.0-beta.2", prerelease: true },
        { tag_name: "desktop-v0.2.0-beta.10", prerelease: true },
        { tag_name: "desktop-v0.1.1", prerelease: false },
        { tag_name: "desktop-v0.3.0", prerelease: false, draft: true },
        { tag_name: "desktop-vnonsense" },
        null,
    ];

    it("orders versions as semantic versioning does", () => {
        const order = ["0.1.0-alpha", "0.1.0-alpha.1", "0.1.0-beta.2", "0.1.0-beta.10", "0.1.0-rc.1", "0.1.0", "0.1.1", "0.10.0", "1.0.0"].map((text) => readVersion(text)!);
        for (let i = 1; i < order.length; i += 1) {
            expect(compareVersions(order[i - 1]!, order[i]!)).toBeLessThan(0);
            expect(compareVersions(order[i]!, order[i - 1]!)).toBeGreaterThan(0);
        }
        expect(readVersion("1.2")).toBeNull();
        expect(readVersion("01.2.3")).toBeNull();
    });

    it("looks only at desktop releases, never at the server's or Android's", () => {
        expect(pickUpdate(releases, "0.1.0")).toEqual({ tag: "desktop-v0.1.1", version: "0.1.1" });
        expect(pickUpdate([{ tag_name: "v9.0.0" }, { tag_name: "android-v9.0.0" }], "0.1.0")).toBeNull();
    });

    it("moves a preview to newer previews, and a final version only to final versions", () => {
        expect(pickUpdate(releases, "0.2.0-beta.1")).toEqual({ tag: "desktop-v0.2.0-beta.10", version: "0.2.0-beta.10" });
        expect(pickUpdate(releases, "0.1.1")).toBeNull();
        expect(pickUpdate(releases, "0.2.0")).toBeNull();
        expect(pickUpdate("nonsense", "0.1.0")).toBeNull();
    });
});

describe("small things", () => {
    it("gives the browser's shortcuts", () => {
        const key = (key: string, more: Partial<Parameters<typeof shortcutFor>[0]> = {}) => ({ type: "keyDown", key, control: false, meta: false, alt: false, shift: false, ...more });
        expect(shortcutFor(key("F5"), false)).toBe("reload");
        expect(shortcutFor(key("r", { control: true }), false)).toBe("reload");
        expect(shortcutFor(key("R", { control: true, shift: true }), false)).toBe("hard-reload");
        expect(shortcutFor(key("r", { meta: true }), true)).toBe("reload");
        expect(shortcutFor(key("r", { control: true }), true)).toBeNull();
        expect(shortcutFor(key("=", { control: true }), false)).toBe("zoom-in");
        expect(shortcutFor(key("0", { control: true }), false)).toBe("zoom-reset");
        expect(shortcutFor(key("ArrowLeft", { alt: true }), false)).toBe("back");
        expect(shortcutFor(key("F11"), false)).toBe("fullscreen");
        expect(shortcutFor(key("r"), false)).toBeNull();
        expect(shortcutFor({ ...key("F5"), type: "keyUp" }, false)).toBeNull();
    });

    it("writes a start-at-login entry that survives odd paths", () => {
        expect(execQuote('/home/me/My "Apps"/Kima $Hub 100%.AppImage')).toBe('"/home/me/My \\"Apps\\"/Kima \\$Hub 100%%.AppImage"');
        expect(autostartEntry("/opt/Kima Hub/kima-hub")).toContain('Exec="/opt/Kima Hub/kima-hub" --hidden\n');
    });

    it("speaks five languages and falls back to English", () => {
        expect(stringsFor("nl-NL").strings.desktop_quit).toBe("Afsluiten");
        expect(stringsFor("de").language).toBe("de");
        expect(stringsFor("pt-BR").language).toBe("en");
        expect(fill("{a} and {b}", { a: "x" })).toBe("x and {b}");
    });
});
