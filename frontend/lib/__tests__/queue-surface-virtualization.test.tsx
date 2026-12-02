/**
 * A long queue renders only the rows near the viewport, keeps every row's place
 * in the list for screen readers, keeps the focused row mounted and leaves rows
 * alone when only playback changes.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueueSurface, QUEUE_VIRTUALIZE_THRESHOLD, type QueueSurfaceProps } from "@/features/queue/QueueSurface";
import type { Track } from "@/lib/audio-state-context";
import { translate } from "@/lib/i18n/translations";

vi.mock("@/lib/i18n/language-context", () => {
    const t = (key: string) => translate("en", key as Parameters<typeof translate>[1]);
    return { useLanguage: () => ({ locale: "en", t }) };
});
vi.mock("@/lib/api", () => ({ api: { getCoverArtUrl: (cover: string) => `/art/${cover}` } }));
vi.mock("@/components/ui/CachedImage", () => ({ CachedImage: () => null }));
vi.mock("next/link", () => ({ default: ({ children, prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean }) => <a {...props} data-prefetch={String(prefetch)}>{children}</a> }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let scroller: HTMLElement;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    // happy-dom has no layout: give the app's scroll container a viewport size.
    scroller = document.createElement("main");
    scroller.id = "main-content";
    Object.defineProperty(scroller, "offsetHeight", { configurable: true, value: 800 });
    Object.defineProperty(scroller, "offsetWidth", { configurable: true, value: 1000 });
    host = document.createElement("div");
    scroller.appendChild(host);
    document.body.appendChild(scroller);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); scroller.remove(); });

function makeQueue(size: number): Track[] {
    return Array.from({ length: size }, (_, i) => ({
        id: `t${i}`, title: `Track ${i}`, duration: 180,
        artist: { id: "a", name: "Artist" }, album: { id: "b", title: "Album" },
    }));
}
function props(queue: Track[], overrides: Partial<QueueSurfaceProps> = {}): QueueSurfaceProps {
    return {
        queue, currentIndex: 0, currentIsActive: true, isPlaying: true,
        onToggleCurrent: vi.fn(), onPlay: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onClear: vi.fn(), onBrowse: vi.fn(),
        ...overrides,
    };
}
function render(p: QueueSurfaceProps) { act(() => root.render(<QueueSurface {...p} />)); }
function rows() { return Array.from(host.querySelectorAll<HTMLLIElement>("[data-queue-index]")); }

describe("virtualized queue", () => {
    it("renders a bounded window of a 3,000-track queue with list positions", () => {
        render(props(makeQueue(3000)));
        const rendered = rows();
        expect(rendered.length).toBeGreaterThan(0);
        expect(rendered.length).toBeLessThan(100);
        expect(rendered[0].dataset.queueIndex).toBe("1");
        expect(rendered[0].getAttribute("aria-posinset")).toBe("1");
        expect(rendered[0].getAttribute("aria-setsize")).toBe("2999");
        expect(host.querySelector("ol")?.style.height).not.toBe("");
    });

    it("keeps short queues fully rendered without virtual positioning", () => {
        render(props(makeQueue(QUEUE_VIRTUALIZE_THRESHOLD)));
        expect(rows()).toHaveLength(QUEUE_VIRTUALIZE_THRESHOLD - 1);
        expect(rows()[0].getAttribute("aria-setsize")).toBeNull();
    });

    it("dispatches row actions to the page's latest callbacks", () => {
        const first = props(makeQueue(500));
        render(first);
        const latest = props(first.queue);
        render(latest);
        const play = host.querySelector<HTMLButtonElement>('button[aria-label="Play: Track 3"]')!;
        const up = host.querySelector<HTMLButtonElement>('button[aria-label="Move up: Track 1"]')!;
        const down = host.querySelector<HTMLButtonElement>('button[aria-label="Move down: Track 2"]')!;
        expect(up.disabled).toBe(true);
        act(() => { play.click(); down.click(); });
        expect(first.onPlay).not.toHaveBeenCalled();
        expect(latest.onPlay).toHaveBeenCalledWith(3);
        expect(latest.onMove).toHaveBeenCalledWith(2, 1);
        act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove from queue: Track 4"]')!.click());
        expect(latest.onRemove).toHaveBeenCalledWith(4);
    });

    it("keeps the row with keyboard focus mounted", () => {
        const p = props(makeQueue(3000));
        render(p);
        const button = host.querySelector<HTMLButtonElement>('button[aria-label="Play: Track 5"]')!;
        act(() => button.focus());
        expect(document.activeElement).toBe(button);
        // A re-render (e.g. the page's playback toggle) keeps the focused row and its focus.
        render({ ...p, isPlaying: false });
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Play: Track 5");
    });

    it("re-renders a 1,000 and 3,000 track queue quickly on a playback toggle", () => {
        for (const size of [1000, 3000]) {
            const queue = makeQueue(size);
            const fn = () => {};
            const p = (isPlaying: boolean): QueueSurfaceProps => ({
                queue, currentIndex: 0, currentIsActive: true, isPlaying,
                onToggleCurrent: fn, onPlay: fn, onMove: fn, onRemove: fn, onClear: fn, onBrowse: fn,
            });
            render(p(true));
            const start = performance.now();
            const runs = 10;
            for (let i = 0; i < runs; i++) render(p(i % 2 === 0));
            const perRender = (performance.now() - start) / runs;
            process.stderr.write(`\nqueue N=${size}: ${perRender.toFixed(1)} ms per re-render, ${rows().length} rows mounted`);
            // Unvirtualized, this was ~220 ms (1k) and ~740 ms (3k) per re-render in happy-dom.
            expect(perRender).toBeLessThan(100);
        }
    });
});
