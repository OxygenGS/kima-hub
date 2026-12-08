/**
 * Whether this shell and a server can work together. The same judgement as the Android app's
 * (`Compat` there): the shell shows the server's own web interface, so all it needs is a Kima Hub
 * with the client contract.
 */

export const PRODUCT = "kima-hub";
/** The contract level this shell was built against. */
export const API_LEVEL = 2;
/** Level 1 was never part of a server release; the first server with a contract has level 2. */
export const MIN_SERVER_API_LEVEL = 2;
/** The first server release that answers `/api/client/info`. Shown when a server is too old. */
export const FIRST_SERVER_VERSION = "1.43";

export interface ClientInfo {
    product: string;
    version: string;
    apiLevel: number;
    minClientApiLevel: number;
    instanceName: string;
}

export type Compat =
    | { kind: "works" }
    | { kind: "not-kima" }
    | { kind: "server-too-old"; serverVersion: string | null }
    | { kind: "app-too-old" };

/** Reads `/api/client/info`. Null when the answer is not that. */
export function readClientInfo(json: unknown): ClientInfo | null {
    if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
    const fields = json as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    const whole = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : 0);
    const product = text(fields.product);
    if (!product) return null;
    return {
        product,
        version: text(fields.version),
        apiLevel: whole(fields.apiLevel),
        minClientApiLevel: whole(fields.minClientApiLevel),
        instanceName: text(fields.instanceName).slice(0, 80),
    };
}

/** An older Kima has no client contract but does tell its version in `/api/health`. */
export function readHealthVersion(json: unknown): string | null {
    if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
    const fields = json as Record<string, unknown>;
    return "status" in fields && typeof fields.version === "string" && fields.version.trim() ? fields.version.slice(0, 40) : null;
}

/** `info` is null when the server has no `/api/client/info`. */
export function judge(info: ClientInfo | null, healthVersion: string | null = null): Compat {
    if (!info) return healthVersion ? { kind: "server-too-old", serverVersion: healthVersion } : { kind: "not-kima" };
    if (info.product !== PRODUCT) return { kind: "not-kima" };
    if (info.apiLevel < MIN_SERVER_API_LEVEL) return { kind: "server-too-old", serverVersion: info.version.trim() || null };
    if (info.minClientApiLevel > API_LEVEL) return { kind: "app-too-old" };
    return { kind: "works" };
}
