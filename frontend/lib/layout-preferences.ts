"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-device layout preferences: whether the desktop sidebar is collapsed to
 * an icon rail, and how strong the ambient album-art glow is. Presentation
 * only; stored in this browser and never sent to the server.
 */
export interface LayoutPreferences {
    sidebarCollapsed: boolean;
    /** Ambient glow strength in percent, 0 (off) to AMBIENT_GLOW_MAX. */
    ambientGlow: number;
}

export const LAYOUT_PREFERENCES_KEY = "kima-hub-layout-preferences-v1";
const CHANGE = "kima-hub-layout-preferences-change";
export const AMBIENT_GLOW_DEFAULT = 14;
export const AMBIENT_GLOW_MAX = 40;
const DEFAULT: LayoutPreferences = { sidebarCollapsed: false, ambientGlow: AMBIENT_GLOW_DEFAULT };
let fallback = DEFAULT;

function clampGlow(value: unknown, otherwise: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return otherwise;
    return Math.round(Math.min(AMBIENT_GLOW_MAX, Math.max(0, value)));
}

export function readLayoutPreferences(): LayoutPreferences {
    if (typeof window === "undefined") return DEFAULT;
    try {
        const raw = window.localStorage.getItem(LAYOUT_PREFERENCES_KEY);
        if (!raw) return fallback;
        const value = JSON.parse(raw);
        if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT;
        return {
            sidebarCollapsed: value.sidebarCollapsed === true,
            ambientGlow: clampGlow(value.ambientGlow, AMBIENT_GLOW_DEFAULT),
        };
    } catch {
        return fallback;
    }
}

export function updateLayoutPreferences(patch: Partial<LayoutPreferences>): void {
    if (typeof window === "undefined") return;
    const old = readLayoutPreferences();
    const next: LayoutPreferences = {
        sidebarCollapsed: typeof patch.sidebarCollapsed === "boolean" ? patch.sidebarCollapsed : old.sidebarCollapsed,
        ambientGlow: clampGlow(patch.ambientGlow, old.ambientGlow),
    };
    fallback = next;
    try { window.localStorage.setItem(LAYOUT_PREFERENCES_KEY, JSON.stringify(next)); } catch { /* session-only fallback */ }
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

const snapshotCollapsed = (): boolean => readLayoutPreferences().sidebarCollapsed;
const snapshotGlow = (): number => readLayoutPreferences().ambientGlow;

export function useLayoutPreferences() {
    const sidebarCollapsed = useSyncExternalStore(subscribe, snapshotCollapsed, () => DEFAULT.sidebarCollapsed);
    const ambientGlow = useSyncExternalStore(subscribe, snapshotGlow, () => DEFAULT.ambientGlow);
    const setSidebarCollapsed = useCallback((value: boolean) => updateLayoutPreferences({ sidebarCollapsed: value }), []);
    const setAmbientGlow = useCallback((value: number) => updateLayoutPreferences({ ambientGlow: value }), []);
    return { sidebarCollapsed, ambientGlow, setSidebarCollapsed, setAmbientGlow };
}
