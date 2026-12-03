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
    /** Where the glow takes its colour from. */
    glowSource: GlowSource;
    /** The colour used when glowSource is "custom" (#rrggbb). */
    glowColor: string;
    /** The shape of the glow. All styles are static gradients: no blur, no animation. */
    glowStyle: GlowStyle;
    /** A barely visible film-grain texture over the glow. */
    grain: boolean;
}

export const GLOW_SOURCES = ["cover", "accent", "custom"] as const;
export type GlowSource = (typeof GLOW_SOURCES)[number];
export const GLOW_STYLES = ["soft", "spotlight", "aurora", "wash"] as const;
export type GlowStyle = (typeof GLOW_STYLES)[number];
export const GLOW_COLOR_DEFAULT = "#7c5cff";
/** Calm presets for a custom glow that read well on the dark background. */
export const GLOW_SWATCHES = [GLOW_COLOR_DEFAULT, "#3b82f6", "#14b8a6", "#22c55e", "#f59e0b", "#f43f5e", "#ec4899"] as const;

export const LAYOUT_PREFERENCES_KEY = "kima-hub-layout-preferences-v1";
const CHANGE = "kima-hub-layout-preferences-change";
export const AMBIENT_GLOW_DEFAULT = 14;
export const AMBIENT_GLOW_MAX = 40;
const DEFAULT: LayoutPreferences = {
    sidebarCollapsed: false,
    ambientGlow: AMBIENT_GLOW_DEFAULT,
    glowSource: "cover",
    glowColor: GLOW_COLOR_DEFAULT,
    glowStyle: "soft",
    grain: false,
};
let fallback = DEFAULT;

function clampGlow(value: unknown, otherwise: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return otherwise;
    return Math.round(Math.min(AMBIENT_GLOW_MAX, Math.max(0, value)));
}

function pick<T extends string>(value: unknown, allowed: readonly T[], otherwise: T): T {
    return typeof value === "string" && (allowed as readonly string[]).includes(value) ? value as T : otherwise;
}

function cleanColor(value: unknown, otherwise: string): string {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : otherwise;
}

function normalize(value: Record<string, unknown>, base: LayoutPreferences): LayoutPreferences {
    return {
        sidebarCollapsed: typeof value.sidebarCollapsed === "boolean" ? value.sidebarCollapsed : base.sidebarCollapsed,
        ambientGlow: clampGlow(value.ambientGlow, base.ambientGlow),
        glowSource: pick(value.glowSource, GLOW_SOURCES, base.glowSource),
        glowColor: cleanColor(value.glowColor, base.glowColor),
        glowStyle: pick(value.glowStyle, GLOW_STYLES, base.glowStyle),
        grain: typeof value.grain === "boolean" ? value.grain : base.grain,
    };
}

export function readLayoutPreferences(): LayoutPreferences {
    if (typeof window === "undefined") return DEFAULT;
    try {
        const raw = window.localStorage.getItem(LAYOUT_PREFERENCES_KEY);
        if (!raw) return fallback;
        const value = JSON.parse(raw);
        if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT;
        return normalize(value, DEFAULT);
    } catch {
        return fallback;
    }
}

export function updateLayoutPreferences(patch: Partial<LayoutPreferences>): void {
    if (typeof window === "undefined") return;
    const old = readLayoutPreferences();
    const next = normalize(patch as Record<string, unknown>, old);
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
const snapshotSource = (): GlowSource => readLayoutPreferences().glowSource;
const snapshotColor = (): string => readLayoutPreferences().glowColor;
const snapshotStyle = (): GlowStyle => readLayoutPreferences().glowStyle;
const snapshotGrain = (): boolean => readLayoutPreferences().grain;

export function useLayoutPreferences() {
    const sidebarCollapsed = useSyncExternalStore(subscribe, snapshotCollapsed, () => DEFAULT.sidebarCollapsed);
    const ambientGlow = useSyncExternalStore(subscribe, snapshotGlow, () => DEFAULT.ambientGlow);
    const setSidebarCollapsed = useCallback((value: boolean) => updateLayoutPreferences({ sidebarCollapsed: value }), []);
    const setAmbientGlow = useCallback((value: number) => updateLayoutPreferences({ ambientGlow: value }), []);
    return { sidebarCollapsed, ambientGlow, setSidebarCollapsed, setAmbientGlow };
}

/** The glow look: colour source, custom colour, shape and grain. */
export function useGlowPreferences() {
    const glowSource = useSyncExternalStore(subscribe, snapshotSource, () => DEFAULT.glowSource);
    const glowColor = useSyncExternalStore(subscribe, snapshotColor, () => DEFAULT.glowColor);
    const glowStyle = useSyncExternalStore(subscribe, snapshotStyle, () => DEFAULT.glowStyle);
    const grain = useSyncExternalStore(subscribe, snapshotGrain, () => DEFAULT.grain);
    return { glowSource, glowColor, glowStyle, grain };
}
