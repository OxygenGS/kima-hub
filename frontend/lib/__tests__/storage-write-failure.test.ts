/**
 * When storage reads work but writes throw (quota exceeded, Safari private
 * mode), a setting changed in this tab must still take effect for the session
 * instead of reading back the stale or missing stored value.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("quota", "QuotaExceededError");
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
});

describe("settings survive a failing storage write", () => {
    it("keeps the chosen text case and Browse visibility", async () => {
        const { readUiPreferences, updateUiPreferences } = await import("../ui-preferences");
        updateUiPreferences({ textCase: "original", hideBrowse: true });
        expect(readUiPreferences()).toEqual({ textCase: "original", hideBrowse: true });
    });

    it("keeps the chosen audiobook speed", async () => {
        const { readAudiobookSpeed, setAudiobookSpeed } = await import("../audiobook-speed");
        setAudiobookSpeed(1.5);
        expect(readAudiobookSpeed()).toBe(1.5);
    });

    it("keeps the chosen interface language as this browser's saved choice", async () => {
        const React = await import("react");
        const { act } = React;
        const { createRoot } = await import("react-dom/client");
        const { LanguageProvider, useLanguage, readSavedLocale, hasStoredLocalePreference } =
            await import("../i18n/language-context");
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

        let setLocale: ReturnType<typeof useLanguage>["setLocale"] = () => {};
        function Probe() {
            setLocale = useLanguage().setLocale;
            return null;
        }
        const host = document.createElement("div");
        const root = createRoot(host);
        await act(async () => root.render(React.createElement(LanguageProvider, null, React.createElement(Probe))));
        expect(hasStoredLocalePreference()).toBe(false);
        await act(async () => setLocale("de"));
        expect(readSavedLocale()).toBe("de");
        expect(hasStoredLocalePreference()).toBe(true);
        await act(async () => root.unmount());
    });
});
