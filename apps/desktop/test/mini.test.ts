import { describe, expect, it } from "vitest";
import { CHANNELS, channel } from "../src/shared/chooser-api";
import { MINI_ACTIONS, MINI_NOW, MINI_PRESS, MINI_STATE, NOTHING_PLAYING, readMiniAction, readMiniNow } from "../src/shared/mini-api";
import { coverData, MOST_COVER_BYTES, readNowPlaying } from "../src/shared/nowplaying";
import { defaults, MINI_HEIGHT, MINI_WIDTH, placeMini, readSettings } from "../src/shared/settings";
import { shortcutFor } from "../src/shared/shortcuts";
import tables from "../src/shared/strings.generated.json";

const server = "https://music.example.org/";

describe("what the page says it is playing", () => {
    it("is read from the page's media session", () => {
        const told = { title: "Blue in Green", artist: "Miles Davis", artwork: "https://music.example.org/api/library/cover-art/abc?size=512", state: "playing" };
        expect(readNowPlaying(told, server)).toEqual({ title: "Blue in Green", artist: "Miles Davis", playing: true, artwork: told.artwork });
        expect(readNowPlaying({ ...told, state: "paused" }, server)?.playing).toBe(false);
        expect(readNowPlaying({ ...told, state: "none" }, server)?.playing).toBe(false);
    });

    it("is nothing when the player is empty or the page answers nonsense", () => {
        for (const told of [null, undefined, "playing", 7, [], {}, { title: "", artist: "  " }, { title: 12, artist: null }]) {
            expect(readNowPlaying(told, server), JSON.stringify(told)).toBeNull();
        }
    });

    it("is cut to size: a page cannot fill the mini player with a book", () => {
        const now = readNowPlaying({ title: `  A\n\ttitle ${"x".repeat(500)}`, artist: "y".repeat(500), state: "playing" }, server)!;
        expect(now.title.startsWith("A title x")).toBe(true);
        expect(now.title).toHaveLength(200);
        expect(now.artist).toHaveLength(200);
    });

    it("takes a cover from the chosen server only", () => {
        const cover = (artwork: unknown) => readNowPlaying({ title: "T", artist: "A", artwork, state: "playing" }, server)!.artwork;
        expect(cover("https://music.example.org/assets/icons/icon-512.webp")).toBe("https://music.example.org/assets/icons/icon-512.webp");
        for (const elsewhere of ["https://example.com/cover.jpg", "http://music.example.org/api/cover", "file:///etc/passwd", "data:image/png;base64,AAAA",
            "javascript:alert(1)", "blob:https://music.example.org/1", "https://user:pw@music.example.org/cover", "", 12, null, `https://music.example.org/${"c".repeat(5000)}`]) {
            expect(cover(elsewhere), String(elsewhere).slice(0, 60)).toBeNull();
        }
        expect(readNowPlaying({ title: "T", artist: "A", artwork: "http://192.168.1.20:3030/other/cover.jpg", state: "playing" }, "http://192.168.1.20:3030/kima/")!.artwork).toBeNull();
    });
});

describe("the cover the mini player is handed", () => {
    const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);

    it("is the picture itself, so the mini player loads nothing", () => {
        expect(coverData("image/jpeg", bytes)).toBe("data:image/jpeg;base64,/9j/4A==");
        expect(coverData("IMAGE/WebP; charset=binary", bytes)).toBe("data:image/webp;base64,/9j/4A==");
    });

    it("is refused when it is not a picture, is empty or is too large", () => {
        for (const type of ["image/svg+xml", "text/html", "application/json", "", null, "image/jpeg\r\nX: 1"]) expect(coverData(type, bytes), String(type)).toBeNull();
        expect(coverData("image/png", new Uint8Array(0))).toBeNull();
        expect(coverData("image/png", new Uint8Array(MOST_COVER_BYTES + 1))).toBeNull();
    });
});

describe("what crosses between the mini player and the shell", () => {
    it("is one of five buttons, and nothing else", () => {
        expect([...MINI_ACTIONS]).toEqual(["toggle", "nexttrack", "previoustrack", "show", "close"]);
        for (const action of MINI_ACTIONS) expect(readMiniAction(action)).toBe(action);
        for (const other of ["play", "seekto", "quit", "", "TOGGLE", null, 1, { action: "toggle" }, ["toggle"]]) expect(readMiniAction(other), JSON.stringify(other)).toBeNull();
    });

    it("is read again on arrival: only text, two flags and a picture made by the shell", () => {
        const now = { active: true, title: "T", artist: "A", playing: true, cover: "data:image/png;base64,AAAA" };
        expect(readMiniNow(now)).toEqual(now);
        expect(readMiniNow({ ...now, cover: "https://example.com/cover.png", playing: "yes", extra: 1 })).toEqual({ ...now, cover: null, playing: false });
        expect(readMiniNow({ ...now, cover: "data:text/html,<p>x</p>" }).cover).toBeNull();
        expect(readMiniNow(null)).toEqual(NOTHING_PLAYING);
        expect(readMiniNow({ title: 4 })).toEqual(NOTHING_PLAYING);
    });

    it("uses channels of its own, apart from the chooser's", () => {
        const chooser = CHANNELS.map((name) => channel(name));
        const mini = [MINI_STATE, MINI_PRESS, MINI_NOW];
        expect(new Set([...chooser, ...mini]).size).toBe(chooser.length + mini.length);
        expect(CHANNELS).toEqual(["state", "find", "open", "remove", "set", "offer", "link", "cancel"]);
    });
});

