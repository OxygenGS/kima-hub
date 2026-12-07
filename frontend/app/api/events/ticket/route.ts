import { NextRequest } from "next/server";
import { backendUrl } from "@/lib/backend-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Forwards ticket requests, since the rewrites skip /api/events/* to leave room for the stream route.
 * A browser signs in with `Authorization`, a linked app with its key in `X-API-Key`: whichever came is
 * passed on, and the backend decides what it is worth.
 */
export async function POST(request: NextRequest) {
    const authHeader = request.headers.get("Authorization");
    const apiKey = request.headers.get("X-API-Key");
    if (!authHeader && !apiKey) {
        return new Response("Unauthorized", { status: 401 });
    }

    let backendResponse: Response;
    try {
        backendResponse = await fetch(`${backendUrl}/api/events/ticket`, {
            method: "POST",
            headers: {
                ...(authHeader ? { Authorization: authHeader } : {}),
                ...(apiKey ? { "X-API-Key": apiKey } : {}),
                "Content-Type": "application/json",
            },
        });
    } catch {
        return new Response("Backend unavailable", { status: 502 });
    }

    const body = await backendResponse.text();
    return new Response(body, {
        status: backendResponse.status,
        headers: { "Content-Type": "application/json" },
    });
}
