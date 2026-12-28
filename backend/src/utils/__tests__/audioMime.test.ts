import { isHttpUrl, safeMediaMime } from "../audioMime";

describe("safeMediaMime", () => {
    it("keeps a plain audio or video type, without its parameters", () => {
        expect(safeMediaMime("audio/mpeg")).toBe("audio/mpeg");
        expect(safeMediaMime("Audio/X-M4A; charset=binary")).toBe("audio/x-m4a");
        expect(safeMediaMime("video/mp4")).toBe("video/mp4");
    });

    it("never hands on a type a browser would run", () => {
        expect(safeMediaMime("text/html; x=mpeg")).toBe("audio/mpeg");
        expect(safeMediaMime("text/javascript; x=mp3")).toBe("audio/mpeg");
        expect(safeMediaMime("image/svg+xml")).toBe("audio/mpeg");
        expect(safeMediaMime("audio/mpeg\r\nX-Injected: 1")).toBe("audio/mpeg");
        expect(safeMediaMime(undefined, "audio/flac")).toBe("audio/flac");
    });
});

describe("isHttpUrl", () => {
    it("accepts only http and https addresses", () => {
        expect(isHttpUrl("https://example.org/a.jpg")).toBe(true);
        expect(isHttpUrl("http://example.org/a.jpg")).toBe(true);
        expect(isHttpUrl("javascript:alert(1)")).toBe(false);
        expect(isHttpUrl("data:text/html,x")).toBe(false);
        expect(isHttpUrl("//example.org/x")).toBe(false);
        expect(isHttpUrl(null)).toBe(false);
    });
});
