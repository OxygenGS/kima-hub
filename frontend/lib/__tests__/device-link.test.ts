import { describe, expect, it } from "vitest";
import { approvalBody, canOpenInApp, deviceLinkQrValue, hasAdminRights, openInAppUrl } from "../device-link";

describe("what the device-link page hands to an app", () => {
    it("keeps the QR code's content as apps already read it", () => {
        expect(deviceLinkQrValue("https://music.example.org", "ABC123")).toBe(
            "kima://link?code=ABC123&server=https%3A%2F%2Fmusic.example.org",
        );
    });

    it("opens the Kima Hub app with the server and the code, also for a server on a port or a path", () => {
        const link = new URL(openInAppUrl("http://kima.lan:3030/music", "ABC123"));

        expect(link.protocol).toBe("kimahub:");
        expect(link.host).toBe("link");
        expect(link.searchParams.get("server")).toBe("http://kima.lan:3030/music");
        expect(link.searchParams.get("code")).toBe("ABC123");
    });

    it("offers the link on an Android phone or tablet, and not on a desktop or an iPhone", () => {
        expect(canOpenInApp("Mozilla/5.0 (Linux; Android 16; MHA-N49) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36")).toBe(true);
        expect(canOpenInApp("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36")).toBe(false);
        expect(canOpenInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1")).toBe(false);
    });
});

describe("what an approval sends", () => {
    it("is nothing at all when the device showed no number and no rights are on offer", () => {
        expect(approvalBody(null, false, false)).toBeNull();
        // A choice that was not offered is never sent, whatever a stale switch says.
        expect(approvalBody(null, false, true)).toBeNull();
    });

    it("names the device by its number", () => {
        expect(approvalBody("4821", false, false)).toEqual({ pairingNumber: "4821" });
        expect(approvalBody("4821", false, true)).toEqual({ pairingNumber: "4821" });
    });

    it("carries the choice only when it was offered, and then as it stands", () => {
        expect(approvalBody("4821", true, false)).toEqual({ pairingNumber: "4821", adminRights: false });
        expect(approvalBody("4821", true, true)).toEqual({ pairingNumber: "4821", adminRights: true });
    });
});

describe("which keys are marked as having administrator rights", () => {
    it("an installed app's key with the wide scope", () => {
        expect(hasAdminRights({ scope: "full", clientType: "desktop" })).toBe(true);
    });

    it("not an app's ordinary key, not a key made by hand, and not a key of an older server", () => {
        expect(hasAdminRights({ scope: "app", clientType: "desktop" })).toBe(false);
        expect(hasAdminRights({ scope: "app", clientType: "android" })).toBe(false);
        expect(hasAdminRights({ scope: "full", clientType: null })).toBe(false);
        expect(hasAdminRights({ scope: "full" })).toBe(false);
        expect(hasAdminRights({ scope: "full", clientType: "some-script" })).toBe(false);
        expect(hasAdminRights({ clientType: "desktop" })).toBe(false);
        expect(hasAdminRights({})).toBe(false);
    });
});
