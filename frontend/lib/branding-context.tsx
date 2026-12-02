"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from "react";

export interface InstanceBranding {
    name: string;
    tagline: string;
    accentColor: string;
    backgroundColor: string;
    logoUrl: string;
    faviconUrl: string;
    hasCustomLogo: boolean;
    hasCustomFavicon: boolean;
}

export const DEFAULT_BRANDING: InstanceBranding = {
    name: "Kima",
    tagline: "Your music, your way",
    accentColor: "#fca200",
    backgroundColor: "#0a0a0a",
    logoUrl: "/assets/images/kima.webp",
    faviconUrl: "/favicon.ico",
    hasCustomLogo: false,
    hasCustomFavicon: false,
};

interface BrandingContextValue {
    branding: InstanceBranding;
    refreshBranding: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

function mixHex(base: string, target: string, ratio: number): string {
    const blend = [1, 3, 5].map((pos) => {
        const a = parseInt(base.slice(pos, pos + 2), 16);
        const b = parseInt(target.slice(pos, pos + 2), 16);
        return Math.round(a * (1 - ratio) + b * ratio).toString(16).padStart(2, "0");
    });
    return "#" + blend.join("");
}

/** Relative luminance of a six-digit sRGB color (WCAG 2.x). */
function relativeLuminance(hex: string): number {
    const rgb = [1, 3, 5].map((pos) => {
        const value = parseInt(hex.slice(pos, pos + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

/**
 * Choose accent button text meeting at least WCAG AA contrast (4.5:1).
 * Black reaches that threshold at luminance >= 0.175; white works below it.
 */
export function brandContrastColor(hex: string): "#000000" | "#ffffff" {
    return relativeLuminance(hex) >= 0.175 ? "#000000" : "#ffffff";
}

/** Contrast of standard primary body text against the configured page background. */
export function brandingBackgroundTextContrast(backgroundHex: string): number {
    const background = relativeLuminance(backgroundHex);
    const foreground = relativeLuminance("#e5e5e5");
    return (Math.max(background, foreground) + 0.05) /
        (Math.min(background, foreground) + 0.05);
}

function contrastRatio(a: string, b: string): number {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Accent-tinted text (active navigation, eyebrows, selected chips) that stays
 * readable: the accent lightened toward white until it reaches WCAG AA
 * (4.5:1) on the strongest accent tint over the page background. Bright
 * accents stay close to themselves; dark accents are lifted.
 */
export function brandTextColor(accent: string, background: string): string {
    const tintedSurface = mixHex(background, accent, 0.24);
    for (let step = 7; step <= 20; step++) {
        const candidate = mixHex(accent, "#ffffff", step * 0.05);
        if (contrastRatio(candidate, tintedSurface) >= 4.5 && contrastRatio(candidate, background) >= 4.5) {
            return candidate;
        }
    }
    return "#ffffff";
}

function applyTheme(branding: InstanceBranding) {
    const root = document.documentElement;
    const accent = branding.accentColor;
    const background = branding.backgroundColor;

    root.style.setProperty("--color-brand", accent);
    root.style.setProperty("--color-brand-hover", mixHex(accent, "#000000", 0.10));
    root.style.setProperty("--color-brand-light", mixHex(accent, "#ffffff", 0.20));
    root.style.setProperty("--color-brand-dark", mixHex(accent, "#000000", 0.18));
    root.style.setProperty("--color-brand-contrast", brandContrastColor(accent));
    root.style.setProperty("--color-brand-text", brandTextColor(accent, background));

    root.style.setProperty("--bg-primary", background);
    root.style.setProperty("--bg-secondary", mixHex(background, "#ffffff", 0.025));
    root.style.setProperty("--bg-tertiary", mixHex(background, "#ffffff", 0.05));
    root.style.setProperty("--bg-hover", mixHex(background, "#ffffff", 0.08));
    root.style.setProperty("--bg-active", mixHex(background, "#ffffff", 0.10));
}

export function BrandingProvider({ children }: { children: ReactNode }) {
    const [branding, setBranding] = useState<InstanceBranding>(DEFAULT_BRANDING);

    const refreshBranding = useCallback(async () => {
        const response = await fetch("/api/branding", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load instance branding");
        const config = await response.json() as InstanceBranding;
        setBranding(config);
    }, []);

    useEffect(() => {
        let mounted = true;
        // Resolve asynchronously inside the effect; avoid a synchronous state
        // transition while React is committing the initial render.
        void fetch("/api/branding", { cache: "no-store" })
            .then((response) => response.ok ? response.json() as Promise<InstanceBranding> : Promise.reject())
            .then((config) => { if (mounted) setBranding(config); })
            .catch(() => {});
        const onFocus = () => void refreshBranding().catch(() => {});
        window.addEventListener("focus", onFocus);
        return () => {
            mounted = false;
            window.removeEventListener("focus", onFocus);
        };
    }, [refreshBranding]);

    useEffect(() => {
        applyTheme(branding);
        document.title = branding.name + " - Your Music";

        // Browser favicons are served without auth; replacing the icon link also
        // works for an already-open tab after the administrator changes it.
        const previous = document.querySelector<HTMLLinkElement>('link[data-instance-branding="true"]');
        previous?.remove();
        const link = document.createElement("link");
        link.rel = "icon";
        link.href = branding.faviconUrl;
        link.dataset.instanceBranding = "true";
        document.head.appendChild(link);
        return () => link.remove();
    }, [branding]);

    const value = useMemo(() => ({ branding, refreshBranding }), [branding, refreshBranding]);

    return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

const FALLBACK_CONTEXT: BrandingContextValue = {
    branding: DEFAULT_BRANDING,
    refreshBranding: async () => {},
};

/** Outside a BrandingProvider (isolated renders, error boundaries) the
 * defaults apply instead of crashing the navigation chrome. */
export function useBranding(): BrandingContextValue {
    return useContext(BrandingContext) ?? FALLBACK_CONTEXT;
}
