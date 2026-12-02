/**
 * The top bar's "recent pending download" mark clears by itself after 30 s,
 * not only when something else happens to re-render the bar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { useIsRecent } from "@/hooks/useIsRecent";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function Probe({ at }: { at: number | null }) {
    return <span>{useIsRecent(at, 30_000) ? "recent" : "old"}</span>;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
});

describe("useIsRecent", () => {
    it("turns false on its own once the window passes", () => {
        act(() => root.render(<Probe at={Date.now()} />));
        expect(host.textContent).toBe("recent");
        act(() => { vi.advanceTimersByTime(29_000); });
        expect(host.textContent).toBe("recent");
        act(() => { vi.advanceTimersByTime(1_500); });
        expect(host.textContent).toBe("old");
    });

    it("is true again for a newer timestamp, and false without one", () => {
        const first = Date.now() - 40_000;
        act(() => root.render(<Probe at={first} />));
        act(() => { vi.advanceTimersByTime(0); });
        expect(host.textContent).toBe("old");
        act(() => root.render(<Probe at={Date.now()} />));
        expect(host.textContent).toBe("recent");
        act(() => root.render(<Probe at={null} />));
        expect(host.textContent).toBe("old");
    });
});
