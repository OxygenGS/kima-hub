/**
 * Guess limits: caps on wrong tries at a secret, counted per thing being guessed and never per address, which a client
 * can forge. Counters live in memory: one backend process, and a restart resets them.
 */

import { createHash } from "crypto";

/** The tries taken so far at one secret, and when that count ends. */
interface Counter {
    tries: number;
    endsAt: number;
}

/** A fixed-size stand-in for a subject, so a counter's memory does not depend on how long a made-up username is. */
const fingerprint = (subject: string) => createHash("sha256").update(subject).digest("hex");

/**
 * The most counters one limit holds. Anyone can make up usernames without signing in, one counter each;
 * past this many the limit refuses names it has no counter for until old ones end, so memory stays bounded.
 */
export const MAX_GUESS_COUNTERS = 100_000;

export class GuessLimit {
    private readonly windows = new Map<string, Counter>();
    private nextSweepAt = 0;

    constructor(
        private readonly max: number,
        private readonly windowMs: number,
        private readonly maxCounters: number = MAX_GUESS_COUNTERS,
    ) {}

    /** How many counters are held. */
    get size(): number {
        return this.windows.size;
    }

    /** Takes one try at `subject`, or answers false when none are left. */
    take(rawSubject: string): boolean {
        const subject = fingerprint(rawSubject);
        const now = Date.now();
        this.dropFinished(now);
        const current = this.windows.get(subject);
        if (!current || current.endsAt <= now) {
            if (!current && this.windows.size >= this.maxCounters) {
                this.nextSweepAt = 0;
                this.dropFinished(now);
                if (this.windows.size >= this.maxCounters) return false;
            }
            this.windows.set(subject, { tries: 1, endsAt: now + this.windowMs });
            return true;
        }
        if (current.tries >= this.max) return false;
        current.tries++;
        return true;
    }

    /** True when no tries are left at `subject`; takes nothing. */
    isExhausted(rawSubject: string): boolean {
        const current = this.windows.get(fingerprint(rawSubject));
        return !!current && current.endsAt > Date.now() && current.tries >= this.max;
    }

    /** Forgets counters whose window has ended, at most once per window, so the work stays small. */
    private dropFinished(now: number): void {
        if (now < this.nextSweepAt) return;
        this.nextSweepAt = now + this.windowMs;
        for (const [subject, counter] of this.windows) {
            if (counter.endsAt <= now) this.windows.delete(subject);
        }
    }

    /** The try turned out right, so it was no wrong guess. */
    giveBack(subject: string): void {
        const current = this.windows.get(fingerprint(subject));
        if (current && current.tries > 0) current.tries--;
    }
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Passwords and two-factor codes at web login, per username. */
export const webLoginGuesses = new GuessLimit(20, FIFTEEN_MINUTES);

/** Passwords over Subsonic, per username: its own count, apart from web login. */
export const subsonicGuesses = new GuessLimit(20, FIFTEEN_MINUTES);

/** A hash no password matches, so a username that does not exist costs a compare like one that does. */
const DUMMY_HASH = "$2b$10$invalidhashfortimingsafety.00000000000000000000";

/** How many compares for made-up usernames run at once. Node has four threads for bcrypt, files and DNS together. */
const MAX_UNKNOWN_USER_COMPARES = 2;
let unknownUserCompares = 0;

/**
 * The compare for a username that does not exist: always false, at the cost of a real one. No sign-in is
 * needed to ask for it, so a flood of made-up usernames used to fill every worker thread and stall the
 * whole server. Past the cap it answers at once; a real account's compare is never held up by these.
 */
export async function compareForUnknownUser(
    plainPassword: string,
    compare: (plain: string, hash: string) => Promise<boolean>,
): Promise<false> {
    if (unknownUserCompares >= MAX_UNKNOWN_USER_COMPARES) return false;
    unknownUserCompares++;
    try {
        await compare(plainPassword, DUMMY_HASH);
    } finally {
        unknownUserCompares--;
    }
    return false;
}
