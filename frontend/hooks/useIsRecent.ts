"use client";

import { useEffect, useState } from "react";

/**
 * Whether `timestamp` (ms since epoch) lies within the last `windowMs`. It turns
 * false on its own when the window passes, instead of only on the next re-render
 * (reading the clock during render never re-renders by itself).
 */
export function useIsRecent(timestamp: number | null, windowMs: number): boolean {
    const [expired, setExpired] = useState<number | null>(null);

    useEffect(() => {
        if (timestamp === null) return;
        const id = window.setTimeout(
            () => setExpired(timestamp),
            Math.max(0, timestamp + windowMs - Date.now()),
        );
        return () => window.clearTimeout(id);
    }, [timestamp, windowMs]);

    return timestamp !== null && expired !== timestamp;
}
