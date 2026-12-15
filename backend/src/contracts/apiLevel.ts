/**
 * The client contract: the part of /api that installed apps (Android, desktop) depend on.
 * A web app ships with its server; an installed app does not, so this part only ever grows.
 * The rules and the full list of contract endpoints are in docs/apps/ARCHITECTURE.md, section 4.
 */

/** What an app checks first, so it never mistakes another server for this one. */
export const CLIENT_PRODUCT = "kima-hub";

/**
 * One integer for the whole contract. Raise it by one whenever the contract gains something an
 * app could depend on (a new endpoint, a new field, a new capability). Never lower it.
 *
 * 1: linking, browsing, playing.
 * 2: search under contract, likes, the saved queue with position and its event, client type on keys.
 * 3: the library revision, the permission to keep music offline, app keys without administrator rights.
 * 4: podcasts, audiobooks, notifications, text search and journeys by sound, Discover Weekly, Release Radar.
 * 5: casting to speakers and TVs: the device list, play, control, stop and status, and a code on their refusals.
 * 6: a cast repeats (`repeat` on play and in the status) and its queue can be changed under the playing
 *    song (`POST /api/cast/queue`).
 */
export const CLIENT_API_LEVEL = 6;

/**
 * The oldest app this server still serves. An app below it is told to update. Raising this
 * locks out installed apps, so it stays at 1 until an old client is really beyond support.
 */
export const MIN_CLIENT_API_LEVEL = 1;
