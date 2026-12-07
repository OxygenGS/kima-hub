import { describe, expect, it } from "vitest";
import { canOpenInApp, deviceLinkQrValue, openInAppUrl } from "../device-link";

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
