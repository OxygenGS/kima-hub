"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_BRANDING } from "./branding-context";

/**
 * The instance accent as a concrete colour, for code that cannot use a CSS
 * variable (WebGL materials, canvas). It reads --color-brand from :root, which
 * applyTheme sets from Settings > Branding, and updates when it changes.
 */
export function readBrandColor(): string {
    if (typeof document === "undefined") return DEFAULT_BRANDING.accentColor;
    const value = getComputedStyle(document.documentElement).getPropertyValue("--color-brand").trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? value : DEFAULT_BRANDING.accentColor;
}

function subscribe(listener: () => void): () => void {
    const observer = new MutationObserver(listener);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
}

export function useBrandColor(): string {
    return useSyncExternalStore(subscribe, readBrandColor, () => DEFAULT_BRANDING.accentColor);
}
