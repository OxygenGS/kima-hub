import { useSyncExternalStore } from "react";

/**
 * The song preview that is playing right now, if any, so the player can say so. A preview runs in its own
 * page-level audio element (hooks/usePreview); without this, the player kept showing the paused main track
 * while a different song played.
 */
export interface ActivePreview {
    id: string;
    title: string | null;
    artist: string | null;
    /** False while the preview is still loading. */
    playing: boolean;
    stop: () => void;
}

let active: ActivePreview | null = null;
const listeners = new Set<() => void>();

function emit() {
    for (const listener of listeners) listener();
}

export function setActivePreview(next: ActivePreview | null) {
    active = next;
    emit();
}

/** Clears the preview only when it is still `id`, so a late clear never removes a newer one. */
export function clearActivePreview(id: string) {
    if (active?.id !== id) return;
    active = null;
    emit();
}

export function getActivePreview() {
    return active;
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useActivePreview(): ActivePreview | null {
    return useSyncExternalStore(subscribe, getActivePreview, () => null);
}
