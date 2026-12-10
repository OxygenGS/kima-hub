// Finding a server, signing in, and what the signed-in device learns about itself.

import { z } from "zod";
import { CLIENT_PRODUCT } from "./apiLevel";
import { count, isoDateTime } from "./common";

const role = z.enum(["user", "admin"]);

const serverIdentity = {
    product: z.literal(CLIENT_PRODUCT),
    /** The server's release, for display and bug reports. Never compare it: use `apiLevel`. */
    version: z.string(),
    apiLevel: z.number().int().positive(),
    minClientApiLevel: z.number().int().positive(),
};

export const clientInfo = z.object({
    ...serverIdentity,
    instanceName: z.string(),
    signIn: z.object({
        deviceLink: z.boolean(),
        password: z.boolean(),
    }),
});

const apiKeyDetails = z.object({
    id: z.string(),
    name: z.string(),
    /** What the client using this key says it is ("android", "desktop") and its version; null when it never said. */
    clientType: z.string().nullable(),
    clientVersion: z.string().nullable(),
    /**
     * "app": a key an installed app obtained for itself, without administrator rights. "full": a key that
     * administers when its account does. That is a key made by hand in Settings, or the key of a desktop
     * app whose link an administrator approved with administrator rights (S27); never a phone's.
     */
    scope: z.enum(["full", "app"]),
    lastUsed: isoDateTime,
    createdAt: isoDateTime,
});

export const clientBootstrap = z.object({
    ...serverIdentity,
    user: z.object({
        id: z.string(),
        username: z.string(),
        role,
    }),
    permissions: z.object({
        /** Whether this request may administer: an administrator's account, and not signed in with an "app" key. */
        admin: z.boolean(),
        requestAlbums: z.boolean(),
        downloadTracks: z.boolean(),
        keepOffline: z.boolean(),
    }),
    /** The key this request was signed with; null when it was signed in another way. */
    apiKey: apiKeyDetails.nullable(),
    settings: z.object({
        language: z.string().nullable(),
        playbackQuality: z.enum(["original", "high", "medium", "low"]),
    }),
    capabilities: z.object({
        audiobooks: z.boolean(),
        /**
         * The server can play on Google Cast speakers and TVs. Always true: casting has no switch, and
         * whether a speaker is in reach is what `GET /api/cast/devices` says. The name is older than
         * the cast routes' place in the contract, so an app offers casting only from level 5 on.
         */
        cast: z.boolean(),
        /** Since level 4: Discover Weekly can be read (`GET /api/discover/current`). */
        discover: z.boolean().optional(),
        /** Since level 2. Absent on an older server: read a missing name as false. */
        likes: z.boolean().optional(),
        lyrics: z.boolean(),
        /** Since level 4: the notification list and its events are under contract. */
        notifications: z.boolean().optional(),
        /** Since level 2: the saved queue carries `position` and `changedBy`, and its changes are sent as events. */
        playbackPosition: z.boolean().optional(),
        podcasts: z.boolean(),
        /** Since level 4: a Lidarr is configured, so Release Radar has something to show. False: do not show it. */
        releaseRadar: z.boolean().optional(),
        vibe: z.boolean(),
    }),
    limits: z.object({
        maxQueueLength: count,
    }),
});

export const loginSucceeded = z.object({
    token: z.string(),
    refreshToken: z.string(),
    user: z.object({
        id: z.string(),
        username: z.string(),
        role,
    }),
});

/** Status 200 as well: the password was right, the second factor is still owed. */
export const loginNeedsSecondFactor = z.object({
    requires2FA: z.literal(true),
});

export const deviceLinked = z.object({
    success: z.literal(true),
    apiKey: z.string(),
    apiKeyId: z.string(),
    userId: z.string(),
    username: z.string(),
});

export const apiKeyCreated = z.object({
    id: z.string(),
    apiKey: z.string(),
    name: z.string(),
    createdAt: isoDateTime,
});

export const currentApiKey = apiKeyDetails;

export const apiKeyRemoved = z.object({
    success: z.literal(true),
});
