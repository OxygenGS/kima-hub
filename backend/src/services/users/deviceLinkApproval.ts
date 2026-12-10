/**
 * Device-link requests waiting for their owner. A right code does not hand out a key by itself: the app's request is
 * held here until the signed-in owner of the code answers. Held in memory: one backend process, and a restart just
 * drops the waiters.
 */

/** What a held request is told: the owner's ruling, that nobody answered, that another request already waits, or that it went away. */
export type Outcome = "approved" | "denied" | "no-answer" | "already-waiting" | "gone";

type EndOfWait = "approved" | "denied" | "no-answer";

/** How a held request ended, and what the owner chose with an approval. */
export interface Answer {
    outcome: Outcome;
    /**
     * The owner asked, at approval, that this device may administer. Only ever true together with
     * "approved", and only when the route found the approver allowed to give it (routes/deviceLink.ts).
     */
    adminRights: boolean;
}

const WAIT_MS = 45_000;

interface Waiter {
    deviceName: string;
    /** A number the device shows on its own screen, so the owner can tell it from another device using the same code. */
    pairingNumber: string | null;
    /** What kind of app the device says it is ("desktop", "android"), when it said so. */
    clientType: string | null;
    release: (outcome: Outcome, adminRights?: boolean) => void;
}

const waiting = new Map<string, Waiter>();

/**
 * Holds a request for `codeId` until its owner answers. A code holds one request at a time; a second is turned away.
 * When `gone` aborts (the app hung up), the request stops waiting and the code is free for the next one.
 */
export function waitForAnswer(
    codeId: string,
    deviceName: string,
    gone: AbortSignal,
    pairingNumber: string | null = null,
    clientType: string | null = null,
): Promise<Answer> {
    if (waiting.has(codeId)) return Promise.resolve({ outcome: "already-waiting", adminRights: false });
    return new Promise((resolve) => {
        const timer = setTimeout(() => endWait(codeId, "no-answer"), WAIT_MS);
        const release = (outcome: Outcome, adminRights = false) => {
            clearTimeout(timer);
            gone.removeEventListener("abort", dropWaiter);
            resolve({ outcome, adminRights: outcome === "approved" && adminRights });
        };
        const dropWaiter = () => {
            waiting.delete(codeId);
            release("gone");
        };
        gone.addEventListener("abort", dropWaiter);
        waiting.set(codeId, { deviceName, pairingNumber, clientType, release });
        if (gone.aborted) dropWaiter();
    });
}

function endWait(codeId: string, outcome: EndOfWait, adminRights = false): boolean {
    const held = waiting.get(codeId);
    if (!held) return false;
    waiting.delete(codeId);
    held.release(outcome, adminRights);
    return true;
}

/**
 * Lets the one held request for `codeId` through; false when nothing is held. `adminRights` is the
 * owner's choice that the device may administer; the caller has already decided it may be given.
 */
export const approve = (codeId: string, adminRights = false) => endWait(codeId, "approved", adminRights);

/** Refuses the one held request for `codeId`; false when nothing is held. */
export const deny = (codeId: string) => endWait(codeId, "denied");

/** The name the device gave, when a request for `codeId` is waiting. */
export function waitingDevice(codeId: string): string | null {
    return waiting.get(codeId)?.deviceName ?? null;
}

/** The pairing number the waiting device sent, when it sent one. */
export function waitingPairingNumber(codeId: string): string | null {
    return waiting.get(codeId)?.pairingNumber ?? null;
}

/** What kind of app the waiting device says it is, when it said so. */
export function waitingClientType(codeId: string): string | null {
    return waiting.get(codeId)?.clientType ?? null;
}
