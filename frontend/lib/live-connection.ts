/**
 * Whether the live-update stream (SSE) is connected right now. Pollers that
 * also receive SSE wake hints, such as the Connect heartbeat, can slow down
 * while it is, because a wake reaches them without waiting for the next poll.
 */
type Listener = (connected: boolean) => void;

let connected = false;
const listeners = new Set<Listener>();

export function isLiveConnected(): boolean {
    return connected;
}

export function setLiveConnected(next: boolean): void {
    if (next === connected) return;
    connected = next;
    listeners.forEach((listener) => {
        try {
            listener(next);
        } catch {
            // A failing listener must not stop the others.
        }
    });
}

export function subscribeLiveConnection(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
