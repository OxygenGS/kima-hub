import { describe, expect, it } from "vitest";
import { dropAfterItemId } from "./dropPosition";

const ids = ["a", "b", "c", "d", "e"];

describe("dropAfterItemId", () => {
    it("drops a row dragged down just after the target", () => {
        expect(dropAfterItemId(ids, "b", "d")).toBe("d");
    });

    it("drops a row dragged up just before the target", () => {
        expect(dropAfterItemId(ids, "e", "c")).toBe("b");
    });

    it("lets a row be dragged to the very top", () => {
        expect(dropAfterItemId(ids, "e", "a")).toBeNull();
    });

    it("moves nothing when dropped on itself or on an unknown row", () => {
        expect(dropAfterItemId(ids, "c", "c")).toBeUndefined();
        expect(dropAfterItemId(ids, "x", "c")).toBeUndefined();
        expect(dropAfterItemId(ids, "c", "x")).toBeUndefined();
    });
});
