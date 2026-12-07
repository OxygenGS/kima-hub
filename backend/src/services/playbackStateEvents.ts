import { eventBus } from "./eventBus";

/**
 * Tells the account's connected clients that its saved queue changed, so another device can follow
 * without polling. It carries no queue: a client that cares fetches the state. `updatedAt` is null
 * when the state was cleared. The device that made the change receives it too, and knows its own
 * write by the `updatedAt` the write answered with.
 */
export function announcePlaybackState(userId: string, updatedAt: Date | null, changedBy: string | null): void {
    eventBus.emit({
        type: "playback-state:updated",
        userId,
        payload: { updatedAt: updatedAt ? updatedAt.toISOString() : null, changedBy },
    });
}
