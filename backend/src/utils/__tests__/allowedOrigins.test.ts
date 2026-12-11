/** ALLOWED_ORIGINS reading: a blank value counts as unset instead of an allowlist nothing can match. */
import { readAllowedOrigins } from "../allowedOrigins";

describe("readAllowedOrigins", () => {
    it("reads a comma-separated list, trimmed", () => {
        expect(readAllowedOrigins(" https://a.example , https://b.example", "production")).toEqual([
            "https://a.example",
            "https://b.example",
        ]);
    });

    it.each([undefined, "", "   ", ",", " , "])("treats %p as not set", (raw) => {
        expect(readAllowedOrigins(raw, "production")).toEqual([]);
        expect(readAllowedOrigins(raw, "development")).toBe(true);
    });

    it("drops empty entries between commas", () => {
        expect(readAllowedOrigins("https://a.example,,", "production")).toEqual(["https://a.example"]);
    });
});
