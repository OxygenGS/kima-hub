import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

function ask(headers: Record<string, string>) {
    return POST(new NextRequest("http://kima.test/api/events/ticket", { method: "POST", headers }));
}

function backendAnswers(status: number, body: unknown) {
    const fetched = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetched);
    return fetched;
}

function sentHeaders(fetched: ReturnType<typeof backendAnswers>): Record<string, string> {
    return fetched.mock.calls[0][1]?.headers as Record<string, string>;
}

describe("the event ticket route in front of the backend", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("passes a browser's sign-in on", async () => {
        const fetched = backendAnswers(200, { ticket: "t-1" });

        const answer = await ask({ Authorization: "Bearer web-token" });

        expect(answer.status).toBe(200);
        expect(await answer.json()).toEqual({ ticket: "t-1" });
        expect(String(fetched.mock.calls[0][0])).toMatch(/\/api\/events\/ticket$/);
        expect(sentHeaders(fetched)).toMatchObject({ Authorization: "Bearer web-token" });
        expect(sentHeaders(fetched)).not.toHaveProperty("X-API-Key");
    });

    it("passes a linked app's key on, so an app gets a ticket too", async () => {
        const fetched = backendAnswers(200, { ticket: "t-2" });

        const answer = await ask({ "X-API-Key": "app-key" });

        expect(answer.status).toBe(200);
        expect(await answer.json()).toEqual({ ticket: "t-2" });
        expect(sentHeaders(fetched)).toMatchObject({ "X-API-Key": "app-key" });
        expect(sentHeaders(fetched)).not.toHaveProperty("Authorization");
    });

    it("answers what the backend answered when it refuses the key", async () => {
        backendAnswers(401, { error: "Invalid API key" });

        const answer = await ask({ "X-API-Key": "revoked" });

        expect(answer.status).toBe(401);
        expect(await answer.json()).toEqual({ error: "Invalid API key" });
    });

    it("does not ask the backend when nothing identifies the caller", async () => {
        const fetched = backendAnswers(200, { ticket: "never" });

        const answer = await ask({});

        expect(answer.status).toBe(401);
        expect(fetched).not.toHaveBeenCalled();
    });
});
