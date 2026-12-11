/**
 * Reads ALLOWED_ORIGINS. Unset, blank (`ALLOWED_ORIGINS=`) or holding only commas and spaces all mean "not set":
 * every origin in development, no allowlist otherwise. A blank value used to become a list holding one empty string,
 * an allowlist nothing could match, so every page with an Origin header was refused.
 */
export function readAllowedOrigins(raw: string | undefined, nodeEnv: string | undefined): true | string[] {
    const origins = (raw ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0);
    if (origins.length > 0) return origins;
    return nodeEnv === "development" ? true : [];
}
