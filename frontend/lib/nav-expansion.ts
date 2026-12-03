"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { NavArea } from "@/lib/navigation";

/**
 * Which sidebar areas the user opened or closed with the chevron. An area
 * without a stored choice follows the route: open while it is the active area.
 * Presentation only; stored in this browser and never sent to the server.
 */
export type NavExpansion = Partial<Record<NavArea, boolean>>;

export const NAV_EXPANSION_KEY = "kima-hub-nav-expansion-v1";
const CHANGE = "kima-hub-nav-expansion-change";
const EMPTY: NavExpansion = {};
/** Used when storage is unavailable, so toggles still work for the session. */
let fallback: NavExpansion = EMPTY;
let storageFailed = false;
let cachedRaw: string | null = null;
let cachedValue: NavExpansion = EMPTY;

function parse(raw: string): NavExpansion {
    try {
        const value = JSON.parse(raw);
        if (!value || typeof value !== "object" || Array.isArray(value)) return EMPTY;
        const out: NavExpansion = {};
        for (const [key, open] of Object.entries(value)) {
            if (typeof open === "boolean") out[key as NavArea] = open;
        }
        return out;
    } catch {
        return EMPTY;
    }
}

/** Stable snapshot: the same object until the stored value changes. */
export function readNavExpansion(): NavExpansion {
    if (typeof window === "undefined") return EMPTY;
    if (storageFailed) return fallback;
    let raw: string | null;
    try {
        raw = window.localStorage.getItem(NAV_EXPANSION_KEY);
    } catch {
        return fallback;
    }
    if (!raw) return EMPTY;
    if (raw !== cachedRaw) {
        cachedRaw = raw;
        cachedValue = parse(raw);
    }
    return cachedValue;
}

export function setNavAreaExpanded(area: NavArea, open: boolean): void {
    if (typeof window === "undefined") return;
    const next: NavExpansion = { ...readNavExpansion(), [area]: open };
    fallback = next;
    try {
        window.localStorage.setItem(NAV_EXPANSION_KEY, JSON.stringify(next));
    } catch {
        storageFailed = true; // session-only from here on
    }
    window.dispatchEvent(new Event(CHANGE));
}

function subscribe(listener: () => void): () => void {
    window.addEventListener("storage", listener);
    window.addEventListener(CHANGE, listener);
    return () => {
        window.removeEventListener("storage", listener);
        window.removeEventListener(CHANGE, listener);
    };
}

/** Whether an area's sub-pages are open: the stored choice, else open while active. */
export function useNavExpansion() {
    const expansion = useSyncExternalStore(subscribe, readNavExpansion, () => EMPTY);
    const isExpanded = useCallback((area: NavArea, active: boolean) => expansion[area] ?? active, [expansion]);
    return { isExpanded, setExpanded: setNavAreaExpanded };
}
