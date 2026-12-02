"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
    COMMAND_PALETTE_OPEN_EVENT,
    commandPaletteShortcut,
    type CommandPaletteOpenDetail,
} from "@/lib/command-palette";

// The palette itself (actions, search, styles) is a separate chunk loaded on
// first use; only this listener ships with the layout.
const loadPalette = () => import("./CommandPalette");
const CommandPalette = lazy(loadPalette);

interface PaletteSession {
    id: number;
    query: string;
}

/**
 * Opens the command palette on ⌘K / Ctrl+K, on "/" outside text fields (unless
 * another handler already used it), and on the `kima:open-command-palette`
 * window event. Mount once in the authenticated layout.
 */
export function CommandPaletteHost() {
    const [session, setSession] = useState<PaletteSession | null>(null);
    const sessionRef = useRef<PaletteSession | null>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const counter = useRef(0);

    useEffect(() => {
        sessionRef.current = session;
    }, [session]);

    const open = useCallback((query = "") => {
        if (sessionRef.current) return;
        // Leave other modal dialogs in charge; Escape there must not close two layers.
        if (document.querySelector('[aria-modal="true"]')) return;
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        counter.current += 1;
        const next = { id: counter.current, query };
        sessionRef.current = next;
        setSession(next);
    }, []);

    const close = useCallback(() => {
        sessionRef.current = null;
        setSession(null);
        const opener = openerRef.current;
        openerRef.current = null;
        if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        const onOpen = (event: Event) => {
            const detail = (event as CustomEvent<CommandPaletteOpenDetail | undefined>).detail;
            open(typeof detail?.query === "string" ? detail.query : "");
        };
        const onKeyDown = (event: KeyboardEvent) => {
            const shortcut = commandPaletteShortcut(event);
            if (!shortcut) return;
            if (sessionRef.current) {
                // ⌘K toggles; "/" inside the open palette is just text.
                if (shortcut === "mod") {
                    event.preventDefault();
                    close();
                }
                return;
            }
            if (document.querySelector('[aria-modal="true"]')) return;
            event.preventDefault();
            open();
        };
        window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpen);
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpen);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [open, close]);

    // Warm the chunk when the browser is idle so the first open is instant.
    useEffect(() => {
        if (typeof window.requestIdleCallback !== "function") return;
        const handle = window.requestIdleCallback(() => { void loadPalette().catch(() => {}); }, { timeout: 8000 });
        return () => window.cancelIdleCallback?.(handle);
    }, []);

    if (!session) return null;
    return (
        <Suspense fallback={null}>
            <CommandPalette key={session.id} initialQuery={session.query} onClose={close} />
        </Suspense>
    );
}
