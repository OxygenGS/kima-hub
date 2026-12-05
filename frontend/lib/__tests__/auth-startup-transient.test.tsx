/**
 * A failure of the first /auth/me that is not a 401 (offline, backend
 * restarting, timeout) must not send someone with a stored session to the
 * login form: the check is retried while the app stays in its loading state.
 */
import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    pathname: "/",
    router: { push: vi.fn(), replace: vi.fn() },
    getCurrentUser: vi.fn(),
    get: vi.fn(),
    token: "stored-token" as string | null,
}));
vi.mock("next/navigation", () => ({
    useRouter: () => mocks.router,
    usePathname: () => mocks.pathname,
}));
vi.mock("@/lib/api", () => ({
    api: {
        getCurrentUser: mocks.getCurrentUser,
        get: mocks.get,
        getToken: () => mocks.token,
        getRefreshToken: () => mocks.token,
        clearToken: vi.fn(),
    },
}));
vi.mock("@/lib/query-client", () => ({ clearBrowserQueryCache: vi.fn() }));
vi.mock("@/lib/storage-keys", () => ({ clearAccountMediaStorage: vi.fn() }));

import { AuthProvider, useAuth } from "../auth-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alice = { id: "alice", username: "alice", role: "user", onboardingComplete: true };
let host: HTMLDivElement;
let root: Root;
let auth: ReturnType<typeof useAuth>;

function Probe() {
    const value = useAuth();
    useEffect(() => {
        auth = value;
    }, [value]);
    return null;
}

async function mount() {
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.pathname = "/";
    mocks.token = "stored-token";
    mocks.get.mockResolvedValue({ hasAccount: true });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
});

describe("startup session check", () => {
    it("retries a transient failure instead of redirecting a stored session to /login", async () => {
        mocks.getCurrentUser
            .mockRejectedValueOnce(Object.assign(new Error("Bad gateway"), { status: 502 }))
            .mockRejectedValueOnce(new TypeError("Failed to fetch"))
            .mockResolvedValueOnce(alice);
        await mount();

        expect(auth.isLoading).toBe(true);
        expect(auth.isAuthenticated).toBe(false);
        expect(mocks.router.push).not.toHaveBeenCalled();

        await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
        expect(mocks.getCurrentUser).toHaveBeenCalledTimes(2);
        expect(mocks.router.push).not.toHaveBeenCalled();

        await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
        expect(mocks.getCurrentUser).toHaveBeenCalledTimes(3);
        expect(auth.isAuthenticated).toBe(true);
        expect(auth.isLoading).toBe(false);
        expect(mocks.router.push).not.toHaveBeenCalled();
    });

    it("still sends an expired session (401) to the login page", async () => {
        mocks.getCurrentUser.mockRejectedValueOnce(Object.assign(new Error("Not authenticated"), { status: 401 }));
        await mount();
        expect(auth.isLoading).toBe(false);
        expect(mocks.router.push).toHaveBeenCalledWith("/login");
    });

    it("sends a visitor without any stored session to the login page even when offline", async () => {
        mocks.token = null;
        mocks.getCurrentUser.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        await mount();
        expect(auth.isLoading).toBe(false);
        expect(mocks.router.push).toHaveBeenCalledWith("/login");
    });

    it("stops retrying once unmounted", async () => {
        mocks.getCurrentUser.mockRejectedValue(Object.assign(new Error("Unavailable"), { status: 503 }));
        await mount();
        await act(async () => root.unmount());
        root = createRoot(host);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(mocks.getCurrentUser).toHaveBeenCalledTimes(1);
    });
});
