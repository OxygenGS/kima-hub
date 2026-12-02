jest.mock("dns/promises", () => ({ lookup: jest.fn() }));
jest.mock("../logger", () => ({
    logger: { warn: jest.fn(), info: jest.fn(), debug: jest.fn(), error: jest.fn() },
}));

import { lookup } from "dns/promises";
import { isBlockedIp, validateUrlForFetch } from "../ssrf";

const resolve = lookup as unknown as jest.Mock;
const answers = (...addresses: string[]) =>
    addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));

beforeEach(() => resolve.mockReset());

describe("isBlockedIp", () => {
    it.each([
        "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1",
        "169.254.169.254", "0.0.0.0", "100.64.0.1", "100.127.255.254", "224.0.0.1",
        "::", "::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:100.64.1.1",
        "::ffff:7f00:1", "fc00::1", "fd12:3456::1", "fe80::1", "febf::1", "fe80::1%eth0",
        "ff02::1", "64:ff9b::a00:1", "not-an-ip",
    ])("blocks %s", (ip) => {
        expect(isBlockedIp(ip)).toBe(true);
    });

    it.each([
        "8.8.8.8", "1.1.1.1", "100.63.255.255", "100.128.0.1", "172.15.0.1", "172.32.0.1",
        "2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "fbff::1", "2a00::1",
    ])("allows public %s", (ip) => {
        expect(isBlockedIp(ip)).toBe(false);
    });
});

describe("validateUrlForFetch", () => {
    it("allows a host whose every address is public", async () => {
        resolve.mockResolvedValue(answers("93.184.216.34", "2606:2800:220:1::1"));
        await expect(validateUrlForFetch("https://images.example.org/a.jpg")).resolves.toBeNull();
        expect(resolve).toHaveBeenCalledWith("images.example.org", { all: true, verbatim: true });
    });

    it("blocks a host when ANY resolved address is internal, not just the first", async () => {
        resolve.mockResolvedValue(answers("93.184.216.34", "10.0.0.5"));
        await expect(validateUrlForFetch("https://mixed.example.org/")).resolves.toMatch(/internal/);
    });

    it.each([["fd00::1"], ["fe80::abcd"], ["100.64.3.4"]])("blocks hosts resolving to %s", async (address) => {
        resolve.mockResolvedValue(answers(address));
        await expect(validateUrlForFetch("https://inside.example.org/")).resolves.toMatch(/internal/);
    });

    it("checks bracketed IPv6 literals without brackets", async () => {
        resolve.mockResolvedValue(answers("::1"));
        await expect(validateUrlForFetch("http://[::1]:8080/")).resolves.toMatch(/internal/);
        expect(resolve).toHaveBeenCalledWith("::1", { all: true, verbatim: true });
    });

    it("rejects other schemes, localhost names and DNS failures", async () => {
        await expect(validateUrlForFetch("file:///etc/passwd")).resolves.toMatch(/scheme/);
        await expect(validateUrlForFetch("not a url")).resolves.toBe("Invalid URL");
        await expect(validateUrlForFetch("http://localhost/")).resolves.toMatch(/localhost/);
        await expect(validateUrlForFetch("http://api.localhost/")).resolves.toMatch(/localhost/);
        resolve.mockRejectedValue(new Error("ENOTFOUND"));
        await expect(validateUrlForFetch("https://missing.example.org/")).resolves.toBe("DNS resolution failed");
        resolve.mockResolvedValue([]);
        await expect(validateUrlForFetch("https://empty.example.org/")).resolves.toBe("DNS resolution failed");
    });
});
