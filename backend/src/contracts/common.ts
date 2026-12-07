// Building blocks of the client contract: what installed apps (Android, desktop) may rely on in the
// server's answers. See apps/shared/contract/README.md for the rules.
//
// A schema lists only the fields an app may use. The server sends more than that; apps ignore the rest.
// Schemas only grow: a field named here stays, with this type, for as long as apps that read it are supported.

import { z } from "zod";

/** A moment in time, as JSON carries it: ISO 8601 in UTC, e.g. "2026-01-01T12:00:00.000Z". */
export const isoDateTime = z.iso.datetime();

export const count = z.number().int().nonnegative();

/** Every refusal has a readable `error`. `code` is there when a client may want to act on the reason. */
export const errorBody = z.object({
    error: z.string(),
    code: z.string().optional(),
});
