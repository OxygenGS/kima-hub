/**
 * Two small parts of the settings that the installed apps lean on: the list of linked devices says
 * which app is behind a key, and changing the password can unlink them all, but only when asked.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(), setToken: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: mocks }));
const signedIn = vi.hoisted(() => ({ role: "user" }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { username: "listener", role: signedIn.role } }) }));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ t: (key: string) => key, locale: "en" }),
    useStoredLocale: () => "en",
}));
vi.mock("../../hooks/useTwoFactor", () => ({
    useTwoFactor: () => ({ twoFactorEnabled: false, load2FAStatus: () => {}, recoveryCodes: [] }),
}));
vi.mock("@/components/ui/Modal", () => ({ Modal: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("@/components/ui/CachedImage", () => ({ CachedImage: () => null }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a> }));

import { AccountSection } from "./AccountSection";
import { SubsonicSection } from "./SubsonicSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

async function render(node: React.ReactNode) {
    await act(async () => { root.render(node); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

function button(text: string) {
    return [...host.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => candidate.textContent === text)!;
}

/** Types into an input the way React notices. */
function type(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

describe("the list of linked devices", () => {
    it("says which app uses a key, and says nothing for a key no app has reported on", async () => {
        mocks.get.mockImplementation(async (path: string) =>
            path === "/api-keys"
                ? { apiKeys: [
                    { id: "1", name: "Pixel", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "android", clientVersion: "0.2.0" },
                    { id: "2", name: "Laptop", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "desktop", clientVersion: null },
                    { id: "3", name: "Symfonium", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: null, clientVersion: null },
                    { id: "4", name: "Later", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "watch", clientVersion: "1" },
                    { id: "5", name: "Old server", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null },
                ] }
                : { publicUrl: "https://kima.example" },
        );
        await render(<SubsonicSection />);

        const line = (name: string) =>
            [...host.querySelectorAll("p")].find((p) => p.textContent === name)!.nextElementSibling!.textContent!;
        expect(line("Pixel")).toMatch(/^Android app 0\.2\.0 · Created /);
        expect(line("Laptop")).toMatch(/^Desktop app · Created /);
        expect(line("Symfonium")).toMatch(/^Created /);
        // A kind of app this page does not know yet is shown as the app named itself.
        expect(line("Later")).toMatch(/^watch 1 · Created /);
        expect(line("Old server")).toMatch(/^Created /);
    });
});

describe("a key an app obtained for itself", () => {
    const keys = { apiKeys: [
        { id: "1", name: "Pixel", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "android", clientVersion: "0.3.0", scope: "app" },
        { id: "2", name: "Script", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: null, clientVersion: null, scope: "full" },
        { id: "3", name: "Study computer", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "desktop", clientVersion: "0.3.0", scope: "full" },
        { id: "4", name: "Laptop", createdAt: "2026-01-01T12:00:00.000Z", lastUsed: null, clientType: "desktop", clientVersion: "0.3.0", scope: "app" },
    ] };
    const line = (name: string) =>
        [...host.querySelectorAll("p")].find((p) => p.textContent === name)!.nextElementSibling!.textContent!;

    it("is marked for an administrator, who would otherwise expect it to administer", async () => {
        signedIn.role = "admin";
        mocks.get.mockImplementation(async (path: string) => (path === "/api-keys" ? keys : { publicUrl: "https://kima.example" }));
        try {
            await render(<SubsonicSection />);

            expect(line("Pixel")).toMatch(/ · No administrator rights$/);
            expect(line("Script")).not.toMatch(/administrator/i);
            // A desktop app an administrator gave the rights when approving its link says so; one without says that.
            expect(line("Study computer")).toMatch(/^Desktop app 0\.3\.0 · .* · Administrator rights$/);
            expect(line("Laptop")).toMatch(/ · No administrator rights$/);
        } finally {
            signedIn.role = "user";
        }
    });

    it("is not marked for a standard user, for whom no key administers", async () => {
        mocks.get.mockImplementation(async (path: string) => (path === "/api-keys" ? keys : { publicUrl: "https://kima.example" }));
        await render(<SubsonicSection />);

        expect(line("Pixel")).not.toMatch(/administrator/i);
        expect(line("Study computer")).not.toMatch(/administrator/i);
    });
});

describe("changing the password", () => {
    async function openForm() {
        await render(<AccountSection />);
        act(() => button("Change").click());
        const [current, next, confirm] = [...host.querySelectorAll<HTMLInputElement>('input[type="password"]')];
        type(current, "old password");
        type(next, "new password");
        type(confirm, "new password");
        return host.querySelector<HTMLInputElement>("#password-unlink-apps")!;
    }

    it("leaves the apps linked unless the box is ticked, and sends the request older servers know", async () => {
        mocks.post.mockResolvedValue({ token: "t", refreshToken: "r" });
        const box = await openForm();
        expect(box.checked).toBe(false);

        await act(async () => { button("Change Password").click(); });
        expect(mocks.post).toHaveBeenCalledWith("/auth/change-password", { currentPassword: "old password", newPassword: "new password" });
        expect(host.textContent).toContain("Changed. Other devices are signed out");
        expect(host.textContent).not.toContain("all apps are unlinked");
    });

    it("unlinks every app when the box is ticked, and says so", async () => {
        mocks.post.mockResolvedValue({ token: "t", refreshToken: "r", revokedApiKeys: 2 });
        const box = await openForm();
        act(() => box.click());
        expect(box.checked).toBe(true);

        await act(async () => { button("Change Password").click(); });
        expect(mocks.post).toHaveBeenCalledWith("/auth/change-password", {
            currentPassword: "old password", newPassword: "new password", revokeApiKeys: true,
        });
        expect(mocks.setToken).toHaveBeenCalledWith("t", "r");
        expect(host.textContent).toContain("Changed. Other devices are signed out and all apps are unlinked");
        // The next change starts unticked again.
        expect(host.querySelector<HTMLInputElement>("#password-unlink-apps")!.checked).toBe(false);
    });
});
