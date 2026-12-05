/**
 * The interface language follows a signed-in person between devices: the
 * account's language wins at sign-in, and later picks are saved to it.
 */
import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/i18n/language-context";
import { AccountLanguageSync } from "@/components/providers/AccountLanguageSync";

const mocks = vi.hoisted(() => ({
    user: { id: "user-1" } as { id: string } | null,
    accountLanguage: null as string | null,
    getSettings: vi.fn(),
    setAccountLanguage: vi.fn(),
}));

vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/api", () => ({
    api: { getSettings: mocks.getSettings, setAccountLanguage: mocks.setAccountLanguage },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let pick: (locale: "en" | "nl" | "de" | "fr" | "es") => void = () => {};

function Probe() {
    const { locale, setLocale } = useLanguage();
    useEffect(() => {
        pick = setLocale;
    }, [setLocale]);
    return <span id="locale">{locale}</span>;
}

async function render() {
    await act(async () => root.render(
        <LanguageProvider><AccountLanguageSync /><Probe /></LanguageProvider>,
    ));
    await act(async () => { await Promise.resolve(); });
}
const shown = () => host.querySelector("#locale")?.textContent;

beforeEach(() => {
    localStorage.clear();
    document.cookie = "kima-hub-language=; Max-Age=0; Path=/";
    mocks.user = { id: "user-1" };
    mocks.accountLanguage = null;
    mocks.getSettings.mockReset().mockImplementation(async () => ({ language: mocks.accountLanguage }));
    mocks.setAccountLanguage.mockReset().mockResolvedValue({});
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
});

describe("AccountLanguageSync", () => {
    it("applies the account's language at sign-in without saving it back", async () => {
        mocks.accountLanguage = "fr";
        await render();
        expect(shown()).toBe("fr");
        expect(localStorage.getItem("kima-hub-language")).toBe("fr");
        expect(mocks.setAccountLanguage).not.toHaveBeenCalled();
    });

    it("lets the account win over this browser's earlier choice", async () => {
        localStorage.setItem("kima-hub-language", "nl");
        mocks.accountLanguage = "de";
        await render();
        expect(shown()).toBe("de");
    });

    it("gives an account without a language this browser's choice", async () => {
        localStorage.setItem("kima-hub-language", "es");
        await render();
        expect(mocks.setAccountLanguage).toHaveBeenCalledWith("es");
    });

    it("leaves an account without a language alone when this browser never chose one", async () => {
        await render();
        expect(mocks.setAccountLanguage).not.toHaveBeenCalled();
    });

    it("saves every later pick to the account", async () => {
        await render();
        await act(async () => pick("de"));
        expect(mocks.setAccountLanguage).toHaveBeenCalledWith("de");
    });

    it("keeps a language picked while the account's language is still loading", async () => {
        let answer!: (settings: { language: string }) => void;
        mocks.getSettings.mockReset().mockImplementation(
            () => new Promise(resolve => { answer = resolve; }),
        );
        await render();
        await act(async () => pick("de"));
        expect(mocks.setAccountLanguage).toHaveBeenCalledWith("de");
        await act(async () => { answer({ language: "fr" }); await Promise.resolve(); });
        await act(async () => { await Promise.resolve(); });
        expect(shown()).toBe("de");
        expect(localStorage.getItem("kima-hub-language")).toBe("de");
    });

    it("does nothing for someone who is not signed in", async () => {
        mocks.user = null;
        await render();
        await act(async () => pick("nl"));
        expect(mocks.getSettings).not.toHaveBeenCalled();
        expect(mocks.setAccountLanguage).not.toHaveBeenCalled();
    });
});
