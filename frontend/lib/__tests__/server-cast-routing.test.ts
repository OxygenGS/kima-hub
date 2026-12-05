import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
    startCast: vi.fn(),
    controlCast: vi.fn(),
    getCastStatus: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
    api: {
        startCast: fake.startCast,
        controlCast: fake.controlCast,
        getCastStatus: fake.getCastStatus,
        castMediaBase: () => "http://kima.test",
    },
}));

import { controlSpeaker, playOnSpeaker, resetServerCastForTests, setCastStatus } from "@/lib/server-cast";
import type { CastStatus } from "@/lib/api";

const casting: CastStatus = {
    active: true,
    device: { id: "lan:192.0.2.10", name: "Soundbar" },
    state: "PLAYING",
    index: 0,
    queueLength: 3,
    track: null,
    position: 12,
    volume: 0.5,
    muted: false,
    error: null,
};

describe("routing playback to the speaker", () => {
    beforeEach(() => {
        resetServerCastForTests();
        fake.startCast.mockResolvedValue(casting);
        fake.controlCast.mockResolvedValue(casting);
        fake.getCastStatus.mockResolvedValue(casting);
    });
    afterEach(() => vi.clearAllMocks());

    it("plays locally when nothing is casting", () => {
        expect(playOnSpeaker(["a", "b"], 1)).toBe(false);
        expect(controlSpeaker("next")).toBe(false);
        expect(fake.startCast).not.toHaveBeenCalled();
        expect(fake.controlCast).not.toHaveBeenCalled();
    });

    it("sends a picked song and its queue to the speaker being cast to", () => {
        setCastStatus(casting);
        expect(playOnSpeaker(["a", "b", "c"], 1)).toBe(true);
        expect(fake.startCast).toHaveBeenCalledWith({
            deviceId: "lan:192.0.2.10", trackIds: ["a", "b", "c"], startIndex: 1, position: 0, mediaBase: "http://kima.test",
        });
    });

    it("keeps the picked song inside the window of a very long queue", () => {
        setCastStatus(casting);
        const ids = Array.from({ length: 1500 }, (_, i) => `t${i}`);
        playOnSpeaker(ids, 1400);
        const body = fake.startCast.mock.calls[0][0];
        expect(body.trackIds).toHaveLength(1000);
        expect(body.trackIds[body.startIndex]).toBe("t1400");
    });

    it("sends pause and next to the speaker", () => {
        setCastStatus(casting);
        expect(controlSpeaker("pause")).toBe(true);
        expect(controlSpeaker("next")).toBe(true);
        expect(fake.controlCast.mock.calls.map((c) => c[0])).toEqual(["pause", "next"]);
    });

    it("plays locally again once casting has stopped", () => {
        setCastStatus({ ...casting, active: false, state: "ENDED" });
        expect(playOnSpeaker(["a"], 0)).toBe(false);
    });
});
