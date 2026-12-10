/**
 * The page where a link is approved. An administrator may give a waiting desktop app administrator
 * rights there: a switch the server offers, off until it is switched on, and never sent for a
 * device it was not offered for.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { request: mocks.request } }));
vi.mock("@/lib/notify", () => ({ notify: { info: mocks.info, error: mocks.error } }));
const signedIn = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/lib/auth-context", () => ({
    useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { username: "owner", role: signedIn.role } }),
}));
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key, locale: "en" }) }));
vi.mock("@/lib/i18n/translations", () => ({ translate: (_locale: string, key: string) => key }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("qrcode.react", () => ({ QRCodeSVG: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("@/components/layout/PageHeader", () => ({ PageHeader: () => null }));

import DeviceLinkPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

/** What the server answers; each test sets the status of the code and the devices already linked. */
let server: { status: Record<string, unknown>; devices: unknown[]; approved: Record<string, unknown> };

beforeEach(() => {
    vi.useFakeTimers();
    Object.values(mocks).forEach((mock) => mock.mockReset());
    signedIn.role = "admin";
    server = { status: { status: "pending" }, devices: [], approved: { success: true } };
    mocks.request.mockImplementation(async (path: string) => {
        if (path === "/device-link/devices") return server.devices;
        if (path === "/device-link/generate") return { code: "ABC123", expiresAt: "2026-01-01T12:05:00.000Z", expiresIn: 300 };
        if (path === "/device-link/status/ABC123") return server.status;
        if (path === "/device-link/approve/ABC123") return server.approved;
        return { success: true };
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
});

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
/** The page asks the server every two seconds whether a device is waiting. */
const nextPoll = () => act(async () => { await vi.advanceTimersByTimeAsync(2000); });

function button(text: string) {
    return [...host.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => candidate.textContent === text)!;
}

const adminSwitch = () => host.querySelector<HTMLButtonElement>('button[role="switch"]');

/** The page with a code made and `status` as the server's answer about it. */
async function waitingPage(status: Record<string, unknown>) {
    server.status = status;
    await act(async () => { root.render(<DeviceLinkPage />); });
    await settle();
    await act(async () => { button("Generate Code").click(); });
    await settle();
    await nextPoll();
}

const approval = () => mocks.request.mock.calls.find(([path]) => path === "/device-link/approve/ABC123")![1] as RequestInit;

const DESKTOP = { status: "waiting", deviceName: "Study computer", pairingNumber: "4821", canGrantAdminRights: true };
const PHONE = { status: "waiting", deviceName: "Pixel 8", pairingNumber: "4821" };

describe("approving a desktop app as an administrator", () => {
    it("offers the switch with what it means, and it is off", async () => {
        await waitingPage(DESKTOP);

        expect(adminSwitch()).not.toBeNull();
        expect(adminSwitch()!.getAttribute("aria-checked")).toBe("false");
        expect(host.textContent).toContain("Give this computer administrator rights");
        expect(host.textContent).toContain("Anyone who can use the Kima Hub app on this computer can then manage the server.");
    });

    it("left off, approves a plain link and says so explicitly", async () => {
        await waitingPage(DESKTOP);
        server.approved = { success: true, adminRights: false };

        await act(async () => { button("Approve").click(); });

        expect(approval().method).toBe("POST");
        expect(JSON.parse(approval().body as string)).toEqual({ pairingNumber: "4821", adminRights: false });
        expect(mocks.info).not.toHaveBeenCalled();
    });

    it("switched on, asks for the rights for the device with the number on the page", async () => {
        await waitingPage(DESKTOP);
        server.approved = { success: true, adminRights: true };

        act(() => adminSwitch()!.click());
        expect(adminSwitch()!.getAttribute("aria-checked")).toBe("true");
        await act(async () => { button("Approve").click(); });

        expect(JSON.parse(approval().body as string)).toEqual({ pairingNumber: "4821", adminRights: true });
        expect(mocks.info).not.toHaveBeenCalled();
    });

    it("says so when the server linked the device without the rights after all", async () => {
        await waitingPage(DESKTOP);
        server.approved = { success: true, adminRights: false };

        act(() => adminSwitch()!.click());
        await act(async () => { button("Approve").click(); });

        expect(mocks.info).toHaveBeenCalledWith("Linked without administrator rights", {
            message: "The server did not give this device administrator rights.",
        });
    });

    it("switches itself off when another device takes the place of the one it was switched on for", async () => {
        await waitingPage(DESKTOP);
        act(() => adminSwitch()!.click());
        expect(adminSwitch()!.getAttribute("aria-checked")).toBe("true");

        server.status = { ...DESKTOP, deviceName: "Another computer", pairingNumber: "7777" };
        await nextPoll();

        expect(adminSwitch()!.getAttribute("aria-checked")).toBe("false");
        await act(async () => { button("Approve").click(); });
        expect(JSON.parse(approval().body as string)).toEqual({ pairingNumber: "7777", adminRights: false });
    });

    it("stays as it was set while the same device keeps waiting", async () => {
        await waitingPage(DESKTOP);
        act(() => adminSwitch()!.click());

        await nextPoll();
        await nextPoll();

        expect(adminSwitch()!.getAttribute("aria-checked")).toBe("true");
    });
});

describe("the switch is not there", () => {
    it("for a phone: the approval names the device and says nothing about rights", async () => {
        await waitingPage(PHONE);

        expect(adminSwitch()).toBeNull();
        expect(host.textContent).not.toContain("administrator");
        await act(async () => { button("Approve").click(); });

        expect(JSON.parse(approval().body as string)).toEqual({ pairingNumber: "4821" });
    });

    it("for someone the server does not offer it to, administrator or not", async () => {
        signedIn.role = "user";
        await waitingPage({ status: "waiting", deviceName: "Study computer", pairingNumber: "4821" });

        expect(adminSwitch()).toBeNull();
        expect(host.textContent).not.toContain("administrator");
    });

    it("for an app that shows no number: the request is the one older servers know, without a body", async () => {
        await waitingPage({ status: "waiting", deviceName: "an iphone" });

        expect(adminSwitch()).toBeNull();
        await act(async () => { button("Approve").click(); });

        expect(approval()).toEqual({ method: "POST" });
    });

    it("and denying never sends a body", async () => {
        await waitingPage(DESKTOP);
        act(() => adminSwitch()!.click());

        await act(async () => { button("Deny").click(); });

        const denial = mocks.request.mock.calls.find(([path]) => path === "/device-link/deny/ABC123")![1];
        expect(denial).toEqual({ method: "POST" });
    });
});

describe("the list of linked devices", () => {
    const devices = [
        { id: "1", name: "Study computer", lastUsed: "2026-01-01T12:00:00.000Z", createdAt: "2026-01-01T12:00:00.000Z", clientType: "desktop", scope: "full" },
        { id: "2", name: "Laptop", lastUsed: "2026-01-01T12:00:00.000Z", createdAt: "2026-01-01T12:00:00.000Z", clientType: "desktop", scope: "app" },
        { id: "3", name: "Pixel", lastUsed: "2026-01-01T12:00:00.000Z", createdAt: "2026-01-01T12:00:00.000Z", clientType: "android", scope: "app" },
        { id: "4", name: "Script", lastUsed: "2026-01-01T12:00:00.000Z", createdAt: "2026-01-01T12:00:00.000Z", clientType: null, scope: "full" },
        { id: "5", name: "Old server", lastUsed: "2026-01-01T12:00:00.000Z", createdAt: "2026-01-01T12:00:00.000Z" },
    ];
    const nameLine = (name: string) => [...host.querySelectorAll("p")].find((p) => p.textContent!.startsWith(name))!.textContent;

    it("marks the computer that was given administrator rights, and no other device", async () => {
        server.devices = devices;
        await act(async () => { root.render(<DeviceLinkPage />); });
        await settle();

        expect(nameLine("Study computer")).toBe("Study computerAdministrator rights");
        for (const name of ["Laptop", "Pixel", "Script", "Old server"]) expect(nameLine(name)).toBe(name);
    });

    it("marks nothing for a standard user, for whom no key administers", async () => {
        signedIn.role = "user";
        server.devices = devices;
        await act(async () => { root.render(<DeviceLinkPage />); });
        await settle();

        expect(nameLine("Study computer")).toBe("Study computer");
    });
});
