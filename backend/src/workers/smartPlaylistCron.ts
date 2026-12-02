/**
 * Daily rebuild of every smart playlist. Rules that read play history
 * ("not played in 30 days", "most played") drift as time passes even when the
 * library does not change. Refreshes run one playlist at a time.
 */

import cron, { ScheduledTask } from "node-cron";
import { logger } from "../utils/logger";
import {
    cancelScheduledSmartPlaylistRefresh,
    refreshAllSmartPlaylistsNow,
} from "../services/smartPlaylists";

let cronTask: ScheduledTask | null = null;

export function startSmartPlaylistCron() {
    // 04:23 every day: a quiet hour, off the top of the hour, clear of the
    // 02:00 data cleanup. Cron format: minute hour day-of-month month day-of-week
    const schedule = "23 4 * * *";
    logger.debug(`Scheduling smart playlist refresh: ${schedule} (daily)`);

    cronTask = cron.schedule(schedule, async () => {
        try {
            await refreshAllSmartPlaylistsNow("daily");
        } catch (error: any) {
            logger.error("[SmartPlaylist] cron error:", error?.message ?? error);
        }
    });
}

export function stopSmartPlaylistCron() {
    cancelScheduledSmartPlaylistRefresh();
    if (cronTask) {
        cronTask.stop();
        cronTask = null;
        logger.debug("Smart playlist refresh cron stopped");
    }
}
