import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../../../app/globals.css";
import { MobilePlayer } from "../../../components/player/MobilePlayer";
import { OverlayPlayer } from "../../../components/player/OverlayPlayer";
import { FullPlayer } from "../../../components/player/FullPlayer";
import { brandContrastColor, brandTextColor } from "../../../lib/branding-context";
import { state, defaults, calls, resetSoundLab } from "./mock-providers";

type Kind = "mobile" | "overlay" | "dock";
let generation = 0;
const root = createRoot(document.getElementById("player-root")!);
const view = (kind: Kind) => kind === "mobile" ? <MobilePlayer key={generation} />
    : kind === "overlay" ? <OverlayPlayer key={generation} />
    // The dock sits at the bottom of the app's right column; here it is pinned to the window.
    : <div key={generation} style={{ position: "fixed", left: 0, right: 0, bottom: 0 }}><FullPlayer /></div>;
const api = {
    mount(kind: Kind, patch: Partial<typeof defaults> = {}) {
        Object.assign(state, defaults, patch);
        resetSoundLab();
        calls.length = 0;
        generation++;
        flushSync(() => root.render(view(kind)));
    },
    /** The same CSS variables Settings > Branding writes (see applyTheme in lib/branding-context). */
    setAccent(accent: string, hover: string) {
        const style = document.documentElement.style;
        style.setProperty("--color-brand", accent);
        style.setProperty("--color-brand-hover", hover);
        style.setProperty("--color-brand-contrast", brandContrastColor(accent));
        style.setProperty("--color-on-brand", brandContrastColor(accent));
        style.setProperty("--color-brand-text", brandTextColor(accent, "#0a0a0a"));
    },
    calls,
};
(window as typeof window & { playerQa: typeof api }).playerQa = api;