describe("where the mini player opens", () => {
    const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1280, height: 984 }];

    it("starts in the bottom right corner of the first screen", () => {
        expect(placeMini(null, screens)).toEqual({ x: 1920 - MINI_WIDTH - 24, y: 1040 - MINI_HEIGHT - 24 });
    });

    it("returns to where it was left, also on a second screen", () => {
        expect(placeMini({ x: 40, y: 60 }, screens)).toEqual({ x: 40, y: 60 });
        expect(placeMini({ x: 2000, y: 100 }, screens)).toEqual({ x: 2000, y: 100 });
    });

    it("comes back in sight when its screen is gone or it hangs over an edge", () => {
        const corner = placeMini(null, [screens[0]!]);
        expect(placeMini({ x: 2000, y: 100 }, [screens[0]!])).toEqual(corner);
        expect(placeMini({ x: 1800, y: 100 }, [screens[0]!])).toEqual(corner);
        expect(placeMini({ x: 40, y: -30 }, [screens[0]!])).toEqual(corner);
        expect(placeMini({ x: 40, y: 60 }, [])).toEqual({ x: 0, y: 0 });
        expect(placeMini(null, [{ x: 0, y: 0, width: 300, height: 80 }])).toEqual({ x: 0, y: 0 });
    });

    it("is remembered in the settings file, when it is a place", () => {
        expect(defaults().mini).toBeNull();
        expect(readSettings(JSON.stringify({ mini: { x: 40.4, y: 60 } })).mini).toEqual({ x: 40, y: 60 });
        for (const mini of [null, "corner", { x: 1 }, { x: "1", y: 2 }, { x: Infinity, y: 0 }, { x: 1e9, y: 0 }]) {
            expect(readSettings(JSON.stringify({ mini })).mini, JSON.stringify(mini)).toBeNull();
        }
    });
});

describe("the mini player's key", () => {
    const key = (key: string, more: Partial<Parameters<typeof shortcutFor>[0]> = {}) => ({ type: "keyDown", key, control: false, meta: false, alt: false, shift: false, ...more });

    it("is Ctrl+Shift+M, and Cmd+Shift+M on a Mac", () => {
        expect(shortcutFor(key("M", { control: true, shift: true }), false)).toBe("mini");
        expect(shortcutFor(key("m", { meta: true, shift: true }), true)).toBe("mini");
    });

    it("leaves the page its own M (mute) and everything near it", () => {
        expect(shortcutFor(key("m"), false)).toBeNull();
        expect(shortcutFor(key("M", { shift: true }), false)).toBeNull();
        expect(shortcutFor(key("m", { control: true }), false)).toBeNull();
        expect(shortcutFor(key("m", { control: true, shift: true, alt: true }), false)).toBeNull();
        expect(shortcutFor(key("m", { control: true, shift: true }), true)).toBeNull();
        expect(shortcutFor({ ...key("M", { control: true, shift: true }), type: "keyUp" }, false)).toBeNull();
    });
});

describe("the texts of phase 7", () => {
    const names = ["desktop_signin_title", "desktop_signin_body", "desktop_link_admin_hint", "desktop_link_computer", "desktop_use_window", "desktop_no_keychain",
        "desktop_key_unreadable", "desktop_linked", "desktop_linked_as", "desktop_mini_player", "mini_nothing", "action_close", "link_intro", "link_code",
        "link_device_name", "link_start", "link_pairing_number", "link_waiting_for_approval", "link_wrong_code", "link_denied", "link_code_spent", "link_busy",
        "link_no_answer", "link_store_failed", "link_revoked_notice", "settings_sign_out", "sign_out_title", "sign_out_body"] as const;

    it("exist in all five languages", () => {
        expect(Object.keys(tables)).toEqual(["en", "nl", "de", "fr", "es"]);
        for (const language of Object.keys(tables) as (keyof typeof tables)[]) {
            for (const name of names) expect(tables[language][name].trim(), `${language} ${name}`).not.toBe("");
        }
        expect(tables.nl.desktop_mini_player).toBe("Minispeler");
        expect(tables.en.desktop_no_keychain).toContain("no keychain");
    });

    it("keep their blanks in every language", () => {
        for (const language of Object.keys(tables) as (keyof typeof tables)[]) {
            expect(tables[language].desktop_signin_body, language).toContain("{address}");
            expect(tables[language].desktop_linked_as, language).toContain("{username}");
            expect(tables[language].link_pairing_number, language).toContain("{number}");
        }
    });
});
