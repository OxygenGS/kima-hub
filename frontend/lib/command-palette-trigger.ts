/**
 * Slot for the ⌘K command palette (features/command-palette, built separately).
 *
 * Triggers in the sidebar and the mobile header dispatch this event. The
 * palette listens for it on window and calls event.preventDefault() to signal
 * that it opened. While no palette handles the event, the trigger falls back
 * to the search field, so the button is never dead.
 */
export const OPEN_COMMAND_PALETTE_EVENT = "kima:open-command-palette";

/** Asks the command palette to open; true when a listener handled it. */
export function requestCommandPalette(): boolean {
    if (typeof window === "undefined") return false;
    const event = new CustomEvent(OPEN_COMMAND_PALETTE_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
}

/** Moves focus to the app's search field (the desktop utility bar or mobile header). */
export const FOCUS_SEARCH_EVENT = "kima:focus-search";

export function openPaletteOrSearch(): void {
    if (requestCommandPalette()) return;
    window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
}
