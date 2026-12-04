"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useSyncExternalStore,
    type ReactNode,
} from "react";
import { isLocale } from "./locales";
import {
    isTranslationLoaded,
    loadTranslations,
    translate,
    type Locale,
    type TranslationKey,
} from "./translations";

const STORAGE_KEY = "kima-hub-language";
const CHANGE_EVENT = "kima-hub-language-change";

// Browsers that refuse localStorage can still change language for this tab.
// The preference is intentionally not persisted when storage is unavailable.
let memoryLocale: Locale = "en";

function readChosenLocale(): Locale {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        return isLocale(stored) ? stored : "en";
    } catch {
        return memoryLocale;
    }
}

function notifyChange(): void {
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Fetch a chosen language's table, then let every subscriber switch to it. */
function ensureLoaded(locale: Locale): void {
    if (isTranslationLoaded(locale)) return;
    loadTranslations(locale).then(notifyChange, () => {
        // A failed chunk keeps the interface in English rather than half-translated.
    });
}

/**
 * The language the interface shows: the chosen one once its table is present.
 * Until then English, so the page never mixes a language with raw keys.
 */
function readLocale(): Locale {
    if (typeof window === "undefined") return "en";
    const chosen = readChosenLocale();
    return isTranslationLoaded(chosen) ? chosen : "en";
}

/** True once this browser has a saved language choice (public pages then respect it over the browser default). */
export function hasStoredLocalePreference(): boolean {
    if (typeof window === "undefined") return false;
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
        return false;
    }
}

// Start fetching a saved language as soon as this module runs in the browser,
// before React mounts, so the switch from the English first paint is short.
if (typeof window !== "undefined") ensureLoaded(readChosenLocale());

function subscribe(listener: () => void): () => void {
    // Another tab may pick a language whose table this tab has not fetched yet.
    const onStorage = () => {
        ensureLoaded(readChosenLocale());
        listener();
    };
    onStorage();
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE_EVENT, listener);
    return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(CHANGE_EVENT, listener);
    };
}

interface LanguageContextValue {
    locale: Locale;
    setLocale: (locale: Locale) => void;
    t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** Locale from browser storage, available even outside LanguageProvider. */
export function useStoredLocale(): Locale {
    return useSyncExternalStore(subscribe, readLocale, () => "en" as Locale);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
    // A stable English snapshot on the server avoids hydration differences.
    const locale = useStoredLocale();

    useEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);

    const setLocale = useCallback((next: Locale) => {
        if (!isLocale(next)) return;
        memoryLocale = next;
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // The choice remains active in this tab even if storage is blocked.
        }
        notifyChange();
        ensureLoaded(next);
    }, []);

    const t = useCallback((key: TranslationKey) => translate(locale, key), [locale]);
    const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

    return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
    const context = useContext(LanguageContext);
    if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
    return context;
}
