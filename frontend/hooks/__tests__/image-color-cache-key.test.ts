import { describe, expect, it } from "vitest";
import { colorCacheKey } from "../useImageColor";

describe("cover colour cache key", () => {
    it("is the same for one cover before and after a token refresh", () => {
        const before = colorCacheKey("/api/library/cover-art/abc?size=300&token=old.jwt.value");
        const after = colorCacheKey("/api/library/cover-art/abc?size=300&token=new.jwt.value");
        expect(before).toBe(after);
        expect(before).toBe("color_cache_/api/library/cover-art/abc?size=300");
        expect(before).not.toContain("jwt");
    });

    it("keeps the cover identity in proxied external URLs", () => {
        const a = colorCacheKey("/api/library/cover-art?url=https%3A%2F%2Fx.test%2Fa.jpg&size=300&token=t1");
        const b = colorCacheKey("/api/library/cover-art?url=https%3A%2F%2Fx.test%2Fb.jpg&size=300&token=t1");
        expect(a).not.toBe(b);
        expect(a).not.toContain("token");
    });

    it("drops a token-only query entirely and leaves token-free URLs unchanged", () => {
        expect(colorCacheKey("/api/audiobooks/1/cover?token=t")).toBe("color_cache_/api/audiobooks/1/cover");
        expect(colorCacheKey("https://cdn.test/a.jpg")).toBe("color_cache_https://cdn.test/a.jpg");
    });
});
