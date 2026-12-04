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
import { isLocale, LOCALE_COOKIE } from "./locales";
import {
    isTranslationLoaded,
    loadTranslations,
    registerTranslations,
    translate,
    type Locale,
    type TranslationKey,
} from "./translations";

const STORAGE_KEY = LOCALE_COOKIE;
const CHANGE_EVENT = "kima-hub-language-change";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

// Browsers that refuse localStorage can still change language for this tab.
// The preference is intentionally not persisted when storage is unavailable.
let memoryLocale: Locale | null = null;

function readStoredLocale(): Locale | null {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        return isLocale(stored) ? stored : null;
    } catch {
        return memoryLocale;
    }
}

/** The saved choice, or `fallback`: the language the server rendered when this browser made none. */
function readChosenLocale(fallback: Locale): Locale {
    return readStoredLocale() ?? fallback;
}

function readCookieLocale(): string | null {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${STORAGE_KEY}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
}

/** Mirror an explicit choice into a cookie so the server renders the next page in it. */
function writeCookie(locale: Locale): void {
    try {
        document.cookie = `${STORAGE_KEY}=${locale}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`;
    } catch {
        // Without cookies the client still switches after loading the table.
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
function readLocale(fallback: Locale = "en"): Locale {
    if (typeof window === "undefined") return fallback;
    const chosen = readChosenLocale(fallback);
    return isTranslationLoaded(chosen) ? chosen : "en";
}

/** The language explicitly saved in this browser, if any (even while its table is still loading). */
export function readSavedLocale(): Locale | null {
    if (typeof window === "undefined") return null;
    return readStoredLocale();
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
// before React mounts. The server normally sends that table along already.
if (typeof window !== "undefined") {
    const stored = readStoredLocale();
    if (stored) ensureLoaded(stored);
}

function subscribe(listener: () => void): () => void {
    // Another tab may pick a language whose table this tab has not fetched yet.
    const onStorage = () => {
        const stored = readStoredLocale();
        if (stored) ensureLoaded(stored);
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

type ChoiceListener = (locale: Locale) => void;
const choiceListeners = new Set<ChoiceListener>();

/**
 * Hear about languages a person picks in this browser (not ones Kima applied
 * automatically). Used to save the choice to the signed-in account.
 */
export function onLocaleChosen(listener: ChoiceListener): () => void {
    choiceListeners.add(listener);
    return () => {
        choiceListeners.delete(listener);
    };
}

interface SetLocaleOptions {
    /**
     * Applied by Kima (from the account or the browser), not picked by the
     * person: switch here, but do not save it to the account.
     */
    automatic?: boolean;
}

interface LanguageContextValue {
    locale: Locale;
    setLocale: (locale: Locale, options?: SetLocaleOptions) => void;
    t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** Locale from browser storage, available even outside LanguageProvider. */
export function useStoredLocale(): Locale {
    const context = useContext(LanguageContext);
    const stored = useSyncExternalStore(subscribe, () => readLocale(), () => "en" as Locale);
    return context?.locale ?? stored;
}

interface LanguageProviderProps {
    children: ReactNode;
    /** The language the server rendered: cookie, else Accept-Language. */
    initialLocale?: Locale;
    /** That language's table, so the first client render matches the server HTML. */
    initialTable?: Partial<Record<TranslationKey, string>>;
}

export function LanguageProvider({ children, initialLocale = "en", initialTable }: LanguageProviderProps) {
    // Register before the first render: hydration then reads the same text the server wrote.
    if (initialTable && !isTranslationLoaded(initialLocale)) registerTranslations(initialLocale, initialTable);

    const getSnapshot = useCallback(() => readLocale(initialLocale), [initialLocale]);
    const locale = useSyncExternalStore(subscribe, getSnapshot, () => initialLocale);

    useEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);

    // Choices saved before the cookie existed: copy them over once, so the
    // server renders the next page in that language too.
    useEffect(() => {
        const stored = readStoredLocale();
        if (stored && readCookieLocale() !== stored) writeCookie(stored);
    }, []);

    const setLocale = useCallback((next: Locale, options?: SetLocaleOptions) => {
        if (!isLocale(next)) return;
        memoryLocale = next;
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // The choice remains active in this tab even if storage is blocked.
        }
        writeCookie(next);
        notifyChange();
        ensureLoaded(next);
        if (!options?.automatic) choiceListeners.forEach((listener) => listener(next));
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
