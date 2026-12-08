// Who counts as an administrator for one request. On its own, with nothing to load, so that a route
// can ask it whatever its test puts in place of the sign-in.

import type { Request } from "express";

/**
 * Whether this request may do what only an administrator may. The one place that decides it: an
 * administrator's account, and not signed in with a key an installed app obtained for itself.
 *
 * `req.user.role` stays the account's real role on purpose. Some checks protect an administrator
 * rather than allow one (the last administrator cannot delete their account), and those must keep
 * seeing the truth. So: to ALLOW something, ask this; never compare the role yourself.
 */
export function isAdminRequest(req: Pick<Request, "user" | "apiKeyScope">): boolean {
    return req.user?.role === "admin" && req.apiKeyScope !== "app";
}

/** What a refused app key is told, so the app can say where the feature is instead. */
export const APP_KEY_NOT_ADMIN = {
    error: "Admin access required",
    code: "APP_KEY_NOT_ADMIN",
    message: "This app is not allowed to use administrator features. Use the web app for them.",
};
