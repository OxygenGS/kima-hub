/**
 * The account (every 30 s) and feature flags (every 60 s) refresh in the
 * background. An unchanged answer must keep the same object, so the refresh
 * does not re-render every consumer of these contexts.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const features = vi.hoisted(() => ({ value: { musicCNN: true, vibeEmbeddings: false, audiobookshelfEnabled: true } }));
vi.mock("@/lib/api", () => ({ api: { getFeatures: vi.fn(async () => ({ ...features.value })) } }));
vi.mock("@/lib/auth-context", async (original) => ({
    ...(await original<typeof import("@/lib/auth-context")>()),
    useAuth: () => ({ isAuthenticated: true }),
}));

import { keepUserIfUnchanged } from "@/lib/auth-context";
import { FeaturesProvider, useFeatures } from "@/lib/features-context";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => { vi.useRealTimers(); });

it("keeps the previous user object when a refresh returns the same account", () => {
    const previous = { id: "u1", username: "ann", role: "user", canDownloadTracks: true };
    expect(keepUserIfUnchanged(previous, { ...previous })).toBe(previous);
    const changed = { ...previous, canDownloadTracks: false };
    expect(keepUserIfUnchanged(previous, changed)).toBe(changed);
    expect(keepUserIfUnchanged(previous, null)).toBeNull();
    expect(keepUserIfUnchanged(null, previous)).toBe(previous);
});

it("an unchanged feature refresh does not re-render consumers; a change does", async () => {
    vi.useFakeTimers();
    let renders = 0;
    let latest: ReturnType<typeof useFeatures> | null = null;
    function Consumer() {
        latest = useFeatures();
        renders++;
        return null;
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(<FeaturesProvider><Consumer /></FeaturesProvider>); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(latest!.loading).toBe(false);
    const settled = renders;

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(renders).toBe(settled);

    features.value = { ...features.value, vibeEmbeddings: true };
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(renders).toBe(settled + 1);
    expect(latest!.vibeEmbeddings).toBe(true);

    act(() => root.unmount());
    host.remove();
});
