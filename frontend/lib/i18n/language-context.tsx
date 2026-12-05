"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    use,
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
/** Set once a write fails (quota, private mode): storage then no longer holds the choice. */
let storageWriteFailed = false;

function readStoredLocale(): Locale | null {
    if (storageWriteFailed) return memoryLocale;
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
    if (storageWriteFailed) return memoryLocale !== null;
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
        return false;
    }
}

// Start fetching the page's language as soon as this module runs in the
// browser, before React hydrates: the one the server rendered (<html lang>),
// and a saved choice if that differs.
if (typeof window !== "undefined") {
    const rendered = document.documentElement.lang;
    if (isLocale(rendered)) ensureLoaded(rendered);
    const stored = readStoredLocale();
    if (stored) ensureLoaded(stored);
}

const tableReady = new Map<Locale, Promise<void>>();

/**
 * One stable promise per language for React's use(): it waits for the table
 * and never rejects, so a failed download renders English instead of an error.
 */
function whenTableReady(locale: Locale): Promise<void> {
    let ready = tableReady.get(locale);
    if (!ready) {
        ready = loadTranslations(locale).catch(() => undefined);
        tableReady.set(locale, ready);
    }
    return ready;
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
    /** A table to register up front (tests); pages load it from its chunk. */
    initialTable?: Partial<Record<TranslationKey, string>>;
}

export function LanguageProvider({ children, initialLocale = "en", initialTable }: LanguageProviderProps) {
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
            storageWriteFailed = true;
            // The choice remains active in this tab even if storage is blocked.
        }
        writeCookie(next);
        notifyChange();
        ensureLoaded(next);
        if (!options?.automatic) choiceListeners.forEach((listener) => listener(next));
    }, []);

    const t = useCallback((key: TranslationKey) => translate(locale, key), [locale]);
    const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

    return (
        <LanguageContext.Provider value={value}>
            <TableGate locale={initialLocale}>{children}</TableGate>
        </LanguageContext.Provider>
    );
}

/**
 * Holds the page until the rendered language's table is present, on the server
 * and before hydration, so both write the same text: no English first. The
 * table is a separate, immutable chunk the browser caches. Kept free of other
 * hooks: suspending next to them during hydration trips React.
 */
function TableGate({ locale, children }: { locale: Locale; children: ReactNode }) {
    if (!isTranslationLoaded(locale)) use(whenTableReady(locale));
    return children;
}

export function useLanguage(): LanguageContextValue {
    const context = useContext(LanguageContext);
    if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
    return context;
}
