// Notifications: what the server wants an account to know (a download that finished or failed, a
// playlist that is ready). The server keeps the list; it does not push to a device. While an app has
// the event stream open it hears of changes there (see ./sync.ts); otherwise it asks.

import { z } from "zod";
import { count, isoDateTime } from "./common";

const notification = z.object({
    id: z.string(),
    /**
     * "system", "download_complete", "download_failed", "download_waiting", "playlist_ready",
     * "import_complete" or "error" today. New kinds appear over time: show one you do not know as a
     * plain message.
     */
    type: z.string(),
    title: z.string(),
    message: z.string().nullable(),
    read: z.boolean(),
    createdAt: isoDateTime,
    /**
     * Extra facts about the notification, or null. Which names are in it depends on `type` and none is
     * promised: `albumId` and `artistId` (library ids, on a finished download), `playlistId`, `subject`
     * and `error` or `reason` (on a failed or waiting download), `href` (a path inside the web app).
     * Read what you know and ignore the rest.
     */
    metadata: z.record(z.string(), z.unknown()).nullable(),
});

/**
 * `GET /api/notifications`: the notifications the account has not dismissed, newest first, at most 100.
 * The answer is the array itself.
 */
export const notificationList = z.array(notification);

/** `GET /api/notifications/unread-count`: how many of them are unread. */
export const notificationUnreadCount = z.object({ count });

/**
 * The answer to the four changes: `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`,
 * `POST /api/notifications/:id/clear` (dismiss: it leaves the list) and
 * `POST /api/notifications/clear-all`. An id that does not exist, or belongs to another account,
 * changes nothing and is the same answer.
 */
export const notificationChanged = z.object({ success: z.literal(true) });
