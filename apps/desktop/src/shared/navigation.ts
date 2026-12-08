/**
 * Where a link may lead. The window shows the chosen server and nothing else: a page of that server
 * loads, any other web address opens in the system's browser, and everything else is refused.
 */
import { originOf } from "./address";

export type Verdict = "load" | "external" | "refuse";

export function judgeNavigation(target: string, server: string): Verdict {
    let url: URL;
    try {
        url = new URL(target);
    } catch {
        return "refuse";
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        // mailto: is something a system knows what to do with; file:, javascript:, data: and the rest are not.
        return url.protocol === "mailto:" ? "external" : "refuse";
    }
    if (url.username || url.password) return "refuse";
    if (url.origin !== originOf(server)) return "external";
    // Behind a reverse proxy that serves Kima under a path, the rest of that host is not Kima.
    const prefix = new URL(server).pathname;
    return url.pathname === prefix.replace(/\/$/, "") || url.pathname.startsWith(prefix) ? "load" : "external";
}

/** What a page may ask the system for. Kima needs none of these to play music. */
export function allowsPermission(permission: string): boolean {
    // Media keys and the media overlay come from the engine itself and ask nothing; full screen is
    // for the full-screen player; the clipboard write is the "copy link" button.
    return permission === "fullscreen" || permission === "clipboard-sanitized-write" || permission === "mediaKeySystem";
}

/**
 * Reads a `kimahub://` link. Only one shape means something in this version: `kimahub://open`,
 * which brings the window forward. Anything else is ignored, so a link cannot steer the shell.
 */
export function readAppLink(link: string): "open" | null {
    try {
        const url = new URL(link);
        return url.protocol === "kimahub:" && (url.hostname === "open" || url.hostname === "") ? "open" : null;
    } catch {
        return null;
    }
}
