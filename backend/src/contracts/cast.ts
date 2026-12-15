// Casting: the server itself plays a queue on a Google Cast speaker or TV, and a phone or a browser is
// only the remote control. There is one cast session per account, whichever device started it, so what
// one device starts another can follow and stop. Nothing here is sent as an event: a remote asks for
// the status, every 2 seconds while a session is active.
//
// Every time is in seconds, unlike the saved queue (`playback-state`), whose `position` is milliseconds.

import { z } from "zod";
import { count } from "./common";

const castDevice = z.object({
    /**
     * What `POST /api/cast/play` takes as `deviceId`. Opaque, and not for keeping: an id of a device
     * that was found on the network is only good for a few hours after a list that showed it.
     */
    id: z.string(),
    name: z.string(),
    /** "added" by an administrator by its address, or "found" on the network. Treat another value as "found". */
    source: z.string(),
    /** The model the device names for itself, when it does. */
    model: z.string().nullable(),
});

/**
 * `GET /api/cast/devices`: the speakers and TVs the server can play on, the added ones first. The server
 * looks on the network while it answers, so the answer can take several seconds; `?refresh=1` looks
 * again instead of using what it found in the last half minute. An app on the home network may send its
 * own address there as `?near=<IPv4>`, which tells the server which network to look at.
 *
 * `devices` is empty when nothing was found. That is not an error and not a setting: there is no
 * switch for casting on the server.
 */
export const castDevices = z.object({
    devices: z.array(castDevice),
});

/**
 * What is being cast for the account. Answered by `GET /api/cast/status` and by play, control and stop.
 *
 * Without a session: `active` false, `state` "ENDED", `device` and `track` null, and `error` holding
 * why the last session ended when the speaker ended it (until the next play or stop).
 */
export const castStatus = z.object({
    active: z.boolean(),
    device: z.object({ id: z.string(), name: z.string() }).nullable(),
    /**
     * "CONNECTING" while the speaker is being reached, then what the speaker says: "BUFFERING",
     * "PLAYING", "PAUSED", or "IDLE" when it has nothing more to play (the queue ran out, or a song
     * failed). "ENDED" goes with `active` false.
     */
    state: z.enum(["CONNECTING", "BUFFERING", "PLAYING", "PAUSED", "IDLE", "ENDED"]),
    /**
     * Where the speaker is in the queue it was given, and how long that queue is. Tracks that cannot
     * be played (unknown, or their file is gone) were left out when the cast started, so `index` is
     * not always the index in the list that was sent: find the track by `track.id`.
     */
    index: count,
    queueLength: count,
    track: z
        .object({
            id: z.string(),
            title: z.string(),
            artist: z.string(),
            album: z.string(),
            /** Seconds. */
            duration: z.number().nonnegative(),
            /** A cover reference as an album carries it, not a URL: `GET /api/library/cover-art?url=<reference>`. */
            coverUrl: z.string().nullable(),
        })
        .nullable(),
    /**
     * Seconds into the track at the moment of the answer. While `state` is "PLAYING" the remote moves
     * it on by its own clock until the next answer.
     */
    position: z.number().nonnegative(),
    /** The speaker's volume from 0 to 1; null until the speaker has said it. */
    volume: z.number().min(0).max(1).nullable(),
    muted: z.boolean(),
    /** A sentence for the listener, in English, or null. */
    error: z.string().nullable(),
    /**
     * Since level 6, absent on an older server: how the queue repeats. "off", "all" (the queue starts
     * again after its last song) or "one" (the same song again). Treat another value as "off". Set with
     * `repeat` in the body of play, or with `POST /api/cast/queue`.
     */
    repeat: z.string().optional(),
});

/**
 * `POST /api/cast/queue` (since level 6) takes `{ trackIds?, repeat? }`, at least one of them, and
 * answers with the status after it.
 *
 * `trackIds` is the queue as it should be from now on, at most 1000 tracks. The song that is playing
 * plays on without a break: when the list holds it, the songs after it in the list follow it; when it
 * does not, the whole list follows it. This is how shuffle, and a song added to or taken from the
 * queue, reach the speaker. `repeat` is "off", "all" or "one".
 *
 * Refused with 400 "CAST_INVALID_REQUEST", and with 409 and the status as it is: "CAST_NOT_ACTIVE",
 * "CAST_NOTHING_CASTABLE" (none of the tracks can be played; the queue stays as it was) or
 * "CAST_COMMAND_FAILED".
 */

/**
 * A refusal by one of the cast routes. `code` says why, for an app that shows its own words:
 *
 * - "CAST_INVALID_REQUEST" (400): the body is not what the route takes.
 * - "CAST_INVALID_MEDIA_ADDRESS" (400): `mediaBase` is not an http(s) address.
 * - "CAST_DEVICE_NOT_FOUND" (404): the device id is unknown or too old. Read the device list again.
 * - "CAST_NOTHING_CASTABLE" (502): none of the tracks can be played. Nothing was sent to the speaker.
 * - "CAST_SPEAKER_REFUSED" (502): the speaker answered and said no, most often because it cannot fetch
 *   the audio from the media address.
 * - "CAST_UNREACHABLE" (502): the speaker did not answer.
 * - "CAST_NOT_ACTIVE" (409): a command, but nothing is being cast (any more).
 * - "CAST_COMMAND_FAILED" (409): the speaker did not carry out the command; the session goes on.
 *
 * Show `error` for a code you do not know. A 502 without a `code` is not from Kima but from a proxy
 * in front of it.
 */
export const castRefusal = z.object({
    error: z.string(),
    code: z.string(),
});

/** `POST /api/cast/control` answered 409: the refusal, and the status as it is now. */
export const castCommandRefused = castRefusal.extend({
    status: castStatus,
});
