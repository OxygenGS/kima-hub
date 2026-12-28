/**
 * A progress save announces itself on the window. The lists that draw a book's or episode's place are
 * read again, so their bars move while listening. Real QueryClient; the stream itself stays closed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ isAuthenticated: false, user: null }) }));
vi.mock("@/lib/api", () => ({ api: {}, getApiBaseUrl: () => "" }));

import { useEventSource } from "@/hooks/useEventSource";
import { queryKeys } from "@/hooks/useQueries";
import { dispatchQueryEvent } from "@/lib/query-events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function Host() {
    useEventSource();
    return null;
}

let root: Root;
let host: HTMLDivElement;
let client: QueryClient;

const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

beforeEach(async () => {
    client = new QueryClient();
    for (const key of [
        queryKeys.audiobooks(),
        queryKeys.recentlyListened(10),
        queryKeys.podcasts(),
        queryKeys.audiobook("b-1"),
    ]) {
        client.setQueryData(key, []);
    }
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
        root.render(
            <QueryClientProvider client={client}>
                <Host />
            </QueryClientProvider>,
        );
    });
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
});

describe("progress saves refresh the lists that draw a place", () => {
    it("an audiobook save refreshes the audiobooks list and the home row", async () => {
        await act(async () => dispatchQueryEvent("audiobook-progress-updated"));

        expect(stale(queryKeys.audiobooks())).toBe(true);
        expect(stale(queryKeys.recentlyListened(10))).toBe(true);
        expect(stale(queryKeys.podcasts())).toBe(false);
        // The open book refreshes through its own listener.
        expect(stale(queryKeys.audiobook("b-1"))).toBe(false);
    });

    it("a podcast save refreshes the home row only", async () => {
        await act(async () => dispatchQueryEvent("podcast-progress-updated", { podcastId: "p", episodeId: "e" }));

        expect(stale(queryKeys.recentlyListened(10))).toBe(true);
        expect(stale(queryKeys.audiobooks())).toBe(false);
    });

    it("stops listening once unmounted", async () => {
        await act(async () => root.unmount());
        root = createRoot(host);

        dispatchQueryEvent("audiobook-progress-updated");

        expect(stale(queryKeys.audiobooks())).toBe(false);
    });
});
