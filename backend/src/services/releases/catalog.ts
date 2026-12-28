/**
 * What each release tells and asks the user; edit this when cutting a release. The window opens on the release's
 * `note` (the maintainer's own words), then lists every item by its one-line `summary`; each item opens on its own page.
 * A `note` item informs, an `action` offers something to run, a `choice` asks and defaults to false. Dismissing
 * records untouched choices at their default (`decidedBy: DISMISSED`), so silence is never consent.
 */

/** An in-app page an item points to. */
interface ReleaseLink {
    label: string;
    href: string;
}

interface ItemBase {
    /** Stable id, so copy can change without losing anything. */
    key: string;
    title: string;
    /** One line in the window's list. */
    summary: string;
    /** The item's own page. Blank lines separate paragraphs. */
    body: string;
    links?: ReleaseLink[];
}

export type ReleaseItem =
    | (ItemBase & { kind: "note" })
    | (ItemBase & {
          kind: "action";
          /** The label on the button that runs it. */
          cta: string;
          /** Something the window runs itself, behind a confirm. */
          run?: "wipeEnrichment";
          confirmTitle?: string;
          confirmMessage?: string;
          confirmLabel?: string;
          /**
           * What closing the window without acting means for this item, said in the footer. Set it when the item
           * asks for a decision.
           */
          ifClosed?: string;
          /**
           * Show only to users it applies to (the server filters in `forUser`): "savedMoodMix" is a mix
           * under a current mood, "retiredMoodMix" one under a mood that no longer exists, "admin" an admin.
           */
          requires?: "savedMoodMix" | "retiredMoodMix" | "admin";
          /** Show only when the library holds enrichment from before this release's date (an upgrade, not a fresh install). */
          olderLibraryOnly?: boolean;
      })
    | (ItemBase & {
          kind: "choice";
          /**
           * Always false. Present as a field rather than a constant so the shape survives a future
           * opt-out-by-default choice, and so a reader can see what dismissing the window will record.
           */
          defaultValue: false;
          /** What actually leaves the machine. Say it exactly. */
          discloses?: string;
          /** Only shown to admins when "admin": the setting it writes is system-wide. */
          requires?: "admin";
      });

export interface Release {
    version: string;
    /** The window's heading. A name, not a summary. */
    title: string;
    /** One sentence, for clients that show no note. */
    summary: string;
    date: string;
    /** A note from the person who made the release, shown first. */
    note?: { from: string; body: string };
    items: ReleaseItem[];
}

/**
 * The GPU choice's key. The release window only records the decision;
 * the route applies it through the same service the Settings toggle uses.
 */
export const GPU_CHOICE_KEY = "gpu.accelerate";

const WIPE_MESSAGE =
    "Clears what Kima worked out about your music: which recording each track is, audio analysis, vibe data, the " +
    "vibe map, artist bios and similar artists. Then it works it all out again with the new engine. Your music, playlists, plays, likes and edits stay. " +
    "Takes a few hours on a large library; the vibe map is back when it finishes.";

const KEVIN_1_11 = [
    "Hey y'all.",
    "I know updates have been slow. If you've stuck around, thank you. If this is your first install, great timing.",
    "I've had a series of unfortunate events since Kima launched, oddly. Painful family passings in short order, " +
        "animal emergencies keeping us at the vet overnight, and of course the atrocity that is the American corporate " +
        "grind. I also have ADHD, so I hyperfocus on shit and realize later I've been neglecting the big boy. " +
        "That's done now. My focus is Kima: the mobile application and, most importantly, the vibe engine.",
    "Through all of that I've been building Kima v2, and this enrichment engine rebuild is phase 1. This update " +
        "needs a complete wipe and rerun of the engine. Only the engine's data gets wiped; your music, playlists, " +
        "plays and likes stay exactly as they are. I think you'll be happy you did.",
    "The plan is to modularize Kima with a store. The base app stays pure music + vibes. Everything else " +
        "\u2014 audiobooks, podcasts, future additions \u2014 comes from the store, and you configure what your Kima " +
        "includes. People have asked me to let them strip audiobooks out; they'll be able to. And I want room for " +
        "you to publish your own modules for anyone to pull from.",
    "If you've stuck around, if you yell at the app in frustration (I do) but still hang in \u2014 I " +
        "love you. Thanks again, and I hope this update makes y'all feel good. We need it in this world.",
].join("\n\n");

export const RELEASES: Release[] = [
    // release-candidate:1.48.14
    {
        "version": "1.48.14",
        "title": "Kima Hub 1.48.14 \u2014 security fixes, downloads that finish and a faster scan",
        "summary": "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.",
        "date": "2026-12-28",
        "items": [
            {
                "kind": "note",
                "key": "fork.14814.audit",
                "title": "Security fixes, steadier downloads and a faster scan",
                "summary": "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.",
                "body": "A podcast feed or a cover address could be made to run its own code in the browser of whoever opened a link to it, with that person's rights. Both are closed: Kima now decides itself what kind of file it sends, and podcast and artist texts can no longer show forms or restyle the page. Addresses that a feed supplies can no longer be used to reach services on your own network, and a flood of made-up usernames at the login can no longer stall the server.\n\nA Soulseek album, or an album waiting for its turn, was reported as failed after ten minutes while it was still queued or downloading. That no longer happens. A large file from a slow peer can now finish, an album downloaded from the Releases page appears in the library by itself, and a download that was cut off by a restart no longer stays in the list as active for ever.\n\nA playlist import no longer finishes too early when its first album fails, and an import you cancelled does not come back as failed.\n\nIn the web app, clearing the queue really clears it, Play on a paused playlist goes on where it was, and the cast screen no longer freezes after one lost request.\n\nA scan of a large library on a network share is faster, and stopping the container gives the database time to close cleanly.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.13
    {
        "version": "1.48.13",
        "title": "Kima Hub 1.48.13 \u2014 a steadier player, whole-artist downloads and a clean analyzer stop",
        "summary": "A failed stream keeps your place, progress bars move while you listen, and downloading a whole artist misses nothing.",
        "date": "2026-12-28",
        "items": [
            {
                "kind": "note",
                "key": "fork.14813.upstream1132",
                "title": "A failed stream keeps your place, and other fixes",
                "summary": "An audiobook or podcast resumes where it was, progress bars move while you listen, and a whole-artist download is complete.",
                "body": "An audiobook or podcast that hit a stream error could start again from the beginning. It now retries at the place you were, and a failed stream no longer saves position zero over your place. A slow reload also no longer triggers a needless recovery attempt just before playback starts.\n\nThe progress bars on the audiobooks page, in the continue listening row on home and on a series page now move while you listen.\n\nDownloading a whole artist queues every album and EP, also past the first 100, and leaves out live, compilation, soundtrack and remix releases. The downloads start four at a time.\n\nPodcast episodes that have no id, link or title are no longer merged into one episode.\n\nStopping or restarting Kima no longer cuts audio analysis off hard: running songs get a few seconds to finish and the rest go straight back to the queue.\n\nThe backend takes the axios 1.23.0 security update.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.12
    {
        "version": "1.48.12",
        "title": "Kima Hub 1.48.12 \u2014 the server keeps watch over a speaker that is casting",
        "summary": "A cast goes on with the next song when the speaker gives up on a song or falls silent without saying so.",
        "date": "2026-12-18",
        "items": [
            {
                "kind": "note",
                "key": "fork.14812.castwatch",
                "title": "Casting goes on when the speaker stops by itself",
                "summary": "Kima checks the speaker every ten seconds and steps in when it stands still.",
                "body": "While casting, a speaker could stop at a song and not go on to the next one, until you picked up your phone. Kima's server only acted on what the speaker reported by itself, and a speaker does not always report that it stopped.\n\nFrom this version on, the server asks the speaker every ten seconds what it is doing. If the speaker stands still while there are songs left, it is given the next song. If the speaker gives up on a song, the playlist goes on with the next one; a song that broke off half-way starts again from that second. After three songs in a row that cannot be played, casting stops.\n\nThe server log now says why a speaker stopped.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.11
    {
        "version": "1.48.11",
        "title": "Kima Hub 1.48.11 \u2014 casting plays on when the connection to the speaker drops",
        "summary": "A playlist that is cast to a speaker no longer stops after a while when the connection between Kima and the speaker drops for a moment.",
        "date": "2026-12-17",
        "items": [
            {
                "kind": "note",
                "key": "fork.14811.castreconnect",
                "title": "Casting no longer stops after a while",
                "summary": "Kima connects to the speaker again when the connection drops, and the playlist plays on.",
                "body": "Kima's server plays on the speaker itself and gives it the playlist a number of songs at a time. When the connection between the server and the speaker dropped for a moment, the server gave up. The speaker played the songs it still had and then fell silent, until you picked up your phone and started again.\n\nFrom this version on, the server connects to the speaker again and carries on with what is playing. If the speaker has already played all its songs, it is given the playlist from the next song.\n\nA speaker that you switch off while casting is shown as casting for up to two minutes.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.10
    {
        "version": "1.48.10",
        "title": "Kima Hub 1.48.10 \u2014 an older image no longer runs on a newer database",
        "summary": "An image now refuses to start on a database that a newer version has already updated, and the image tag latest follows the newest stable version.",
        "date": "2026-12-16",
        "items": [
            {
                "kind": "note",
                "key": "fork.14810.newerdb",
                "title": "Protection against going back a version",
                "summary": "An older image stops at start instead of running on a newer database.",
                "body": "When a newer version of Kima has updated the database, an older version cannot work with it. Until now such an older image started anyway. It then looked like an empty installation, and the apps you had linked dropped their link.\n\nFrom this version on, the image checks this first. If the database is newer than the image, it stops, says so in the container log and changes nothing. Set the image tag back to the version you were running, or to a newer one, and Kima starts as before.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.14810.latest",
                "title": "The tag latest follows the newest version",
                "summary": "ghcr.io/oxygengs/kima-hub:latest now points at the newest stable version.",
                "body": "The image tag latest had stayed on version 1.10.0. From this version on it moves with every stable release, so a pull is enough to update.\n\nA numbered tag such as v1.48.10 still keeps an installation on the version you chose. Make a backup of the data volume before you update.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.9
    {
        "version": "1.48.9",
        "title": "Kima Hub 1.48.9 \u2014 Debian security update in the image",
        "summary": "The image now carries a Debian security update for the packages that manage system accounts. Nothing changes in how Kima works.",
        "date": "2026-12-16",
        "items": [
            {
                "kind": "note",
                "key": "fork.1489.debian",
                "title": "Debian security update",
                "summary": "The image has the newest Debian fix for the system's account tools.",
                "body": "Debian published a fix for a fault in the packages that manage the system's own accounts (passwd and login.defs, CVE-2026-150246). The image of version 1.48.8 was built before that fix. This version has it.\n\nKima itself is the same as in 1.48.8. Update the usual way; your library and settings stay as they are.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.8
    {
        "version": "1.48.8",
        "title": "Kima Hub 1.48.8 \u2014 Shuffle and repeat on a speaker, and your AcoustID key",
        "summary": "While you cast, shuffle, repeat and changes to the queue now reach the speaker. Settings has a new field for your own AcoustID key, which AcoustID asks for from 1 January 2027.",
        "date": "2026-12-15",
        "items": [
            {
                "kind": "note",
                "key": "fork.1488.cast",
                "title": "Shuffle, repeat and the queue on a speaker",
                "summary": "What you change in the player while casting now reaches the speaker.",
                "body": "While you cast, the speaker used to play the list it got at the start and nothing else. Now it follows the player in your browser: switch shuffle on or off, set repeat, or add a song to the queue, and the speaker does the same. The song that is playing plays on.\n\nThe Android app gets this in a later version of the app.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1488.acoustid",
                "title": "Your own AcoustID key",
                "summary": "AcoustID asks for your own key from 1 January 2027. You can add it now.",
                "body": "Kima recognises songs by their sound with AcoustID. From 1 January 2027 AcoustID only answers when your own user key is sent along. The key is free: sign in at acoustid.org and copy it from your account page.\n\nAn administrator adds it under Settings, Artwork, in the field AcoustID User Key. Without the key, recognising songs by sound stops on that date; everything else keeps working.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.7
    {
        "version": "1.48.7",
        "title": "Kima Hub 1.48.7 \u2014 Previous works on a speaker",
        "summary": "While you cast, Previous goes to the song before the one you started with, and picking two lists quickly no longer restarts the speaker with the wrong one.",
        "date": "2026-12-15",
        "items": [
            {
                "kind": "note",
                "key": "fork.1487.cast",
                "title": "Previous works on a speaker",
                "summary": "Previous reaches the song before the one a cast started with.",
                "body": "When you started casting in the middle of a list, Previous only started the same song again. It now goes to the song before it, and the list plays on from there.\n\nWhen you picked two lists quickly after each other while casting, the speaker stopped and started again with the first of the two. It now keeps playing and takes the list you picked last.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.6
    {
        "version": "1.48.6",
        "title": "Kima Hub 1.48.6 \u2014 An imported playlist is there at once",
        "summary": "A playlist you import by link appears as soon as the import starts, with the songs you already have, and fills up while the missing songs download.",
        "date": "2026-12-14",
        "items": [
            {
                "kind": "note",
                "key": "fork.1486.import",
                "title": "An imported playlist is there at once",
                "summary": "The playlist appears when the import starts and fills up while the downloads run.",
                "body": "An imported playlist used to appear only after the last missing song had been downloaded, which could take a long time for a long list.\n\nThe playlist now appears as soon as the import starts. The songs you already have are in it at once. Songs that still have to come are shown as waiting, at their own place in the list, and take that place when their download is in.\n\nYou get one notification when the import is done. If you cancel an import, the playlist stays when it already holds songs.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.5
    {
        "version": "1.48.5",
        "title": "Kima Hub 1.48.5 \u2014 Casting: the right volume, and another playlist plays on",
        "summary": "While casting, the volume slider shows the speaker's real volume instead of full, and picking another playlist plays on the same speaker instead of ending the cast.",
        "date": "2026-12-12",
        "items": [
            {
                "kind": "note",
                "key": "fork.1485.fixes",
                "title": "Casting: the right volume, and another playlist plays on",
                "summary": "The volume slider shows what the speaker really does, and another playlist no longer ends the cast.",
                "body": "While casting, the volume slider always stood at full, whatever the speaker's volume was. It now shows the speaker's real volume, in the web app and in the Android app.\n\nPicking another playlist or album while casting meant choosing the speaker again: the cast ended. The speaker is now given the new songs while it keeps playing.\n\nAndroid app 0.7.2-beta.1 goes with this: while casting, the phone's volume keys set the speaker's volume, and the notification and the lock screen show what the speaker plays.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.4
    {
        "version": "1.48.4",
        "title": "Kima Hub 1.48.4 \u2014 Large files, podcast feeds and safer defaults",
        "summary": "Songs over 2 GiB now appear in your library, a podcast feed with a wrong figure no longer loses new episodes, and a server fault no longer counts as a wrong password.",
        "date": "2026-12-11",
        "items": [
            {
                "kind": "note",
                "key": "fork.1484.fixes",
                "title": "Large files, podcast feeds and safer defaults",
                "summary": "Very large songs are filed, podcast feeds with a wrong figure still deliver new episodes, and sign-in and setup defaults are safer.",
                "body": "A song file over 2 GiB, such as a long hi-res WAV or DSF, was listed as a scan error and never appeared; it is now filed at the next library scan. The first start after this update changes how file sizes are stored, which can take a moment on a large library.\n\nA podcast feed that lists a wrong size, length, episode number or date no longer stops that show's new episodes being stored; the wrong figure counts as unknown.\n\nA server fault while your password is checked, on the web or in a Subsonic app, no longer counts as one of the 20 wrong tries that lock an account for 15 minutes.\n\nFor administrators: an empty ALLOWED_ORIGINS setting now counts as not set instead of refusing every page, and the example docker-compose.yml no longer opens its Postgres and Redis to the whole network.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.3
    {
        "version": "1.48.3",
        "title": "Kima Hub 1.48.3 \u2014 Clearer enrichment failures",
        "summary": "The failures under Library enrichment say what went wrong in words, in your language, and a song AcoustID refuses is no longer asked again and again.",
        "date": "2026-12-10",
        "items": [
            {
                "kind": "note",
                "key": "fork.1483.failures",
                "title": "Clearer enrichment failures",
                "summary": "The list of failures in Settings says why something failed in words, and a request AcoustID refuses is closed instead of retried for ever.",
                "body": "Under Settings \u2192 Library enrichment, the list of failures showed codes such as INCONCLUSIVE and, for songs AcoustID would not look up, only the number 400. The code is now shown in words in your language (for example \"Will be tried again\" or \"Damaged file\"), and a song AcoustID refuses now shows AcoustID's own reason, such as an invalid fingerprint. Such a song was asked again at every retry, with the same answer; it is now closed straight away, and \"Retry what didn't work\" asks once more. The button that opens the list now reads naturally in every language. Songs whose file is not found disappear from the list once a library scan has seen that the file is gone.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.2
    {
        "version": "1.48.2",
        "title": "Kima Hub 1.48.2 \u2014 The vibe map no longer waits for ever",
        "summary": "The vibe map could keep saying it was charting your library for days, a few dozen tracks short of the total. It now waits only for analysis the server is still going to do.",
        "date": "2026-12-10",
        "items": [
            {
                "kind": "note",
                "key": "fork.1482.vibemap",
                "title": "The vibe map no longer waits for tracks that will not be analysed",
                "summary": "Tracks whose file is gone, and sound vectors whose analysis failed, kept the map waiting with a count that never reached the total. They no longer do.",
                "body": "The vibe map is drawn once every track that can be analysed has been. It also counted two kinds of track the server never goes back to by itself: a track whose file is no longer in the library, and the sound vector of a track whose analysis failed. With either of those in the library, the page said \"8,213 of 8,250 tracks analysed\" and never moved on. The map now waits only for work the server is still going to do. A track left out appears on the map once its file returns or its analysis succeeds. Nothing needs to be done: the map is drawn within a few minutes of updating.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.1
    {
        "version": "1.48.1",
        "title": "Kima Hub 1.48.1 \u2014 A library scan and the daily cleanup no longer collide",
        "summary": "A song could be left out of a library scan, or an album dropped from the library until the next scan, when the scan ran at the same moment as the cleanup of artists without albums. That can no longer happen.",
        "date": "2026-12-10",
        "items": [
            {
                "kind": "note",
                "key": "fork.1481.scanrace",
                "title": "A scan and the cleanup no longer get in each other's way",
                "summary": "A new artist's first album could be lost when the cleanup of artists without albums ran at the very moment a scan was adding it. The cleanup now waits for the scan, and the scan tries a file again.",
                "body": "Shortly after the server starts, once a day, and at the end of each scan, Kima Hub removes artists that have no album. A scan adds a new artist first and its album a moment later. When the cleanup ran exactly in between, the scan reported a database error for that song and left it out until the next scan; a fraction later, the cleanup could remove the album that had just been added, also until the next scan. Your music files were never touched. The cleanup now checks and removes in one step that waits for a scan that is writing, and a scan that finds its artist gone processes the file once more. Nothing needs to be done; a song that was left out comes back with the next scan.",
                "links": []
            }
        ]
    },
    // release-candidate:1.48.0
    {
        "version": "1.48.0",
        "title": "Kima Hub 1.48.0 \u2014 Administrator rights for a linked computer",
        "summary": "An administrator who links the Kima Hub desktop app can now give that computer administrator rights. Phones stay without them, and nothing changes unless you choose it.",
        "date": "2026-12-10",
        "items": [
            {
                "kind": "note",
                "key": "fork.1480.admin",
                "title": "Give a linked computer administrator rights",
                "summary": "When you approve the link of the desktop app as an administrator, a switch lets that computer manage the server. It is off by default.",
                "body": "Until now an installed app could never manage the server, also when your account is an administrator. For the Kima Hub desktop app you can now decide otherwise: when you approve its link in Settings \u2192 Native Apps, a switch gives that computer administrator rights. Anyone who can use the app on that computer can then manage the server, so the switch is off by default. It is never offered for a phone or to a standard user, and an app cannot ask for it by itself. A computer with the rights is marked in the list of linked devices; remove it there to take the rights away. A computer that is linked already has to sign out and link again. This needs desktop app 0.3.0-beta.1.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1480.pairing",
                "title": "An approval is for the device you saw",
                "summary": "Approving a link now names the device by its pairing number. If another device took its place, nothing is approved.",
                "body": "The page where you approve a new device shows its name and a short number that the device shows too. The approval now carries that number. If the device you looked at has left and another one waits in its place, the server approves nothing and the page tells you that another device is waiting.",
                "links": []
            }
        ]
    },
    // release-candidate:1.47.0
    {
        "version": "1.47.0",
        "title": "Kima Hub 1.47.0 \u2014 Play on a speaker from the Android app",
        "summary": "The server now gives the Android app what it needs to play on a Cast speaker and to control it. Casting from the web app works as before.",
        "date": "2026-12-10",
        "items": [
            {
                "kind": "note",
                "key": "fork.1470.apps",
                "title": "Android Auto, a widget and speakers in the Android app",
                "summary": "The next test version of the Android app works in a car, has a widget for the home screen and can play on a Cast speaker. Playing on a speaker needs this server version.",
                "body": "The new test version of the Kima Hub app for Android (android-v0.5.0-beta.1, on the project's releases page) shows your library in Android Auto, with search by voice. It adds a widget for the home screen, a tile in the quick settings and shortcuts on the app's icon. It can also hand the music to a Cast speaker on your network, control it, and take the music back to the phone. As in the web app, the server plays on the speaker, so the music goes on when the phone sleeps. The car and the widget work with any server; the speaker button appears only when the server runs this version or later.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1470.cast",
                "title": "Clearer answers when casting fails",
                "summary": "When a speaker cannot be reached or cannot play, the server now says which of the reasons it was, so an app can explain it in your language.",
                "body": "Each refusal to start or control a cast now carries a short code next to its sentence: the speaker is gone, the speaker cannot be reached, nothing in the queue can be played on a speaker, and so on. A seek or a volume change without a value is refused instead of being guessed. Casting from the web app works as before.",
                "links": []
            }
        ]
    },
    // release-candidate:1.46.0
    {
        "version": "1.46.0",
        "title": "Kima Hub 1.46.0 \u2014 Podcasts, audiobooks and more, in the Android app",
        "summary": "The server now gives the Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. Nothing changes in the web app.",
        "date": "2026-12-09",
        "items": [
            {
                "kind": "note",
                "key": "fork.1460.apps",
                "title": "Podcasts, audiobooks and more in the Android app",
                "summary": "The next test version of the Android app plays podcasts and audiobooks and shows your notifications, Discover Weekly and Release Radar. It needs this server version.",
                "body": "The new test version of the Kima Hub app for Android (android-v0.4.0-beta.1, on the project's releases page) brings the rest of Kima to the phone: podcasts with episodes you can keep offline, audiobooks with chapters, a playback speed and skip buttons for spoken audio, your notifications, search by sound, Discover Weekly and Release Radar. Where you stopped in an episode or a book is shared with the web app. These parts appear in the app only when the server runs this version or later; on an older server the app works as before.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1460.podcasts",
                "title": "Podcast progress is checked before it is saved",
                "summary": "The server no longer stores a listening position for an episode that does not exist or a show you do not follow.",
                "body": "When a player saves where you are in a podcast episode, the server now checks that the position is a real number and that the episode belongs to a show you follow. Listening in the web app works as before. Only one thing changes: a position that arrives after you unfollowed the show is no longer kept.",
                "links": []
            }
        ]
    },
    // release-candidate:1.45.0
    {
        "version": "1.45.0",
        "title": "Kima Hub 1.45.0 \u2014 Music for offline, in the Android app",
        "summary": "The Android app can keep albums, playlists and tracks on the phone and play them without a connection; an administrator decides who may. Installed apps never get administrator rights, and the vibe map appears sooner.",
        "date": "2026-12-09",
        "items": [
            {
                "kind": "note",
                "key": "fork.1450.offline",
                "title": "Keep music offline in the Android app",
                "summary": "The Android app downloads music and plays it without a connection. A new switch decides who may.",
                "body": "The new test version of the Kima Hub app for Android (android-v0.3.0-beta.1, on the project's releases page) can keep albums, playlists and single tracks on the phone and play them with no connection. Likes and plays made offline are sent later, and a play is recorded at the time you listened. Settings \u2192 User Management has a third switch per person, \"Keep music offline\", on by default. Switch it off and that person's app removes its downloads the next time it reaches the server. The server cannot check a phone, so treat the switch as an agreement the app keeps, not as a lock.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1450.appkeys",
                "title": "Installed apps are never administrators",
                "summary": "A phone or desktop app linked to an administrator's account can listen, but cannot manage the server.",
                "body": "When an app links to your account with a code, it gets a key of its own. From now on such a key never has administrator rights, also when the account is an administrator: a lost phone cannot manage users or change server settings. Everything you do for yourself in the app still works. Keys you make by hand under Settings are unchanged, and so is the web app. The device list shows \"No administrator rights\" next to such a key.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1450.vibe",
                "title": "The vibe map appears sooner",
                "summary": "The map no longer waits for a few stubborn files, and shows how far the analysis is.",
                "body": "The vibe map used to wait until every track had been analysed, so a few files that kept failing could hold it back for hours. It now waits only for tracks that have not been tried yet, and the page says how many tracks are analysed while you wait. Tracks you moved or renamed keep their analysis and their place on the map. In the sidebar, the Playlists heading itself now opens all playlists.",
                "links": []
            }
        ]
    },
    // release-candidate:1.44.0
    {
        "version": "1.44.0",
        "title": "Kima Hub 1.44.0 \u2014 Continue at the same second",
        "summary": "Pause a song on one device and continue it on another at the same second: the web app now saves and reads where you are inside a track. A first test version of the Kima Hub Android app is available.",
        "date": "2026-12-07",
        "items": [
            {
                "kind": "note",
                "key": "fork.1440.second",
                "title": "Continue at the same second",
                "summary": "The web app remembers where you are inside a song, across devices.",
                "body": "The web app now saves how far into a song you are: when you pause, every half minute while it plays, and when you leave the tab. Open Kima on another device, or reload the page, and the song continues at that second instead of at its beginning. A page that is open but silent follows within half a minute; a device that is playing keeps its own place. The Kima Hub Android app already did this, so a computer and a phone now continue each other.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1440.android",
                "title": "The Android app: a first test version",
                "summary": "A signed pre-release of the Kima Hub app for Android is on the project's releases page.",
                "body": "The Kima Hub app for Android links to your own server with a QR code, plays your library in the background and shares its queue with your other devices. A first signed test version is published on the project's GitHub releases page as a pre-release. It is still being tested: expect rough edges, and tell us what you find. Nothing changes for the web app or for Subsonic apps.",
                "links": []
            }
        ]
    },
    // release-candidate:1.43.0
    {
        "version": "1.43.0",
        "title": "Kima Hub 1.43.0 \u2014 Hearts and linked apps",
        "summary": "Like songs with a heart in the web app, link an app to your account with a QR code instead of your password, and see and unlink your devices more easily. The server is also ready for the Kima Hub Android app, which is still being tested.",
        "date": "2026-12-07",
        "items": [
            {
                "kind": "note",
                "key": "fork.1430.hearts",
                "title": "A heart for your songs",
                "summary": "Like songs in album lists and in the player.",
                "body": "Songs have a heart in the album lists (on tablets and larger screens), in the player bar and in the full-screen player. Tap it to like a song, tap again to undo. These are the same likes a Subsonic app such as Symfonium shows as stars: a star set there is a heart here, and the other way round.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1430.link",
                "title": "Link an app without your password",
                "summary": "Settings, Native Apps, Link a device: a QR code or a one-time code.",
                "body": "The page that links an app to your account now has its place in Settings under Native Apps. It shows a QR code and a one-time code. The app that asks to be linked shows a number, and Kima shows the same number before you approve, so you know you are approving your own device. The app gets a key of its own; your password is never stored on it.",
                "links": [
                    {
                        "label": "Link a device",
                        "href": "/device"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1430.devices",
                "title": "Know and unlink your devices",
                "summary": "The device list names the app behind each key, and a password change can unlink everything.",
                "body": "The list of linked devices says which app uses a key, once that app has connected. When you change your password you can tick \"Also unlink all apps and devices\": every app and Subsonic client then has to be linked again. Leave it unticked and nothing changes for them. Use it after losing a phone.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1430.android",
                "title": "Ready for the Android app",
                "summary": "The server now has what the Kima Hub Android app needs. The app itself is not published yet.",
                "body": "A Kima Hub app for Android is being built and tested: it links to your own server, plays your library in the background and shares its queue with your other devices. This version of the server contains everything that app needs. The app is not available for download yet; nothing changes for the web app or for Subsonic apps.",
                "links": []
            }
        ]
    },
    // release-candidate:1.42.0
    {
        "version": "1.42.0",
        "title": "Kima Hub 1.42.0 \u2014 Cleaner and more reliable",
        "summary": "Kima Connect makes way for casting to speakers and TVs, songs that moved on disk play again, and over a hundred bugs across the player, pages, Subsonic and the server are fixed.",
        "date": "2026-12-05",
        "items": [
            {
                "kind": "note",
                "key": "fork.1420.casting",
                "title": "Play on speakers and TVs",
                "summary": "The Connect button is now a Cast button for speakers and TVs.",
                "body": "Kima Connect, which moved playback between your own browsers and phones, has been removed. The button in the player now opens the speaker list straight away: pick a Chromecast speaker, soundbar or TV and Kima plays there. To continue on another device, just open Kima there and press play.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1420.moved",
                "title": "Moved songs play again",
                "summary": "Songs whose files were moved or renamed play again, with likes and playlists intact.",
                "body": "When a file was moved or renamed, Kima indexed it again as a new song and kept the old entry as missing. Playlists, likes and play history kept pointing at the old entry, so those songs could not be played and the Library Doctor counted them as missing. Kima now connects such entries to the file at its new place, automatically at startup and after every scan. Songs that are really gone stay listed as missing.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1420.player",
                "title": "A steadier player",
                "summary": "Shuffle, the sleep timer, seeking and audiobook progress behave as expected.",
                "body": "Shuffle keeps its order after a reload, the sleep timer also works when the full-screen player is closed, Next works with repeat-one, a click on the seek bar jumps once, and audiobook and podcast progress is saved when you switch to something else. A skip on another device no longer makes this device play the old song.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1420.apps",
                "title": "Better with Subsonic apps",
                "summary": "Apps such as Symfonium get the formats, bitrates, podcasts and search results they ask for.",
                "body": "Podcast episodes play in Subsonic apps, the bitrate an app asks for is respected, search results scroll without jumps or duplicates, and playlist edits stay in step with what the app shows.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1420.fixes",
                "title": "Many fixes everywhere",
                "summary": "Sessions survive a server restart, pages translate fully and several permission gaps are closed.",
                "body": "You stay signed in when the server restarts briefly, dragging in playlists lands where you drop, release dates no longer slip a day, and more texts are translated. On the server, permissions are checked more strictly, two people setting up Kima at the same time can no longer both become admin, and Discover downloads are handled more carefully.",
                "links": []
            }
        ]
    },
    // release-candidate:1.41.2
    {
        "version": "1.41.2",
        "title": "Kima Hub 1.41.2 \u2014 Casting that just works",
        "summary": "While Kima plays on a speaker, the song you tap plays there; speakers are also found when you open Kima on your own domain; and player menus open over the side panel.",
        "date": "2026-12-05",
        "items": [
            {
                "kind": "note",
                "key": "fork.1412.speaker-play",
                "title": "The song you pick plays on the speaker",
                "summary": "Tapping a song while casting plays it on the speaker.",
                "body": "While Kima was playing on a speaker, tapping a song started it on your phone or computer while the speaker carried on with the old queue. Now the song you tap, and the songs after it, play on the speaker you are casting to. Play, pause, next and previous in the regular player control the speaker too. When you stop casting, songs play on your own device again. Tip: if an app such as Symfonium was also casting to the same speaker, stop casting there first.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1412.find-anywhere",
                "title": "Speakers found from anywhere",
                "summary": "Your speakers show up also when you open Kima on your own web address.",
                "body": "When you opened Kima on your own web address, for example through a tunnel or a proxy, Kima could not tell which home network to search, and the cast menu stayed empty. Kima now also tries the networks home routers use by default and remembers where it found your speakers, so they show up without typing an IP address.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1412.menus",
                "title": "Player menus over the side panel",
                "summary": "Sound Lab and the cast menu open over the side panel.",
                "body": "With the side panel on the right open, the Sound Lab and cast menus from the player opened behind it. They now open on top.",
                "links": []
            }
        ]
    },
    // release-candidate:1.41.1
    {
        "version": "1.41.1",
        "title": "Kima Hub 1.41.1 \u2014 Speakers without setup",
        "summary": "Kima now finds Chromecast speakers and TVs on your home network by itself: open the cast menu and tap your speaker.",
        "date": "2026-12-05",
        "items": [
            {
                "kind": "note",
                "key": "fork.1411.speakers",
                "title": "Speakers without setup",
                "summary": "Your speakers show up in the cast menu by themselves.",
                "body": "Open the cast menu next to the player: Kima searches the home network your phone or computer is on and lists your Chromecast speakers and TVs, soundbars with Chromecast built-in included. Tap one and the music plays there. You no longer need to add a speaker by its IP address or change the Docker network; that option stays under Speaker not listed? for the rare speaker that is not found.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.41.0
    {
        "version": "1.41.0",
        "title": "Kima Hub 1.41.0 \u2014 Play on your speakers",
        "summary": "Kima now plays on Chromecast speakers and TVs from the server, the way Spotify Connect works, and Subsonic apps such as Symfonium see every song in your playlists again.",
        "date": "2026-12-05",
        "items": [
            {
                "kind": "note",
                "key": "fork.1410.speakers",
                "title": "Play on your speakers",
                "summary": "Choose a speaker or TV in the cast menu; the Kima server plays on it and your phone is the remote.",
                "body": "Open the cast menu next to the player and choose a speaker under Speakers and TVs. Your queue carries on there from the current song. The Kima server plays on the speaker itself, so music keeps going when your phone sleeps or leaves, and it works from any browser, iPhones included. Previous, play/pause, next, seeking and volume go straight to the speaker, and a Playing on bar shows on every page. If Kima does not find your speaker, an admin adds it by its IP address in the same menu; the Google Home app shows the address under the speaker's settings. This replaces casting from Chrome.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1410.symfonium",
                "title": "Every song in Symfonium playlists",
                "summary": "Apps such as Symfonium see the complete playlists again.",
                "body": "A full library sync from apps such as Symfonium could hit Kima's per-minute request limit, and the refused requests left songs out of the app's library and so out of its playlists. The limit is now as generous as the web app's and covers no longer count toward it. Run a full sync in the app once after updating.",
                "links": []
            }
        ]
    },
    // release-candidate:1.40.0
    {
        "version": "1.40.0",
        "title": "Kima Hub 1.40.0 \u2014 Cast to a Chromecast",
        "summary": "Cast your queue to a Chromecast, use the cast menu comfortably on phones, and keep Subsonic apps such as Symfonium playing from song to song.",
        "date": "2026-12-05",
        "items": [
            {
                "kind": "note",
                "key": "fork.1400.chromecast",
                "title": "Cast to a Chromecast",
                "summary": "Play your queue on a Chromecast from the cast menu, in Chrome.",
                "body": "Open the cast menu and choose Cast to a Chromecast. Your queue plays on the Chromecast from the current song and position, and the music on your phone or computer pauses. While casting, the menu has previous, play/pause, next and Stop casting. Casting works in Chrome on Android and on computers; iPhone browsers and Firefox cannot cast. Podcasts and audiobooks cannot be cast yet.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1400.connectmobile",
                "title": "Cast menu fits on phones",
                "summary": "The cast menu no longer runs off the screen on phones.",
                "body": "On phones the cast menu used to run off the left edge of the screen. It now opens across the screen and scrolls when it is taller than the screen. On computers it opens next to the button as before.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1400.subsonic",
                "title": "Subsonic apps keep playing",
                "summary": "Apps such as Symfonium no longer stop at the end of a song.",
                "body": "Apps such as Symfonium make many requests while they sync your library and load covers. When an app used up Kima's per-minute limit, the request for the next song was refused and playback stopped until you pressed next. Playing and downloading songs no longer count toward that limit. A song whose file cannot be read halfway through no longer leaves the app waiting forever, and m4a and Ogg files report their real format.",
                "links": []
            }
        ]
    },
    // release-candidate:1.39.1
    {
        "version": "1.39.1",
        "title": "Kima Hub 1.39.1 \u2014 The right song in the player",
        "summary": "While a song preview plays, the player now shows that song instead of the paused one.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1391.preview",
                "title": "Previews show in the player",
                "summary": "The player shows the song you are previewing, not the paused one.",
                "body": "Songs marked Preview are not in your library, so Kima plays a short sample and pauses your music. The player kept showing the paused song, which made it look as if the wrong song was playing. Now the player shows the previewing song with Preview playing, its play button becomes Stop preview, and the previewing row is highlighted. Stopping the preview resumes your music as before.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.39.0
    {
        "version": "1.39.0",
        "title": "Kima Hub 1.39.0 \u2014 A leaner image",
        "summary": "The all-in-one image drops a second Python, removing 21 HIGH scanner findings.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1390.image",
                "title": "One Python instead of two",
                "summary": "The image no longer carries Debian's extra Python 3.13.",
                "body": "Supervisor, the process manager that keeps Kima's services running, now runs on the image's own Python 3.11 instead of pulling in a second Python. The image scan drops from 516 to 495 HIGH findings. Nothing changes in how Kima works, and there is no database migration.",
                "links": [
                    {
                        "label": "Open Home",
                        "href": "/"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.38.0
    {
        "version": "1.38.0",
        "title": "Kima Hub 1.38.0 \u2014 Your language, everywhere",
        "summary": "Your language now follows your account to every device, pages load lighter, and What's New speaks German, French and Spanish.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1380.account",
                "title": "Your language on every device",
                "summary": "Kima remembers your language in your account.",
                "body": "When you're signed in, the language you pick is saved to your account. Sign in on another phone, computer or TV and Kima opens in that language right away. A language Kima only guessed from your browser is never saved.",
                "links": [
                    {
                        "label": "Choose your language",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1380.lighter",
                "title": "Lighter pages",
                "summary": "Pages in your language are smaller and load faster.",
                "body": "Kima no longer puts the whole translation into every page. Your browser downloads it once and keeps it, and pages still appear in your language straight away, without English first.",
                "links": [
                    {
                        "label": "Open Home",
                        "href": "/"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1380.copy",
                "title": "Better German, French and Spanish",
                "summary": "Release notes in your language, and smoother translations.",
                "body": "What's New now appears in German, French and Spanish too. The translations were reviewed: one word per idea throughout, shorter button labels and a few corrected sentences, including the Discover line in Stats.",
                "links": [
                    {
                        "label": "Open Stats",
                        "href": "/stats"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.37.0
    {
        "version": "1.37.0",
        "title": "Kima Hub 1.37.0 \u2014 Your language from the first page",
        "summary": "Kima opens in your browser's language and shows it straight away, without English first.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1370.detect",
                "title": "Your language from the start",
                "summary": "New visitors see Kima in their browser's language.",
                "body": "On a first visit Kima uses your browser's language when it offers it: German, French, Spanish or Dutch, and English otherwise. A language you pick yourself always wins and is remembered in this browser.",
                "links": [
                    {
                        "label": "Choose your language",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1370.noflash",
                "title": "No English flash",
                "summary": "Pages appear in your language straight away.",
                "body": "Kima now builds each page in your language before it reaches the browser, so you no longer see English text for a moment while the translation loads. Choices you made earlier are carried over automatically.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.36.0
    {
        "version": "1.36.0",
        "title": "Kima Hub 1.36.0 \u2014 Speaks your language",
        "summary": "Kima now speaks German, French and Spanish too, and loads only the language you use.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1360.languages",
                "title": "Deutsch, Fran\u00e7ais, Espa\u00f1ol",
                "summary": "Choose German, French or Spanish next to English and Dutch.",
                "body": "Every screen of Kima is now available in German, French and Spanish. Pick your language in the top bar, the mobile menu or Settings; it is saved in this browser. Dates, numbers, relative times and the Stats labels follow your choice. Release notes like this one stay in English for the new languages.",
                "links": [
                    {
                        "label": "Choose your language",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1360.lighter",
                "title": "Lighter for everyone",
                "summary": "Kima downloads only the language you use.",
                "body": "Each language now loads only when someone picks it, Dutch included. English pages no longer download any translations, and a saved language starts loading before the page appears. Sentences with a name or a number in them are now translated as a whole, so every language can use its own word order.",
                "links": [
                    {
                        "label": "Open Stats",
                        "href": "/stats"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.35.0
    {
        "version": "1.35.0",
        "title": "Kima Hub 1.35.0 \u2014 A newer foundation",
        "summary": "The all-in-one image now runs on Debian 13, with fewer known vulnerabilities and current system libraries.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1350.debian13",
                "title": "Debian 13 under the hood",
                "summary": "The image moves from Debian 12 to Debian 13, with fewer known vulnerabilities.",
                "body": "Kima's all-in-one image now builds on Debian 13 with current system libraries, including FFmpeg 7.1. The scan of the image drops from 553 to 516 high and from 17 to 10 critical findings. PostgreSQL stays at version 16 and the audio analysis keeps the same validated Python versions, so your library, sound analysis and GPU setup carry over.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1350.reindex",
                "title": "One-time index rebuild on the first start",
                "summary": "The first start after updating rebuilds the database's text indexes once.",
                "body": "Debian 13 sorts text slightly differently, so the first start rebuilds the database's text indexes before Kima opens. On large libraries this can take a few minutes; later restarts skip it. Keep a cold backup of /data before updating: going back to v1.34.1 or older afterwards requires that pre-update copy.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.34.1
    {
        "version": "1.34.1",
        "title": "Kima Hub 1.34.1 \u2014 Finishing touches",
        "summary": "Buttons in the new style, the last texts translated into Dutch, and quieter code and tests behind the scenes.",
        "date": "2026-12-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1341.polish",
                "title": "Buttons and translations",
                "summary": "Every button follows the new design, and the last English-only texts are translated.",
                "body": "The shared buttons now use the same rounded shape, thin borders and accent focus ring as the rest of the redesign, with the accent from your Branding settings. The Audiobooks title, onboarding, the playlist import counters and selection controls, the library delete dialogs, not-found messages and the activity panel are now available in English and Dutch.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1341.quality",
                "title": "Quieter code behind the scenes",
                "summary": "Fewer code warnings and more reliable automated tests; nothing changes in how Kima works.",
                "body": "Navigation now resets menus and selections directly when you change pages instead of one step later, and several automated backend tests share one consistent setup so they no longer fail intermittently. There are no changes to your library, settings or integrations.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1341.security",
                "title": "Security update for text cleaning",
                "summary": "The library that cleans HTML in descriptions and notes is updated to fix a reported security issue.",
                "body": "Kima uses DOMPurify to strip unsafe code from texts such as podcast descriptions before showing them. Version 3.5.0 fixes a high-severity issue reported in 3.4.17. Nothing changes in how these texts look.",
                "links": [
                    {
                        "label": "Open podcasts",
                        "href": "/podcasts"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.34.0
    {
        "version": "1.34.0",
        "title": "Kima Hub 1.34.0 \u2014 Every page in the new look",
        "summary": "The redesign now reaches every page: playlists, albums, artists, podcasts, audiobooks, Discover, stats, queue and search share one calm style.",
        "date": "2026-12-03",
        "items": [
            {
                "kind": "note",
                "key": "fork.134.pages",
                "title": "Every page in the new design",
                "summary": "One calm style across the whole app, tinted by your Branding colour.",
                "body": "Playlists, albums, artists, your library, Home, podcasts, audiobooks, Discover, Flow, Release Radar, stats, the queue with DJ Studio, search, downloads and devices now use the same dark surfaces, thin borders, rounded shapes, fields and buttons as Studio and Settings. Page headings follow the same layout, and the accent colour everywhere comes from your Branding settings instead of fixed purple, green or blue accents. Nothing changes in how the pages work.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.134.polish",
                "title": "TV navigation and translations",
                "summary": "The right TV tab stays selected on detail pages, and more text is translated.",
                "body": "In the TV layout, playlist, album and artist pages now keep the matching tab selected, and Back returns to that tab instead of Home. About 110 remaining texts, including the Sound Lab panel, the Kima Connect transfer prompt, DJ Studio, the queue and Flow, now come from the English and Dutch translations.",
                "links": [
                    {
                        "label": "Open Discover",
                        "href": "/discover"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.33.0
    {
        "version": "1.33.0",
        "title": "Kima Hub 1.33.0 \u2014 Make the glow yours",
        "summary": "Appearance and Branding on one page, with a choice of glow colour, glow effect and an optional film grain.",
        "date": "2026-12-03",
        "items": [
            {
                "kind": "note",
                "key": "fork.133.appearance",
                "title": "Appearance and Branding on one page",
                "summary": "Every visual choice now lives under Settings > Appearance, with a live preview.",
                "body": "Appearance now starts with a live preview, followed by the ambient glow, text capitalization and the Browse shortcut. Administrators find the installation branding (name, colours, logo and icon) further down the same page, so Branding is no longer a separate menu item. Old links to the Branding section open the new page.",
                "links": [
                    {
                        "label": "Open Appearance",
                        "href": "/settings#appearance"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.133.glow",
                "title": "Choose the glow colour and effect",
                "summary": "Follow the cover, use the accent colour or pick your own, in four effects.",
                "body": "The ambient glow can follow the cover of what is playing, use the accent colour, or use a colour of your own from seven calm presets or any colour you pick. Choose between Soft, Spotlight, Aurora (two blended tones) and Wash, and add an optional film grain. The glow stays a static gradient without blur or animation, and the choices are saved in this browser.",
                "links": [
                    {
                        "label": "Try the glow",
                        "href": "/settings#appearance"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.32.0
    {
        "version": "1.32.0",
        "title": "Kima Hub 1.32.0 \u2014 Settings in the new look",
        "summary": "Settings redesigned to match the rest of the app, and expandable Library and Discover menus in the sidebar.",
        "date": "2026-12-03",
        "items": [
            {
                "kind": "note",
                "key": "fork.132.settings",
                "title": "Settings in the new design",
                "summary": "A calmer, clearer Settings page that matches Studio and the player.",
                "body": "Settings has a new overview with a tile per group, a sidebar that looks like the main navigation with a search box, and every section on its own card with the same fields, buttons and switches as the rest of the app. On phones one section picker replaces the sideways-scrolling row. All settings work exactly as before, and the accent color follows your Branding settings.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.132.nav",
                "title": "Expandable Library and Discover menus",
                "summary": "Arrows in the sidebar show and hide the pages under Library and Discover.",
                "body": "Library and Discover now have an arrow on the right of their sidebar row. Use it to open or close their pages without leaving the current page. The area you are in opens automatically and your choice is remembered in this browser. The mobile menu works the same way.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.31.0
    {
        "version": "1.31.0",
        "title": "Kima Hub 1.31.0 \u2014 A new look",
        "summary": "A redesigned app: calm dark design in your own Branding color, simpler navigation, a Studio area, quick search with \u2318K and a new player.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.131.look",
                "title": "A calmer, modern design in your color",
                "summary": "Near-black surfaces with one accent color that follows your Branding settings.",
                "body": "The whole app uses one consistent set of surfaces, borders and rounded corners. The accent color everywhere, including the new player and Studio, comes from the color you choose in Branding settings, and the player shows only a faint glow from the current album art.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.131.nav",
                "title": "Simpler navigation and quick search",
                "summary": "Home, Library, Discover and Studio, plus a command palette.",
                "body": "The sidebar and the mobile tab bar now have four clear areas: Home, Library, Discover and Studio. Press \u2318K or Ctrl+K (or /) anywhere to search music or jump straight to an action such as starting Party mode or opening Sound Lab.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.131.studio",
                "title": "Studio: all sound and DJ tools together",
                "summary": "Sound Lab, transitions, DJ Studio and Party mode in one place.",
                "body": "The equalizer and night mode, Auto DJ transitions, DJ Studio and Party mode are no longer hidden in menus. The new Studio area shows them side by side with their current state.",
                "links": [
                    {
                        "label": "Open Studio",
                        "href": "/studio"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.131.player",
                "title": "New player and Now Playing",
                "summary": "A floating player with Studio buttons and a Now Playing view with tabs.",
                "body": "The desktop player floats above the page and has quick buttons for Sound Lab, Auto DJ, Party mode, the queue and devices. Now Playing has Queue, Lyrics, Sound and DJ tabs and shows the next transition. On phones the mini player is smaller and Now Playing has quick buttons for the queue, lyrics, sound and Auto DJ.",
                "links": [
                    {
                        "label": "Open Studio",
                        "href": "/studio"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.30.0
    {
        "version": "1.30.0",
        "title": "Kima Hub 1.30.0 \u2014 Faster, smoother and safer",
        "summary": "A quality release: smoother playback, faster pages and libraries, security hardening and many fixes.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.130.smooth",
                "title": "Smoother playback and pages",
                "summary": "Pages no longer redraw several times a second while music plays.",
                "body": "The playback position now updates only the seek bar, lyrics and other places that show time. Album, artist, playlist and queue pages stay still while music plays, which makes scrolling and typing smoother, especially on phones. Long queues only draw the rows you can see, and every page loads less JavaScript.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.130.faster",
                "title": "Faster library and playlists",
                "summary": "Smaller responses and quicker database queries for big libraries.",
                "body": "Track lists, albums and playlists send much less data, large playlists load several times faster, the home page genres and statistics are calculated far faster and cached, and syncing the queue between devices no longer transfers the whole queue each time. OpenSubsonic apps get faster playlists and no longer see false wrong-password errors when they send many requests at once.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.130.edits",
                "title": "Metadata edits keep the rest automatic",
                "summary": "Editing one field no longer freezes the others.",
                "body": "When an administrator edits an artist, album or track, only the fields that actually change are saved as manual values, so later enrichment still improves the rest. Removing a genre now hides it, and clearing a name or biography shows the automatic value again in the app and in OpenSubsonic clients.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.130.security",
                "title": "Security hardening",
                "summary": "Safer image and podcast downloads, and admin-only server actions.",
                "body": "Cover images, colors and podcast feeds now check every redirect, have time and size limits, and can no longer be used to reach internal network addresses. Connecting or disconnecting Soulseek, starting enrichment and starting an Audiobookshelf sync now require an administrator. Several third-party components were updated.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.130.fixes",
                "title": "Fixes and polish",
                "summary": "Sync between devices, thumbnails, translations and dialogs.",
                "body": "Queue sync between devices no longer depends on each device's clock, so changes are not missed or overwritten. Small cover images update when the original changes. More screens are fully translated into Dutch, a few buttons now work on touch screens, and all dialogs open above the page. Kima Connect uses far fewer background requests.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.29.1
    {
        "version": "1.29.1",
        "title": "Kima Hub 1.29.1 \u2014 Edit and artwork fixes",
        "summary": "Edit and artwork buttons on artist and album pages are visible again, and their windows now open properly above the page.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.1291.edit-buttons",
                "title": "Edit and artwork buttons are visible",
                "summary": "Find Edit details and Artwork Studio next to the artist or album name.",
                "body": "On artist and album pages, the edit (pencil) and Artwork Studio (image) buttons next to the name were invisible because they only appeared on a hover that never triggered. They are now always shown for administrators, with a larger touch target, so they also work on phones and tablets.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1291.dialogs",
                "title": "Edit windows open above the page",
                "summary": "Edit metadata and Artwork Studio are no longer covered by the page behind them.",
                "body": "The Edit metadata and Artwork Studio windows could appear behind parts of the artist or album page, such as the Popular list. They now always open on top of everything. The image URL field no longer shows Kima's internal stored-image id; it stays empty, explains that the image is managed in Artwork Studio, and only changes the image when you enter a new URL.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.29.0
    {
        "version": "1.29.0",
        "title": "Kima Hub 1.29.0 \u2014 Auto DJ, Artwork Studio, smart playlists and party mode",
        "summary": "Smarter transitions, even volume, your own artwork, self-updating playlists and a party queue for your guests.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.129.autodj",
                "title": "Auto DJ crossfades",
                "summary": "Let Kima choose how long each transition should be.",
                "body": "Choose Auto (DJ) in Sound Lab on a desktop browser. For every song change Kima looks at the measured outro and intro: abrupt endings get a short blend, songs that fade out get a longer one, up to 8 seconds. Silence at the end and start of songs is skipped. Tempo and pitch are never changed. Without measurements Kima uses a regular 4-second crossfade.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.129.leveling",
                "title": "Even volume between songs",
                "summary": "Loud tracks are lowered so songs play at a similar level.",
                "body": "Turn on volume leveling in Settings > Playback. Kima uses each track's estimated loudness to lower loud tracks toward a common level. It never boosts quiet songs, so nothing distorts. Works in desktop and Android browsers; iPhone and iPad do not allow per-track volume.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.129.artwork",
                "title": "Artwork Studio",
                "summary": "Upload, crop or pick artist and album images.",
                "body": "Administrators can open Artwork Studio from an album or artist page. Upload your own image and crop it, choose from images Kima finds in your files, folders, Cover Art Archive, Fanart.tv, Deezer or Wikidata, or reset to automatic at any time. Your music files are never modified, and the chosen image also appears in shared links.",
                "links": [
                    {
                        "label": "Open your library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.129.smart",
                "title": "Smart playlists",
                "summary": "Playlists that keep themselves up to date with your rules.",
                "body": "Create a smart playlist and combine rules such as genre, BPM, key, energy, mood, year, length, favorites, play count, last played and recently added. A live preview shows what matches. Kima refreshes the playlist after library scans, daily and on request. Only playable songs from your own library are included.",
                "links": [
                    {
                        "label": "Open playlists",
                        "href": "/playlists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.129.party",
                "title": "Party mode",
                "summary": "Guests request songs from their phone with a QR code.",
                "body": "Start a party from the Queue page and show the QR code. Guests search your library on their phone without an account and request songs. You accept or decline, or let requests in automatically, and accepted songs are added after the current song. Guests never stream music themselves. Limits per guest, a new link button and an end time keep it under control.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.28.2
    {
        "version": "1.28.2",
        "title": "Kima Hub 1.28.2 \u2014 Security update",
        "summary": "Patch a newly published vulnerability in a queue-library dependency of the audio analyzer.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.1282.semver",
                "title": "Patched audio-analyzer dependency",
                "summary": "The audio analyzer now uses a fixed version of a version-parsing library.",
                "body": "The background audio analyzer's queue client depends on python-semver, which had a newly published denial-of-service flaw (CVE-2026-140095) in version parsing. Kima now installs the fixed release 3.1.3. The analyzer only parses the version of Kima's own internal Redis, so the practical exposure was low. No settings, data or music files change.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.28.1
    {
        "version": "1.28.1",
        "title": "Kima Hub 1.28.1 \u2014 Release Radar downloads",
        "summary": "Request new and upcoming albums from Release Radar again, with a documented review of a new FFmpeg advisory.",
        "date": "2026-12-02",
        "items": [
            {
                "kind": "note",
                "key": "fork.1281.radar-download",
                "title": "Release Radar downloads work again",
                "summary": "Requesting an album from Release Radar no longer fails with a missing artist or title error.",
                "body": "The download button on Release Radar now sends the artist and album title shown on the card, which the download service uses to find the release. Previously every radar request stopped with \"artistName and albumTitle are required\". Downloads still follow your configured Lidarr or Soulseek source and your album request permission.",
                "links": [
                    {
                        "label": "Open Release Radar",
                        "href": "/releases"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1281.ffmpeg-review",
                "title": "FFmpeg advisory reviewed",
                "summary": "Kima's audio processing does not use the affected FFmpeg video filter.",
                "body": "A newly published FFmpeg advisory (CVE-2026-135736) concerns the deband video filter. Kima only decodes and transcodes audio with fixed options and never uses that filter or remote filter commands. The Debian FFmpeg package remains installed until a fixed version is available; details are in the image security report.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.28.0
    {
        "version": "1.28.0",
        "title": "Kima Hub 1.28.0",
        "summary": "Prepare intelligent DJ sets, customize desktop sound, blend songs with measured timing, and organize your playlists.",
        "date": "2026-12-01",
        "items": [
            {
                "kind": "note",
                "key": "fork.128.duplicate",
                "title": "Make a private copy of a playlist",
                "summary": "Duplicate a readable playlist without changing the original or losing track order.",
                "body": "Copy a playlist you can read into an independent, private playlist with a new name. Locally playable tracks preserve their order. Pending or unavailable entries are skipped and reported so your copy contains only playable tracks. The source playlist stays unchanged; bounded requests protect large libraries.",
                "links": [
                    {
                        "label": "Open playlists",
                        "href": "/playlists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.128.cover",
                "title": "Give playlists their own covers",
                "summary": "Upload an image or restore the automatic album-art mosaic whenever you like.",
                "body": "Playlist owners can upload a JPEG, PNG or WebP image. Kima validates and converts it into a bounded square WebP cover, stripping image metadata and storing the result with the playlist in the database. Owners can remove the custom cover to return to the album-art mosaic. Private playlist artwork follows reader permissions; music files and original album covers are untouched.",
                "links": [
                    {
                        "label": "Open playlists",
                        "href": "/playlists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.128.studio",
                "title": "Browse every playlist you can access",
                "summary": "Server-side search, ownership filters, sorting and pagination beyond the old 50-item limit.",
                "body": "Playlist Studio searches titles across the whole readable collection, not just the first 50 playlists. Filter your own lists and public playlists from other accounts, choose newest, oldest or alphabetical ordering, and navigate pages of results. The Hidden view keeps the same controls and owners can restore hidden playlists. Searching never expands permission to other people's private playlists.",
                "links": [
                    {
                        "label": "Browse playlists",
                        "href": "/playlists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.128.dj",
                "title": "DJ Studio",
                "summary": "Prepare a local-library set using tempo, key and energy.",
                "body": "Open DJ Studio in the queue, choose a smooth, building or cooling energy profile and preview up to 60 selected tracks. Keep the first track, review approximate harmonic and tempo compatibility and explicitly start the proposed order. Current measured intro and outro profiles show actual detected beat positions and per-second RMS levels when available. Preparing a set never starts downloads or changes the queue.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.128.sound",
                "title": "Sound Lab",
                "summary": "Shape your desktop sound without changing music files.",
                "body": "Enable the experimental desktop audio chain from Queue or Settings > Playback. Adjust three EQ bands within +/-6 dB, choose Flat, Bass, Voice, Warm or Custom, use night compression and view actual output signal. Device-local profiles are saved; effects are off after a reload. Bypass retains a dry Web Audio route until reload restores the native player. Mobile and native Subsonic clients are unaffected.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.128.crossfade",
                "title": "Smart crossfades",
                "summary": "Blend music with optional measured beat-guided overlap.",
                "body": "Enable Sound Lab and choose a 2, 4, 6 or 8 second overlap. Optional beat guidance uses current measured local intro/outro timing, adjusts overlap by up to 750 ms and monitors media clocks. Missing cues, late starts and drift use the normal transition. Overlap is foreground desktop music only. No tempo change, sample-accurate beat lock, downbeat or phrase synchronization is promised. Existing tracks acquire cues during normal or requested analysis, without a forced full-library reset.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.27.0
    {
        "version": "1.27.0",
        "title": "Kima Hub 1.27.0",
        "summary": "Customize text and navigation, choose audiobook speed, safely diagnose Redis startup failures, and improve OpenSubsonic direct-play decisions.",
        "date": "2026-11-18",
        "items": [
            {
                "kind": "note",
                "key": "fork.127.appearance",
                "title": "Your own display preferences",
                "summary": "Show original capitalization and choose whether Browse appears in the sidebar.",
                "body": "Settings \u2192 Appearance now offers a per-browser text-capitalization option and a desktop Browse shortcut toggle for all signed-in users. The existing lowercase presentation remains the default. Changing these controls neither changes stored artist, album or track metadata nor disables routes, bookmarks or permissions. Preferences update immediately across tabs.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.127.audiobook",
                "title": "Audiobook playback at your pace",
                "summary": "Select 0.75x, 1x, 1.25x, 1.5x, 1.75x or 2x playback for books.",
                "body": "Listen faster or slower from an audiobook detail page, the desktop player or the mobile player options. Speed stays synchronized across the dual audio elements, chapter transitions and player rebuilds. The preference is stored per browser; music and podcasts always use 1x, and audiobook progress is recorded in original media seconds.",
                "links": [
                    {
                        "label": "Open audiobooks",
                        "href": "/audiobooks"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.127.redis",
                "title": "Safer diagnosis after a Redis startup problem",
                "summary": "Investigate possible AOF corruption without modifying user data.",
                "body": "If the all-in-one Redis service fails to become ready, startup messages now identify possible causes such as full storage, unreadable files or AOF corruption. A bounded read-only AOF verifier and recovery guide help investigate. No Redis file is automatically deleted, repaired or truncated. Stop writers, verify the physical storage and a separately restorable complete cold /data backup before attempting any operator-led recovery.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.127.subsonic",
                "title": "More accurate OpenSubsonic direct-play decisions",
                "summary": "Recognize MP3, FLAC and related file labels without needless transcode advice.",
                "body": "OpenSubsonic getTranscodeDecision now recognizes known equivalents such as mp3 and audio/mpeg or flac and audio/flac. Unknown source formats are never assumed to be MP3. This corrects advisory format reporting to compatible clients; existing media files, stream endpoints and access controls are not modified.",
                "links": [
                    {
                        "label": "Open your music",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.127.artist-bio",
                "title": "Keep existing artist biographies",
                "summary": "An unavailable metadata source no longer erases a saved artist description.",
                "body": "Artist enrichment now saves a new biography only when a usable, non-empty replacement exists. Empty Wikidata replies and temporary MusicBrainz failures leave the existing biography intact. Metadata confirmed to belong to the wrong MusicBrainz artist can still be cleared deliberately. This also protects existing libraries during upgrades without changing audio files or playlists.",
                "links": [
                    {
                        "label": "Open your artists",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.26.0
    {
        "version": "1.26.0",
        "title": "Kima Hub 1.26.0 \u2014 Kima Flow",
        "summary": "Listen with guided Flow, continuous local queues and private Music DNA feedback; explore new artists and albums on demand, and review possible duplicate recordings safely.",
        "date": "2026-11-17",
        "items": [
            {
                "kind": "note",
                "key": "fork.126.flow",
                "title": "Start listening with Kima Flow",
                "summary": "Choose a listening style, energy and discovery level without navigating the 3D map.",
                "body": "Kima Flow uses the existing Vibe analysis to prepare a playable queue from music in your own library. Choose My favorites, A bit of both or Surprise me and adjust Energy and Discovery. A preview explains why tracks fit; playback begins only when you choose Start Flow. The advanced 3D Vibe map remains available.",
                "links": [
                    {
                        "label": "Open Flow",
                        "href": "/flow"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.126.continuous",
                "title": "Keep your Flow going",
                "summary": "Continue the upcoming local queue without replacing your current song or manual edits.",
                "body": "When you explicitly start Flow, the open browser can replenish its own local-library queue as songs run low. It checks account, playback session and queue continuity; manual queue edits or changing listening mode stop automatic continuation without pausing audio. Stop automatic Flow is always available. This is not server-side background playback or an infinite external catalog.",
                "links": [
                    {
                        "label": "Open Flow",
                        "href": "/flow"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.126.dna",
                "title": "Teach Flow your taste with Music DNA",
                "summary": "Give More like this or Less like this feedback and undo it whenever you choose.",
                "body": "Your explicit per-track choices are private to your signed-in Kima account, separate from Favorites, and influence subsequent Flow suggestions. Tap a selected choice again to undo it. Preferences do not interrupt the current queue and are not sent to third-party services. Music DNA adds a database table: back up the complete /data volume before upgrading an existing installation.",
                "links": [
                    {
                        "label": "Open Flow",
                        "href": "/flow"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.126.radar",
                "title": "Discover artists beyond your library",
                "summary": "Ask Discovery Radar to find similar artists you do not have playable local music from.",
                "body": "The separate Find new artists action uses existing external matching sources, then checks the playable local library before presenting results. Suggestions link to ordinary artist pages. Opening Flow or extending a queue does not run external discovery; Radar neither changes playback nor creates a download request. Unavailable sources are disclosed rather than replaced by invented suggestions.",
                "links": [
                    {
                        "label": "Open Flow",
                        "href": "/flow"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.126.guardian",
                "title": "Review possible duplicate recordings safely",
                "summary": "Use the admin-only Library Guardian report to compare repeated MusicBrainz recordings.",
                "body": "Under Settings and Library Doctor, an administrator can explicitly inspect a limited, read-only list of available local tracks sharing a MusicBrainz recording ID. Duration and indexed acoustic signatures provide cautious evidence for manual comparison; equal fingerprints do not prove the audio files are identical. No track is moved, retagged, merged or deleted.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.126.albums",
                "title": "Preview albums for discovered artists",
                "summary": "Open a small MusicBrainz album preview inside Discovery Radar before navigating away.",
                "body": "For suggested artists with a validated MusicBrainz ID, Preview albums retrieves up to three unranked release groups on demand. Album and EP entries link to the existing album details page. The preview does not prove music is absent from disk and cannot download, request, rescan or play anything automatically.",
                "links": [
                    {
                        "label": "Open Flow",
                        "href": "/flow"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.25.0
    {
        "version": "1.25.0",
        "title": "Kima Hub 1.25.0 \u2014 Kima Connect",
        "summary": "Discover your signed-in Kima browsers, request remote playback controls, and explicitly hand off local-library music with verified acknowledgements and safe fallbacks.",
        "date": "2026-11-16",
        "items": [
            {
                "kind": "note",
                "key": "fork.125.devices",
                "title": "See your own active Kima players",
                "summary": "Find signed-in browser tabs under your account without exposing other users' devices.",
                "body": "Kima Connect adds an account-scoped player picker showing recent desktop, mobile, tablet and TV browser sessions. The server stores short-lived device presence in Redis, not private media files or credentials. Every tab is separate; this is not discovery of arbitrary speakers or OpenSubsonic apps.",
                "links": [
                    {
                        "label": "Open Kima",
                        "href": "/"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.125.handoff",
                "title": "Offer your queue to another browser",
                "summary": "A receiving browser must explicitly choose Play here before a transfer can proceed.",
                "body": "From a playing library track you can offer up to 50 track IDs, the queue position and an approximate seek point to another active browser on your account. That browser preloads available track metadata and starts the normal audio engine only after a local click. The source pauses only when the receiver reports playing and the original source track and play position still match; changes to the source session are protected. Transfers expire and do not provide simultaneous multiroom playback or a guaranteed gapless transition.",
                "links": [
                    {
                        "label": "Open player",
                        "href": "/"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.125.receipts",
                "title": "Know whether remote controls were handled",
                "summary": "Pause, Previous and Next distinguish queued, handled, ignored and unconfirmed.",
                "body": "Remote commands first enter a short-lived Redis queue. The receiving browser acknowledges when it invoked an existing player control or ignored a stale request. The sender sees a status rather than assuming a command took effect. A 'handled' status means the browser callback ran, not that audible playback or a completed track change is guaranteed.",
                "links": [
                    {
                        "label": "Open Kima",
                        "href": "/"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.125.events",
                "title": "Quicker response with live connection fallback",
                "summary": "Use existing authenticated SSE wake hints without opening more ports.",
                "body": "When the existing live event connection is available, an account-scoped signal prompts the addressed browser to check its Redis command slot immediately; otherwise the seven-second heartbeat continues. Wake hints contain only an addressed device ID, never commands, credentials, stream URLs or playlists. Delivery remains best-effort across browser backgrounding, network interruptions and multi-process servers.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.125.recovery",
                "title": "Safer handoff confirmation and retry",
                "summary": "Confirm receiver playback sooner and recover from short-lived Redis cleanup errors.",
                "body": "After verified receiver playback, the source is notified through the existing event channel and checks its playback continuity before pausing. Failed Redis transaction writes do not report a successful transfer. If pointer cleanup fails after a committed status change, the short-lived pointers expire and idempotent retries can clean them up. No music files, user accounts, media mounts or historical database records are moved or rewritten.",
                "links": []
            }
        ]
    },
    // release-candidate:1.24.1
    {
        "version": "1.24.1",
        "title": "Kima Hub 1.24.1 \u2014 Reliable Library Scans",
        "summary": "Keep importing readable music when an individual folder denies access, preserve existing library records, and remove retired Downtify scanqueue code.",
        "date": "2026-11-14",
        "items": [
            {
                "kind": "note",
                "key": "fork.1241.scan-permissions",
                "title": "Library refresh keeps going",
                "summary": "A blocked subfolder no longer stops the entire music scan.",
                "body": "The library scanner now continues through readable artist and album folders when a nested directory denies access (EACCES or EPERM). This lets new Lidarr or Soulseek music appear without waiting for unrelated legacy import-folder permissions to be fixed. A blocked music root or unexpected I/O failure still stops the scan to protect the library.",
                "links": [
                    {
                        "label": "Your music library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1241.keep-history",
                "title": "Preserve music history during partial scans",
                "summary": "Unreachable tracks are not mistaken for deleted files.",
                "body": "Tracks inside a skipped unreadable subtree keep their existing library records and missing-file status. A manually started scan finishes with a visible warning naming the inaccessible folder instead of silently reporting a clean run. Administrators can fix filesystem permissions without deleting music or losing existing history.",
                "links": [
                    {
                        "label": "Library settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1241.legacy-cleanup",
                "title": "Remove old Downtify scanqueue hooks",
                "summary": "Retired integration code no longer participates in scan job IDs.",
                "body": "The discontinued Downtify-specific scan request field and its obsolete tests are removed. Normal Lidarr, Soulseek and full-library refresh requests remain supported. Historical database migrations and music files remain untouched for safe upgrades and backups.",
                "links": [
                    {
                        "label": "Downloads",
                        "href": "/downloads"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.24.0
    {
        "version": "1.24.0",
        "title": "Kima Hub 1.24.0 \u2014 Artist Artwork & Faster Pages",
        "summary": "More reliable artist images, less duplicated work on artist pages, consistent custom album covers, and correct library/discovery navigation in the OxygenGS fork.",
        "date": "2026-11-13",
        "items": [
            {
                "kind": "note",
                "key": "fork.124.artist-photos",
                "title": "Find the right artist photo",
                "summary": "Verify Deezer artist matches and retry missing photos from Settings.",
                "body": "Deezer photo lookup now checks more than the first result and selects artwork only for verified artist-name matches. A manually started recovery retries previously cached misses. The existing local-first repair, saved image choices, and administrator-only workflow are preserved.",
                "links": [
                    {
                        "label": "Artwork settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.124.artist-performance",
                "title": "Faster artist pages with less duplicate work",
                "summary": "Reuse already loaded albums and saved artist photos instead of repeating lookups.",
                "body": "The full artist details response reuses parent album records for track and popular-track data rather than loading the same album relationship for each track. Saved artist images are reused without another database lookup, and similar artists already in the local library use their local portraits where possible. These changes reduce redundant work; exact speed gains depend on the library.",
                "links": [
                    {
                        "label": "Artist library",
                        "href": "/collection?tab=artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.124.custom-covers",
                "title": "Keep your chosen album covers",
                "summary": "Preserve custom covers on albums, popular tracks, and refreshed album cards.",
                "body": "User-selected album covers now take priority both in the first local overview and in the later enriched artist details. Popular tracks and locally played tracks retain the same cover. Album cards update when artwork arrives or changes instead of holding onto a missing or stale image.",
                "links": [
                    {
                        "label": "Album library",
                        "href": "/collection?tab=albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.124.artist-navigation",
                "title": "Correct local and discovered artist actions",
                "summary": "Identify artist origin from API results, not the characters in an artist ID.",
                "body": "An artist whose local ID contains a dash or looks like a UUID no longer gets classified as external solely because of the ID format. The app uses the verified library response or external-discovery fallback to choose the correct actions, picture and navigation behavior.",
                "links": [
                    {
                        "label": "Browse artists",
                        "href": "/collection?tab=artists"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.23.0
    {
        "version": "1.23.0",
        "title": "Kima Hub 1.23.0 \u2014 Security, Playback & Library",
        "summary": "Upstream Kima 1.12.3\u20131.12.4 security and playback improvements, carefully adapted to the independent OxygenGS fork.",
        "date": "2026-11-13",
        "items": [
            {
                "kind": "note",
                "key": "fork.123.security",
                "title": "Safer authentication and secrets",
                "summary": "Keep unreadable credentials safe and limit repeated password guessing for web and Subsonic sign-ins.",
                "body": "If a stored encrypted connection secret cannot be decrypted, Kima now preserves the original value instead of erasing it when unrelated settings are saved. Web and Subsonic sign-ins apply separate per-username failed-password limits without disabling valid app keys or sessions. Existing user accounts and saved connections remain in place.",
                "links": [
                    {
                        "label": "Review settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.123.devices",
                "title": "Approve connected devices and protect shares",
                "summary": "New device links require owner approval; shared links reveal fewer internal details.",
                "body": "A device entering the correct pairing code must still be approved by the account owner before receiving its key. Public music shares return only the fields required to display the shared content. Existing OpenSubsonic app-key authentication for compatible clients is preserved.",
                "links": [
                    {
                        "label": "Device linking",
                        "href": "/device"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.123.library",
                "title": "Safer scans and missing-file handling",
                "summary": "Scan links within the music folder, avoid dangerous linked-folder deletion, and handle missing audio gracefully.",
                "body": "Library scans follow in-root file and folder symlinks while deduplicating songs reached through multiple paths. Unlike upstream, OxygenGS deliberately refuses symlinks whose targets escape the music root, matching existing stream and deletion protections. Discover Weekly cleanup also checks linked paths before deleting through Lidarr. Missing audio returns an unavailable response rather than a generic server error.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.123.playback",
                "title": "Playback stays consistent across devices",
                "summary": "Cleared queues stay cleared, restored playback does not overwrite other devices, and audiobook resets persist.",
                "body": "A cleared queue no longer brings back the last song after reload, and queue clears synchronize across connected devices. Reloading a page does not echo stale playback state over another device's current session. Resetting audiobook progress stays reset.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.123.integrations",
                "title": "Safer music imports and library sharing",
                "summary": "Improve Soulseek, Lidarr and music-link validation, and publish the version 2 public-library feed.",
                "body": "Soulseek/slskd rejects completed files whose paths leave its downloads folder and can try another source. Lidarr webhook-secret recovery handles unreadable credentials without accepting unsigned events. Playlist imports validate supported music-site URLs and reject the outdated Bandcamp importer. The optional public-library feed uses version 2 and includes daily play counts subject to sharing settings. Settings Studio 2.0, English/Dutch UI, OxygenGS branding, Lidarr/Soulseek integration and modern OpenSubsonic client support remain available.",
                "links": [
                    {
                        "label": "Music imports",
                        "href": "/import/playlist"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.22.0
    {
        "version": "1.22.0",
        "title": "Kima Hub 1.22.0 \u2014 Settings Studio",
        "summary": "A redesigned Settings Studio with grouped navigation, a calmer visual hierarchy, and responsive forms that retain unfinished changes.",
        "date": "2026-11-12",
        "items": [
            {
                "kind": "note",
                "key": "fork.122.overview",
                "title": "Settings Studio overview",
                "summary": "Explore personal, appearance, connections, library and administration settings from a clear overview.",
                "body": "The previous long settings page is replaced with a category dashboard. Choose an area and work in one focused panel instead of scanning an endless list. The dark cards, restrained amber accents and typography follow the fork's visual design. Existing music, download workflows and account configuration are unchanged.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.122.navigation",
                "title": "Find settings quickly on any screen",
                "summary": "Searchable desktop navigation, mobile category chips and grouped section selection.",
                "body": "Desktop adds a persistent grouped sidebar with search and an active-section indicator. Mobile devices use scrollable category shortcuts and a grouped selection list. Old links to valid settings continue to open the relevant panel; obsolete or administrator-only targets fall back safely. English and Dutch navigation labels are included.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.122.controls",
                "title": "Accessible, consistent controls",
                "summary": "Polished section cards, larger touch targets, visible focus states and full-width mobile connection fields.",
                "body": "Forms use consistent spacing, borders, and brand-aware input focus styling. Password visibility buttons have accessible labels, and service URL, API key and storage path controls can use the available width on phones. The original service tests, toggles, save handlers and account security controls retain their behavior.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.122.data",
                "title": "Preserved settings and music data",
                "summary": "Switch panels without discarding unsaved edits; existing APIs and database history are preserved.",
                "body": "The Settings Studio keeps underlying form components mounted while switching visible panels, so staged edits and locally held form state remain intact. The Save changes action remains available. Administrator-only controls stay hidden from regular members. No backend routes, Prisma migrations, Docker storage mounts, or existing music files are changed by this UI upgrade. Back up and independently verify the persistent /data volume before any live container upgrade.",
                "links": []
            }
        ]
    },
    // release-candidate:1.21.0
    {
        "version": "1.21.0",
        "title": "Kima Hub 1.21.0 \u2014 Streamlined Music Integrations",
        "summary": "Retires the experimental Downtify connector while preserving Lidarr, Soulseek, existing music and upgrade history.",
        "date": "2026-11-12",
        "items": [
            {
                "kind": "note",
                "key": "fork.121.retired-connector",
                "title": "Experimental Downtify connector retired",
                "summary": "Remove the unstable connection, settings, background importer and manual Spotify-to-Downtify submission flow.",
                "body": "The previous optional Downtify integration is no longer part of Kima. Its pairing interface, status controls, automatic import scheduler, remote API routes, source verification code and optional shared staging override have been removed. No new jobs are submitted to Downtify by this version. A separately deployed Downtify service is not stopped or uninstalled automatically; its operator can retire it independently.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.121.downloads",
                "title": "Keep standard Lidarr and Soulseek downloads",
                "summary": "The Downloads screen continues to display the signed-in user's Kima download history.",
                "body": "Kima's existing Lidarr album requests, Soulseek downloads and music-library scanner remain available. The Downloads page is simplified to the authenticated user's Kima download jobs without a separate remote-provider queue or prepared Spotify submission controls. No live music path or download-client credentials are rewritten by this source change.",
                "links": [
                    {
                        "label": "Open Downloads",
                        "href": "/downloads"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.121.preserve-media",
                "title": "Preserve previously imported music and database history",
                "summary": "Upgrading will not delete, move or re-tag old songs or erase retained import records.",
                "body": "Existing music in /music, user data in /data, historic PostgreSQL migrations and retired import receipts are deliberately preserved. Historical schema remains so upgrades from older versions are not destructive. This is a code removal, not a storage-cleanup command. Previously imported files remain eligible for normal library scans and playback; do not delete an old music folder merely because it originated with a retired importer.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.121.upgrade",
                "title": "Validated build and controlled production upgrade",
                "summary": "Keep the existing image pinned until a reviewed new release passes the full stable publishing gates.",
                "body": "The removal has passed frontend/backend tests, the database upgrade and restore rehearsal, non-root runtime checks and AMD64/ARM64 AIO image builds in the source PR. A final stable image still requires the exact-main native release preflight and security review. Back up and verify an independent restore of the persistent /data volume and preserve the existing /music mount before changing a running deployment. A separate Downtify container, if installed, remains independently managed.",
                "links": []
            }
        ]
    },
    // release-candidate:1.20.0
    {
        "version": "1.20.0",
        "title": "Kima Hub 1.20.0 \u2014 Native Downtify Imports",
        "summary": "Import new verified Downtify tracks into Kima or optionally let Lidarr manage the final file, with independent receipts in both libraries.",
        "date": "2026-11-11",
        "items": [
            {
                "kind": "note",
                "key": "fork.120.native-import",
                "title": "Automatic native Downtify single-track imports",
                "summary": "New completed Spotify tracks can be validated and indexed without a host-side importer script.",
                "body": "Administrators pair a verified Downtify device in Settings, establish a post-activation library baseline and explicitly enable native automatic importing. Only newly observed, owner-bound, completed single tracks are eligible. Before publication Kima checks the original file's identity, metadata, complete audio decode, byte count and SHA-256. Historic downloads and uncertain claims are not silently reprocessed.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.120.lidarr-handoff",
                "title": "Optional Lidarr-managed library ownership",
                "summary": "Use Lidarr's own manual-import pipeline for verified singles; Kima never chooses its final music path.",
                "body": "Choose Kima-only or Lidarr-managed importing; the default remains Kima-only and Lidarr is not required to install Kima. In Lidarr mode Kima stages the verified original in a separate shared downloads folder. Only a unique artist, album, edition and track match can be sent to Lidarr's ManualImport in copy mode without replacing files. Lidarr decides the managed path, whether Artist/Track or Artist/Album/Track. New artist creation is OFF unless explicitly approved.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.120.dual-receipts",
                "title": "Independent Lidarr and Kima import receipts",
                "summary": "A completed download or Lidarr command never counts as imported until real files and library records agree.",
                "body": "Kima verifies the exact Lidarr TrackFile against pinned artist, album and track IDs, expected duration and size, and a full read-only SHA-256 check of the final file. This also supports completed commands whose Lidarr result has become unknown, but never trusts that result without the complete physical receipt. Only then does Kima request and confirm its own library scan; Settings shows distinct waiting and completed states.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.120.file-safety",
                "title": "Safer staging permissions and non-replaying recovery",
                "summary": "Verified shared staging audio stays readable after Lidarr copies it, without weakening private temporary validation.",
                "body": "Audio remains private until validation succeeds. Lidarr staging files become readable to Kima even when the two services use different operating-system users; the Kima-only file publisher preserves its original mode. Safe path and storage-mount checks, no-overwrite publishing, single-use command intent and durable database receipts prevent accidental duplicates after crashes or uncertain network results. Existing media is never bulk moved or deleted.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.120.portable-setup",
                "title": "Portable setup and bilingual import status",
                "summary": "Configure supported Docker installations through Kima Settings with explicit mounts and clear EN/NL statuses.",
                "body": "The optional Compose override mounts only an existing, independently selected shared staging folder; the normal Kima-only installation does not need it. Kima verifies the mounted music volume, distinct downloads folder and Lidarr-side staging visibility before enabling the handoff. English and Dutch screens distinguish waiting for Lidarr, waiting for a Kima scan, confirmed Lidarr receipts and imported Kima tracks.",
                "links": [
                    {
                        "label": "Import status",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.120.safe-upgrade",
                "title": "Additive migrations and explicit release safeguards",
                "summary": "Prior RC6 imports and existing Docker mounts remain unchanged; backup and verified restore are required for safe upgrades.",
                "body": "The new database fields and import ledger are additive and disabled by default. The application does not change existing music mounts, external import scripts, old imported files or user sessions when upgrading. Before any production upgrade, independently back up and test restoration of the complete persistent /data volume and existing deployment configuration. Downgrading the container alone does not roll back PostgreSQL migrations. Exact-source multiarch preflight and native image security review remain required for stable publication.",
                "links": []
            }
        ]
    },
    // release-candidate:1.19.0
    {
        "version": "1.19.0",
        "title": "Kima Hub 1.19.0 \u2014 Downtify Settings",
        "summary": "Pair a Downtify device in Settings and manage safe, individually enabled Spotify request and manual download controls.",
        "date": "2026-11-06",
        "items": [
            {
                "kind": "note",
                "key": "fork.119.downtify-settings",
                "title": "Downtify setup inside Settings",
                "summary": "Administrators can test and pair a Downtify device without editing Docker secrets.",
                "body": "Open Settings > Integrations > Downtify to enter a trusted server URL and a paired-device token. Test server and account identity before pairing. The published v1.18.0 image does not include this feature; it becomes available only when this release is separately approved, published and installed.",
                "links": [
                    {
                        "label": "Open Settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.119.device-security",
                "title": "Encrypted, account-bound pairing",
                "summary": "Keep device secrets encrypted and bind requests to a verified server and user.",
                "body": "Downtify pairing uses the existing settings encryption key and pins the exact remote server, numeric user, username and Kima administrator. The API never returns the device token, and each re-pair resets all feature switches to OFF. No arbitrary download URL or remote account can be supplied from a user request.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.119.manual-controls",
                "title": "Separate switches for manual requests",
                "summary": "Enable queue viewing, saved Spotify tracks and deliberate single-track submission separately.",
                "body": "All switches default to OFF. An administrator may enable an owner-scoped remote queue, saving of Spotify track requests, explicit manual single-track dispatch with an acknowledgement, and owner-only manual remote job checks. Dispatch has no automatic retry. A completed remote job is not proof of library import or recording authenticity.",
                "links": [
                    {
                        "label": "Review Downloads",
                        "href": "/downloads"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.119.docker-compatibility",
                "title": "Preserve existing Docker configuration",
                "summary": "Avoid silently replacing legacy tokens or changing music storage and imports.",
                "body": "An existing Docker-managed Downtify connection or device token blocks browser pairing until the operator deliberately migrates. Database-owned switches apply per request without mutating process.env. Advanced source and audio verification flags remain disabled in database mode pending a separate read-only staging mount review. Existing Importer v5 and DAS storage are untouched.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.119.backup",
                "title": "Verify a full backup before upgrading",
                "summary": "One additive PostgreSQL migration requires a restorable /data backup.",
                "body": "This release adds the DowntifyIntegration database table. Before any production update, back up the entire persistent /data volume, verify an independent restore, preserve the original Compose/Dockge configuration and storage mounts, and review native AMD64/ARM64 image security evidence. Downgrading an image alone does not undo the migration. Source merge and candidate CI do not authorize publication or deployment.",
                "links": []
            }
        ]
    },
    // release-candidate:1.18.0
    {
        version: "1.18.0",
        title: "Kima Hub 1.18.0 — Unified Download Manager (first stage)",
        summary: "Review saved Spotify requests and downloads with guarded Downtify checks while keeping the existing importer.",
        date: "2026-11-05",
        items: [
            {
                kind: "note",
                key: "fork.118.downloads",
                title: "One place to review downloads",
                summary: "See your download overview and saved Spotify track requests.",
                body: "The new Downloads page combines a read-only download overview with Spotify link validation and requests saved separately for each account. Existing Soulseek and Lidarr workflows remain available. New Downtify integrations stay disabled until an administrator configures them.",
                links: [{ label: "Open Downloads", href: "/downloads" }],
            },
            {
                kind: "note",
                key: "fork.118.spotify",
                title: "Optional single-track Downtify submission",
                summary: "Send one Spotify track manually with exact account and duplicate safeguards.",
                body: "An administrator can separately enable tightly controlled Downtify track submission after matching Kima and Downtify user identities and server settings. Album and playlist submissions are not enabled. Uncertain results are not automatically retried, and existing library recordings take priority.",
                links: [{ label: "Review Downloads", href: "/downloads" }],
            },
            {
                kind: "note",
                key: "fork.118.verify",
                title: "Inspect completed downloads without modifying music",
                summary: "Check a task, source file, audio stream and tags in one manual sequence.",
                body: "With additional disabled-by-default safeguards enabled, the Downloads page can walk through remote job ownership, staging file presence, audio type, full decode plus SHA-256 and a comparison of ISRC and duration. These are checks, not verified recording identity or proof of import into your library. The staging folder must be separately mounted read-only.",
                links: [{ label: "Open Downloads", href: "/downloads" }],
            },
            {
                kind: "note",
                key: "fork.118.upgrade",
                title: "Back up data before upgrading",
                summary: "Two additive database migrations need a verified /data backup and restore.",
                body: "This release adds a table for saved Spotify requests and separate dispatch metadata. Back up the complete persistent /data volume and verify an independent restore before updating. A container downgrade does not undo the database changes. Keep the same Docker project, /music mount, existing library permissions and Importer v5 service.",
                links: [],
            },
            {
                kind: "note",
                key: "fork.118.importer",
                title: "Existing Importer v5 remains in control",
                summary: "No automatic Spotify-to-DAS import or source file deletion is introduced.",
                body: "The new tools do not replace the existing external Downtify Importer v5 or stop its service/timer. Automatic transfer to your storage server, catalog indexing and rollback require a separately validated integration. No existing music files are moved, modified or deleted by this release.",
                links: [],
            },
        ],
    },
    // release-candidate:1.17.1
    {
        "version": "1.17.1",
        "title": "Kima Hub 1.17.1 \u2014 Upstream Polish",
        "summary": "Faster home loading, sharper protected covers, Release Radar navigation, better Docker health and more polished controls.",
        "date": "2026-11-04",
        "items": [
            {
                "kind": "note",
                "key": "fork.1171.health",
                "title": "Real full-stack Docker health checks",
                "summary": "Report healthy only when the web, API, database, Redis and required analyzers are ready.",
                "body": "The all-in-one container now checks the frontend, the backend health endpoint, PostgreSQL and Redis, plus MusiCNN and CLAP unless CLAP is disabled. A five-minute startup grace covers first boot. Failures provide a reason in the container health log instead of a misleading healthy web-only result.",
                "links": []
            },
            {
                "kind": "note",
                "key": "fork.1171.home",
                "title": "Home shelves appear as soon as they load",
                "summary": "Browse ready recommendations and collections without waiting for the slowest request.",
                "body": "Recently played music, recent additions, recommendations, mixes, popular artists, podcasts and audiobooks load independently. The app keeps placeholders only for pending rows and preserves the cross-account authentication boundary. Stats cards also resize to the actual space left when side panels are open.",
                "links": [
                    {
                        "href": "/",
                        "label": "Open Home"
                    },
                    {
                        "href": "/stats",
                        "label": "View stats"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1171.artwork",
                "title": "Sharper private album artwork and fewer blank covers",
                "summary": "Pick sharper cover variants on high-density displays and allow cover-heavy navigation.",
                "body": "Library cover art now offers responsive image widths chosen by the browser, capped at the existing 2048-pixel backend limit. Existing authenticated image URLs, private revalidation and non-library image behavior remain unchanged. The per-IP cover-art request budget is raised from 500 to 3000 per minute; all other API, login and webhook limits stay in place.",
                "links": [
                    {
                        "href": "/collection?tab=albums",
                        "label": "Browse albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1171.radar",
                "title": "Release Radar in desktop and mobile navigation",
                "summary": "Open upcoming and recently released albums directly from the menus.",
                "body": "The existing Release Radar page is now linked from the desktop Explore navigation and mobile quick links. Its monitored-artist data and permission-aware album requests are unchanged. English and Dutch labels follow the selected interface language.",
                "links": [
                    {
                        "href": "/releases",
                        "label": "Open Release Radar"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1171.mosaics",
                "title": "Cleaner mix and playlist cover mosaics",
                "summary": "Use every available cover without duplicate tiles or empty cells.",
                "body": "Two covers share a row, three show one tall cover beside two smaller images, and four fill a two-by-two grid. Duplicate images are removed and a failed cover no longer leaves an empty tile. Existing localized actions, playlist handling, card focus, progress and permissions remain intact.",
                "links": [
                    {
                        "href": "/browse/playlists",
                        "label": "Browse playlists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1171.polish",
                "title": "Dark browser controls and accessible Now Playing",
                "summary": "Improve native form controls, text selection and player landmarks without changing playback.",
                "body": "The browser's own input controls, date pickers, selection highlight, caret and Firefox scrollbars now follow Kima's dark design. Screen readers can find the desktop and mobile Now Playing region by name; the inner playback controls keep their separate label. No audio engine, queue, OpenSubsonic authentication or database schema is changed.",
                "links": []
            }
        ]
    },
    // release-candidate:1.17.0
    {
        "version": "1.17.0",
        "title": "Kima Hub 1.17.0 \u2014 Library Intelligence",
        "summary": "Check library health and Soulseek imports, preview possible matches, and confirm reversible album corrections.",
        "date": "2026-11-03",
        "items": [
            {
                "kind": "note",
                "key": "fork.117.doctor",
                "title": "Library Doctor: safe health report",
                "summary": "Inspect missing tracks, damaged files, absent artwork and possible import problems.",
                "body": "Administrators can run an on-demand, read-only report from Settings. It summarizes indexed missing or corrupt tracks, missing album covers and artist images, and possible Soulseek import problems. No full rescan, file move or metadata change is started.",
                "links": [
                    {
                        "href": "/settings",
                        "label": "Open settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.117.inbox",
                "title": "Smart Download Inbox",
                "summary": "Distinguish completed Soulseek transfers from successfully indexed library files.",
                "body": "The administrator-only inbox inspects up to 25 of the signed-in administrator's own recent Soulseek jobs. A sanitized music-root-relative path allows new imports to be matched to an exact indexed track. Older downloads without trustworthy path evidence remain unverified. Failed, unindexed, unavailable and suspect imports stay distinct.",
                "links": [
                    {
                        "href": "/settings",
                        "label": "Check Soulseek imports"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.117.suggestions",
                "title": "Conservative artist and album suggestions",
                "summary": "Compare evidence before linking a downloaded track to an existing artist or album.",
                "body": "For eligible imports, the app proposes existing library artists and, only when unambiguous, existing albums from folder identity or an exact title with compatible duration. A conflicting artist, duplicate release or missing file never produces an actionable album correction. A preview cannot modify your library.",
                "links": [
                    {
                        "href": "/collection?tab=artists",
                        "label": "Browse artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.117.repair",
                "title": "Reversible album links with explicit confirmation",
                "summary": "Correct a reviewed database album assignment, keep an audit trail, and undo safely.",
                "body": "A two-step confirmation checks the job owner, indexed track, source and target album, file size and modification timestamp again inside a serializable database transaction. Only the track's database album link changes; both artists' counts update and a scanner guard preserves the decision. Undo restores the original link when safe. No audio files are moved, retagged or deleted. This release adds a PostgreSQL migration: take a restorable /data backup before updating.",
                "links": [
                    {
                        "href": "/settings",
                        "label": "Open Smart Inbox"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.117.hardening",
                "title": "Privacy and Soulseek catalog corrections",
                "summary": "Improve account isolation, private images, live reconnects and playable single recognition.",
                "body": "Privacy hardening from PR #175 protects account and private-artwork access, improves SSE reconnection and prevents duplicate Soulseek actions. The catalog fix from PR #176 correctly recognizes playable locally indexed Soulseek singles without marking an entire release owned, preserving real local track IDs. Modern Symfonium and Feishin authentication remains intact. The upstream Kima v1.12 audio model and automatic re-enrichment are not included.",
                "links": [
                    {
                        "href": "/collection?tab=albums",
                        "label": "Browse albums"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.16.2
    {
        "version": "1.16.2",
        "title": "Kima Hub 1.16.2 \u2014 Soulseek Singles in Artist Albums",
        "summary": "Show verified locally downloaded Soulseek singles as playable tracks on their artist and MusicBrainz album pages.",
        "date": "2026-10-31",
        "items": [
            {
                "kind": "note",
                "key": "fork.1162.catalog",
                "title": "Downloaded singles now appear on the correct artist release",
                "summary": "Recognize locally indexed singles in MusicBrainz album tracklists without moving music files.",
                "body": "After a Soulseek single is downloaded and indexed, its local file can appear as available in the corresponding artist and MusicBrainz release tracklist even when its file tags refer to a different album or Unknown Album. Kima reconciles catalog tracks with playable local files for the same verified artist. It prefers matching MusicBrainz recording IDs and otherwise requires conservative title, version, artist and duration agreement. It also recognizes unambiguous numbered filename prefixes inside the dedicated Singles/Kima Downloads import folder. A different performer, remix, live take or unrelated recording will not be silently treated as the same track. Cached MusicBrainz release information is combined with current local availability on every request; the underlying files and original album identities remain unchanged.",
                "links": [
                    {
                        "label": "Browse artists",
                        "href": "/collection?tab=artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1162.playback",
                "title": "Play available songs without claiming the entire album",
                "summary": "Use the real local track ID for playback, queues and playlists while other songs remain previews.",
                "body": "A release can contain both available local songs and catalog-only previews. Individually verified songs now have playable controls on the artist album page and use their actual indexed track ID and local album information for playback and queue actions. Playing or shuffling a partially available release includes only its verified local songs; adding tracks to the queue or playlist never includes an unavailable preview. The full release is not marked as owned simply because one song exists, so requesting the complete album remains possible when allowed. Missing or corrupt files are never presented as playable.",
                "links": [
                    {
                        "label": "Browse albums",
                        "href": "/collection?tab=albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1162.indexing",
                "title": "Refresh availability after scanning new singles",
                "summary": "Keep manual Soulseek imports in the local library and refresh artist and album views after a successful scan.",
                "body": "New manual Soulseek imports are classified as locally owned library files, even when the artist was previously known only from discovery. Existing imports in the dedicated download folder are also considered when matching local songs. A completed successful library scan refreshes relevant album, artist and library queries so newly indexed tracks can appear without waiting for stale catalog data to expire. This patch makes no database schema changes, does not move or retag audio, and does not change Soulseek transport, the download folder permissions, OpenSubsonic client authentication or Artwork Recovery. A complete backup and verified restore of persistent /data remain essential before updating. Native AMD64/ARM64 build, vulnerability and secret checks, explicit security review and protected publication remain required.",
                "links": [
                    {
                        "label": "Open music library",
                        "href": "/collection?tab=tracks"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.16.1
    {
        "version": "1.16.1",
        "title": "Kima Hub 1.16.1 \u2014 Soulseek Download Fix",
        "summary": "Fix Soulseek permission-denied downloads in the all-in-one Docker installation while preserving music-library permissions.",
        "date": "2026-10-30",
        "items": [
            {
                "kind": "note",
                "key": "fork.1161.soulseek",
                "title": "Soulseek downloads work with the non-root backend",
                "summary": "Send P2P downloads to a dedicated, narrowly writable import folder.",
                "body": "The all-in-one backend runs as an unprivileged user. In earlier builds, a Soulseek download tried to create artist and album directories directly under the music mount, which could fail with EACCES: permission denied. Both manual P2P downloads and automatic Soulseek acquisition now write under Singles/Kima Downloads inside the configured music library. During startup the container prepares only that dedicated directory for the backend user, without changing other music files or directory permissions. Downloaded tracks are then eligible for the existing library scan.",
                "links": [
                    {
                        "label": "Open music library",
                        "href": "/collection?tab=tracks"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1161.permissions",
                "title": "Keep the rest of the music library protected",
                "summary": "No broad write permissions, new root-running backend, or automatic changes to existing music folders.",
                "body": "An existing Soulseek import directory is never forcibly re-owned and no recursive chmod or chown is performed on the music collection. If the /music mount is read-only, root-squashed, or denies creation of the new import folder, downloads will still require limited host-side access to /music/Singles/Kima Downloads; the app continues to start and reports an actionable permission error. Input filenames and directory components are normalized to prevent path traversal. Existing audio files and previous downloads are not moved. Playback, modern Symfonium and Feishin authentication and the Artwork Recovery controls are unchanged. No database schema migration is added by this hotfix. Back up the full persistent /data volume before updating. Native image vulnerabilities still require explicit security review before publication.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.16.0
    {
        "version": "1.16.0",
        "title": "Kima Hub 1.16.0 \u2014 Artwork Recovery",
        "summary": "Find more local covers and repair missing album and artist artwork from Settings without rescanning your music library.",
        "date": "2026-10-30",
        "items": [
            {
                "kind": "note",
                "key": "fork.1160.folder",
                "title": "More album artwork from your music folders",
                "summary": "Recognize embedded and nearby cover, folder, front and album pictures when scanning tracks.",
                "body": "When album artwork is missing from an audio file, Kima now checks nearby image files named cover, folder, front or album (JPG, JPEG, PNG or WebP) before using external artwork providers. Embedded pictures remain preferred; recovered folder pictures are decoded and stored as real JPEG files in the artwork cache.\n\nThis is a safe fallback when a track is processed. Previously indexed unchanged tracks are still skipped by the normal scanner; use the separate repair control for existing missing images.",
                "links": [
                    {
                        "label": "Browse albums",
                        "href": "/collection?tab=albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1160.album",
                "title": "Repair covers on already-indexed albums",
                "summary": "Use Settings to repair missing covers in bounded rounds without a full music scan.",
                "body": "Admins can open Settings > Artwork and start an album-cover repair. The operation checks at most 200 albums per round and can continue with another round when more remain. It checks missing or empty covers and existing native cover references whose cached files may be missing, then tries embedded images and local album artwork before asking the existing external providers (Deezer, Cover Art Archive and Fanart.tv).\n\nValid cached images, existing external cover URLs and user-selected artwork are preserved. The music files, track metadata and playlists are not rewritten. Progress reports recovered local and online covers, skipped albums and failures. Not every album is guaranteed a cover; sources may have none.",
                "links": [
                    {
                        "label": "Open artwork settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1160.artist",
                "title": "Recover missing artist portraits",
                "summary": "Restore local artist photos or ask trusted artwork providers, while preserving manual choices.",
                "body": "A separate admin control in Settings > Artwork repairs up to 100 existing artists per round. Kima looks for artist.jpg, artist.jpeg, artist.png and artist.webp near their music, or a folder picture only in a directory matching the artist's name. This prevents an album's folder.jpg from being mistaken for an artist portrait.\n\nIf no local portrait is found, Kima uses its existing Fanart.tv and Deezer lookup. Good current images, manually selected artist photos and existing external URLs are not replaced. Results and progress are shown in Settings; additional batches are available when more artists remain.",
                "links": [
                    {
                        "label": "Browse artists",
                        "href": "/collection?tab=artists"
                    },
                    {
                        "label": "Open artwork settings",
                        "href": "/settings"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1160.safety",
                "title": "Artwork recovery without a database migration",
                "summary": "Keep playback and connected clients unchanged; review backups and native-image security findings.",
                "body": "The artwork recovery paths verify music-root containment and reject unsafe local image candidates; nearby pictures have size limits and are normalized before being placed in local caches. Both repair controls are admin-only, bounded and use conditional database writes so an image chosen during a repair is not overwritten. Progress and batch position are held in the API process and reset when it restarts; it is safe to start a new manual pass.\n\nThere is no new database schema migration, audio-engine change, authentication change or change to modern Symfonium and Feishin connections. Back up the complete persistent data volume before upgrading and verify restore separately. If upgrading from a version before v1.14.0, consult the earlier database migration notes. Existing native-image security advisories require review; passing tests does not mean that images have zero vulnerabilities.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.15.0
    {
        "version": "1.15.0",
        "title": "Kima Hub 1.15.0 \u2014 Faster Artist Navigation & Clearer Browsing",
        "summary": "Local-first artist navigation, more consistent search tabs and clearer music browsing without changing playback or native clients.",
        "date": "2026-10-29",
        "items": [
            {
                "kind": "note",
                "key": "fork.1150.loading",
                "title": "Smoother page transitions",
                "summary": "Album, collection and search routes keep their layout while content loads.",
                "body": "New page-shaped placeholders retain the album hero and track rows, collection masthead and music grid, and search box and results layout during navigation. Instead of replacing the entire view with one generic loader, Kima shows the structure of the destination while data arrives.\n\nThese changes target perceived responsiveness and layout stability; no specific speed improvement is claimed.",
                "links": [
                    {
                        "label": "Browse your collection",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1150.search",
                "title": "Search tabs that respect their source",
                "summary": "Library, Discover and P2P views no longer mix unrelated results or loading states.",
                "body": "The Library filter shows local music, while Discover shows its own artist results. Empty track headings and irrelevant top matches are hidden, and a background P2P lookup no longer forces a completed Library or Discover view to keep showing a spinner. Accessible selected-filter states and the Dutch artist label are included.\n\nThe existing search services and permissions remain in place; this update corrects frontend presentation, not search storage or authentication.",
                "links": [
                    {
                        "label": "Open search",
                        "href": "/search"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1150.artist",
                "title": "Artist pages show local details first",
                "summary": "Artist-card intent preloads the database overview, with clear progress for optional enrichment.",
                "body": "Moving the pointer onto or focusing a local artist card now warms the smaller database-only artist overview, instead of starting full external metadata enrichment before the page is opened. The overview and complete result have separate cache keys, so already saved albums can appear while additional artist details are requested.\n\nA visible status explains that extra information is loading. If optional enrichment fails, a retry control is available without hiding the existing local information. Exact loading-time gains depend on cache, network and provider availability and have not been measured.",
                "links": [
                    {
                        "label": "Browse artists",
                        "href": "/collection?tab=artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1150.sections",
                "title": "Jump straight to artist sections",
                "summary": "Profiles offer direct links to the populated biography, popular tracks and album sections.",
                "body": "A compact, horizontally scrollable navigation beneath the artist header links only to sections that exist on that profile: About, Popular, Discography, Available Albums and Fans Also Like. Links work with keyboard and TV focus and point to the correct section even when an artist only has singles or EPs.\n\nThe navigation is omitted when there is fewer than two populated sections, avoiding empty or misleading destinations.",
                "links": [
                    {
                        "label": "View artist collection",
                        "href": "/collection?tab=artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1150.upgrade",
                "title": "Compatibility and safe updates",
                "summary": "Playback and client authentication stay unchanged; back up the persistent data volume before any upgrade.",
                "body": "This release's changes are frontend-only: no new database migration, playback engine replacement, permission model change or new native-client authentication requirement is introduced by the v1.15 update. Existing modern Symfonium and Feishin connections remain supported.\n\nBefore changing a running installation, back up the complete persistent /data volume and verify an independent restore. If updating from a release older than v1.14.0, earlier database migrations may still apply. A rollback must restore the pre-upgrade data backup; reverting only the container image is not a safe database rollback. Security advisories still require review before the stable image is approved.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.14.0
    {
        "version": "1.14.0",
        "title": "Kima Hub 1.14.0 \u2014 Smoother Artwork & Smarter Search",
        "summary": "Less blocking image work and more forgiving local music search, with familiar playback and clients.",
        "date": "2026-10-29",
        "items": [
            {
                "kind": "note",
                "key": "fork.1140.artwork",
                "title": "Artwork without blocking browsing",
                "summary": "Local artwork requests share work and no longer perform synchronous file reads and writes.",
                "body": "Cached local cover images are checked using asynchronous file operations. When several screens request the same cold image size, Kima shares one resize instead of duplicating the work; different cold resizes have a small concurrency limit to reduce contention with interactive requests. Resized images are written atomically so incomplete cache files are not served.\n\nExisting path containment protections are maintained, and Kima falls back to the original image if a resize fails. This improves the code's ability to stay responsive under load; exact speed gains depend on storage and library size and have not been measured on your installation.",
                "links": [
                    {
                        "label": "Browse albums",
                        "href": "/collection?tab=albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1140.search",
                "title": "More forgiving music search",
                "summary": "Accented names, exact matches and small typos receive more reliable local search results.",
                "body": "Local searches now preserve Unicode letters and combining marks instead of stripping them out of PostgreSQL search terms. Exact artist, album and song names rank ahead of broader full-text matches. If full-text and ordinary substring search return nothing, PostgreSQL trigram similarity can suggest likely matches for mistyped names.\n\nThe typo fallback is deliberately limited to queries of at least three characters and applies only to existing local library entities; it does not replace external discovery or return tracks marked as missing. Search history and existing caches remain in place.",
                "links": [
                    {
                        "label": "Open music library",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1140.upgrade",
                "title": "Safe, additive database upgrade",
                "summary": "Three searchable text indexes are added; audio playback and client authentication stay unchanged.",
                "body": "The upgrade enables the built-in PostgreSQL pg_trgm extension and creates additional GIN indexes on artist names, album titles and track titles. No music rows or existing search-vector triggers are rewritten. Building indexes can temporarily require extra disk space, CPU and database I/O, particularly with a large library.\n\nBack up the complete persistent /data volume before updating. Returning to a previous version requires restoring an independent backup made before this database migration. The audio engine, existing music analysis, permissions, and modern Symfonium/Feishin authentication are unchanged. Existing image security advisories still require review.",
                "links": [
                    {
                        "label": "Open settings",
                        "href": "/settings"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.13.1
    {
        "version": "1.13.1",
        "title": "Kima Hub 1.13.1 \u2014 Faster Artist Pages",
        "summary": "Open saved artist information and local albums without waiting for external metadata providers.",
        "date": "2026-10-29",
        "items": [
            {
                "kind": "note",
                "key": "fork.1131.local-first",
                "title": "Your local albums first",
                "summary": "First-time artist visits no longer need to wait for external enrichment before showing local music.",
                "body": "Artist pages now request a database-only overview separately from the complete enriched details. Saved artist information, artwork and playable local albums can appear as soon as that local response arrives. External discography, popular tracks and recommendations fill in when their own request finishes.\n\nThis removes external-provider waiting from the initial local-library view. It does not make remote services faster or promise a fixed loading time. Artists found only through discovery still require external information.",
                "links": [
                    {
                        "label": "Browse artists",
                        "href": "/collection?tab=artists"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1131.continuity",
                "title": "Keep browsing when providers are slow",
                "summary": "Local artist data remains available when the optional full-detail request fails.",
                "body": "The local overview has its own cache entry and cannot replace the complete artist cache. Already cached full details retain the existing fast path, and completed downloads refresh the artist data. Play All, Shuffle, album navigation and existing user permissions remain in place.\n\nThis maintenance update adds no database migration, changes no audio engine or native-client authentication, and does not reset music analysis.",
                "links": [
                    {
                        "label": "Open collection",
                        "href": "/collection"
                    }
                ]
            }
        ]
    },
    // release-candidate:1.13.0
    {
        "version": "1.13.0",
        "title": "Kima Hub 1.13.0 \u2014 A New Look for Your Music",
        "summary": "A redesigned home, music pages, players and queue, with the same music library and familiar controls.",
        "date": "2026-10-28",
        "items": [
            {
                "kind": "note",
                "key": "fork.1130.home",
                "title": "A new home for your collection",
                "summary": "A new welcome panel, grouped navigation and refreshed music cards.",
                "body": "The home screen puts artwork from your own collection up front and offers direct routes to albums, tracks, discovery and radio. Desktop navigation is grouped with icons and clear active-page markers. Music cards use a consistent rounded surface and your selected accent color. Empty libraries show an honest empty state, not invented listening statistics.",
                "links": [
                    {
                        "label": "Open Home",
                        "href": "/"
                    },
                    {
                        "label": "Open collection",
                        "href": "/collection"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1130.details",
                "title": "Music detail pages, redesigned",
                "summary": "Larger artwork, complete titles and clearly labelled actions on artist and album pages.",
                "body": "Artist and album headers now give artwork and metadata more space, with contained backgrounds and a direct route back to the collection. Long titles wrap instead of disappearing after a few lines. Play, Shuffle, radio and playlist actions have visible labels. Layouts and loading placeholders adapt to the space available, including an open side panel.",
                "links": [
                    {
                        "label": "Browse albums",
                        "href": "/collection?tab=albums"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1130.players",
                "title": "A consistent player on every screen",
                "summary": "A redesigned desktop dock, mobile mini player and full-screen listening view.",
                "body": "The desktop dock separates music information, playback and extra controls. The mobile player keeps minimize and dismiss gestures and adds explicit options. The full-screen player supports larger artwork, wrapping titles, inline lyrics and small landscape screens. Seek, volume, sleep timer, shuffle, repeat and Vibe continue to use the existing playback system. Clear horizontal gestures are required; vertical scrolling does not skip music."
            },
            {
                "kind": "note",
                "key": "fork.1130.queue",
                "title": "See what comes next",
                "summary": "A selected-track panel, clearer queue sections and visible editing controls.",
                "body": "The queue separates the selected track, upcoming music and listening history. Move, play and remove controls remain visible and stack below metadata on narrow screens. Reordering stays within upcoming positions, including repeated copies of the same track. Clearing the queue still requires confirmation.",
                "links": [
                    {
                        "label": "Open queue",
                        "href": "/queue"
                    }
                ]
            },
            {
                "kind": "note",
                "key": "fork.1130.continuity",
                "title": "Your library and settings stay yours",
                "summary": "English and Dutch copy, keyboard access and existing music-client support are preserved.",
                "body": "This is a presentation update, not a new audio engine or a new integration. Existing permissions, branding, playlists and modern Symfonium/Feishin authentication remain in place. The release notes introduce no new consent choices and do not request an enrichment reset. Back up the complete persistent data volume before any upgrade; a rollback needs an independent pre-upgrade backup."
            }
        ]
    },
    {
        version: "1.12.1",
        title: "Kima Hub 1.12.1 — Release Notes Update",
        summary: "The in-app release history now includes Project Turbo + UI 2.0 and the latest fork improvements.",
        date: "2026-10-28",
        items: [
            {
                kind: "note",
                key: "fork.1121.release-history",
                title: "Release history, brought up to date",
                summary: "The What's New window now includes the missing 1.12.0 release notes.",
                body: "The 1.12.0 Docker release shipped with the upstream 1.11 release catalog, so this window continued to show older notes. This patch adds the OxygenGS 1.12.0 notes to the in-app history. It does not change your music, settings, or permissions.\n\nOpen the version label beside the logo to read the latest notes again.",
            },
        ],
    },
    {
        version: "1.12.0",
        title: "Kima Hub 1.12.0 — Project Turbo + UI 2.0",
        summary: "Faster artist and album browsing, less waiting, and smoother controls on desktop and mobile.",
        date: "2026-10-28",
        items: [
            {
                kind: "note",
                key: "fork.1120.turbo",
                title: "Project Turbo: faster music browsing",
                summary: "Reuse cached artist and album information instead of requesting it again.",
                body: "Artist pages load independent detail requests concurrently and reuse already fetched information. Album navigation and playback share cached detail data, while Play All and Shuffle reuse available album tracks rather than loading entire discographies again.\n\nLibrary pages prefetch on browsing intent, and missing offscreen artwork waits until it is needed. No specific speed-up percentage is claimed.",
                links: [{ label: "Browse your collection", href: "/collection" }],
            },
            {
                kind: "note",
                key: "fork.1120.ui",
                title: "UI 2.0: a smoother experience",
                summary: "Stable loading skeletons, refined artist and album pages, and improved mobile controls.",
                body: "Collection loading indicators now use layout-stable skeletons. Artist and album headers adapt better to narrow screens. Track rows, player actions, artwork, keyboard focus and touch targets have received usability and accessibility refinements.",
                links: [{ label: "Open your collection", href: "/collection" }],
            },
            {
                kind: "note",
                key: "fork.1120.clients",
                title: "Your native music apps still work",
                summary: "Existing Symfonium and Feishin support is preserved without legacy sign-in.",
                body: "The OxygenGS fork retains the earlier Native Apps improvements introduced in 1.11.9 and 1.11.10: newly generated API keys work with Symfonium and Feishin without Legacy Authentication. Symfonium library sync works without Compatibility Mode.\n\nIf you still use a key issued before 1.11.9, generate a new one in Settings → Native Apps. This is not a newly introduced integration.",
                links: [{ label: "Open Native Apps settings", href: "/settings#subsonic" }],
            },
            {
                kind: "note",
                key: "fork.1120.security",
                title: "Reliability and security updates",
                summary: "Updated CLAP worker dependencies and stronger native Docker release verification.",
                body: "The CLAP Python worker now uses patched BullMQ and msgpack dependencies, with a Redis job-processing integration test. Native AMD64 and ARM64 builds are checked by vulnerability and secret scans before publication. Existing image dependency advisories remain documented; passing these checks does not mean zero security risk.",
            },
        ],
    },
    {
        version: "1.11.0",
        title: "Kima 1.11",
        summary:
            "Songs match on sound, feel and genre, there's a new vibe map, the enrichment engine is rebuilt, and Last.fm is gone.",
        date: "2026-10-12",
        note: { from: "Kevin", body: KEVIN_1_11 },
        items: [
            {
                kind: "action",
                key: "engine.wipe",
                title: "Wipe and re-run enrichment",
                summary: "The engine is new, so it needs one fresh run. Only its own data is wiped.",
                body:
                    "Everything Kima worked out about your music came from the old engine. Wiping clears it (audio " +
                    "analysis, vibe data, the vibe map, artist bios and similar artists) and runs your whole library " +
                    "through the new one.\n\n" +
                    "Your music, playlists, plays, likes and edits stay. It runs in the background and takes a few " +
                    "hours on a big library. The vibe map comes back when it's done.",
                cta: "Wipe and re-run",
                run: "wipeEnrichment",
                confirmTitle: "Wipe and re-run enrichment?",
                confirmMessage: WIPE_MESSAGE,
                confirmLabel: "Wipe and re-run",
                ifClosed: "If you close now, nothing is wiped. It's also in Settings, under Library Enrichment.",
                links: [{ label: "See progress in Settings", href: "/settings#cache" }],
                requires: "admin",
                olderLibraryOnly: true,
            },
            {
                kind: "note",
                key: "vibe.engine",
                title: "The new vibe engine",
                summary: "Songs now match on how they sound, how they feel, and their artist's genres.",
                body:
                    "Kima used to match songs on sound alone. Now every match weighs three things: how the song " +
                    "sounds, how it feels (calm or intense, bright or dark, compared with the rest of your library), " +
                    "and its artist's genres, which only count between different artists.\n\n" +
                    "Similar tracks, Song Path, Blend and recommendations all use it, and no list has more than 2 " +
                    "songs from one album or 4 from one artist. Searching by words still matches on sound, because a " +
                    "sentence has no feel or genre.\n\n" +
                    "Every weight was tested against how people judge music before it went in.",
                links: [{ label: "Open the vibe map", href: "/vibe" }],
            },
            {
                kind: "note",
                key: "vibe.map",
                title: "The new vibe map",
                summary: "Your library laid out by the vibe engine. It's yours, and it doesn't shuffle around.",
                body:
                    "Every song sits where the vibe engine puts it, so songs that match sit together. A very faint glow " +
                    "sits behind the whole map, and a few far-off stars give it depth.\n\n" +
                    "Your map is laid out once, after your library has been through enrichment. New songs are placed " +
                    "among the others and keep their place; a wipe and re-run lays the whole map out fresh.",
                links: [{ label: "Open the vibe map", href: "/vibe" }],
            },
            {
                kind: "note",
                key: "engine.rebuilt",
                title: "A rebuilt enrichment engine",
                summary: "Better identification, no made-up numbers, and a lighter analyzer.",
                body:
                    "Songs are identified by their tags and file names first, checked against the music you actually " +
                    "own. Audio fingerprinting only handles what that can't settle.\n\n" +
                    "The analyzers only report what they actually measured. Anything they couldn't work out stays " +
                    "empty instead of being guessed.\n\n" +
                    "Everything runs on ONNX Runtime now: the sound vectors and the audio analysis both. No PyTorch " +
                    "anywhere. It's lighter, and a switch in Settings moves the heavy work onto an NVIDIA card when " +
                    "Kima can see one. The whole engine builds and runs natively on x86 and ARM, so Apple-silicon " +
                    "Macs get the full analysis, not a reduced one.",
            },
            {
                kind: "note",
                key: "moods.fixed",
                title: "Moods, fixed",
                summary: "Some moods were read backwards. That's fixed, and there are five moods now.",
                body:
                    "Calm songs could end up in Intense and sad ones in Upbeat. That's fixed.\n\n" +
                    "There are five moods now: Upbeat, Melancholic, Calm, Intense and Energetic. Acoustic and " +
                    "electronic aren't moods any more; they measured the same thing twice and drowned out the rest. " +
                    "Energy no longer bunches up at the top, where about a third of a library used to read as " +
                    "maximum energy.",
            },
            {
                kind: "action",
                key: "moods.mixes",
                title: "Your mood mix",
                summary: "It was picked from the old moods. Rebuild it, keep it, or save it as a playlist.",
                body:
                    "Your saved mood mix was picked using the old, wrong moods. Rebuild clears it so you can make a " +
                    "fresh one in the Mood Mixer on the home page. Keep leaves it as it is.\n\n" +
                    "Want its songs either way? Save it as a playlist first.",
                cta: "Rebuild",
                ifClosed: "If you close now, your mood mix stays as it is.",
                requires: "savedMoodMix",
            },
            {
                kind: "action",
                key: "moods.mixes.retired",
                title: "Your old mood mix",
                summary: "Its mood no longer exists. Save it as a playlist or remove it.",
                body:
                    "Your saved mood mix was made under a mood that's gone, so Kima can't show it any more. Its songs " +
                    "are all still in your library.\n\n" +
                    "Save it as a playlist to keep them together, or remove it. Nothing is deleted until you pick.",
                cta: "Save as playlist",
                ifClosed: "If you close now, nothing is deleted, and you'll be asked again next time.",
                requires: "retiredMoodMix",
            },
            {
                kind: "note",
                key: "stats.page",
                title: "Stats",
                summary: "See what you actually listen to. Play counts are in the player too.",
                body:
                    "The Stats page shows what you replay most, which artists make up most of your listening, how " +
                    "much of your library you've never played, over the last 30 days, the last 12 months or all time.\n\n" +
                    "The full player shows how many times you've played the current song.",
                links: [{ label: "Open Stats", href: "/stats" }],
            },
            {
                kind: "note",
                key: "lastfm.gone",
                title: "No accounts, no keys",
                summary: "Last.fm is gone. Nothing to sign up for or set up.",
                body:
                    "Similar artists come from ListenBrainz, with Deezer as a backup. Names come from MusicBrainz, " +
                    "artist bios from Wikidata, and album art from Deezer and the Cover Art Archive. None of it needs " +
                    "an account or an API key.\n\n" +
                    "ListenBrainz is recommended for popularity, never required. If you sign up there and turn on " +
                    "scrobbling, Kima switches your popularity to your ListenBrainz data automatically. Until then, " +
                    "Deezer keeps filling it in.",
            },
            {
                kind: "choice",
                key: GPU_CHOICE_KEY,
                title: "Use an NVIDIA graphics card",
                summary: "Optional. Run the heaviest job on your graphics card; off unless you turn it on.",
                body:
                    "Making vibe data is the heaviest job Kima runs. If your server runs Linux and has an NVIDIA " +
                    "card that Kima can see, that job can run on the card: about 2 to 3 times faster with your " +
                    "worker slider up, and your processor stays free for everything else.\n\n" +
                    "It's safe to turn on partway through a run. You can change it any time in Settings, under " +
                    "Library Enrichment.",
                discloses:
                    "Kima downloads twelve pinned packages (about 2 GB) from PyPI, checks every file against a fixed " +
                    "fingerprint, and installs them in your data folder, where they take about 3.4 GB. Nothing about " +
                    "your library leaves your server.",
                defaultValue: false,
                requires: "admin",
            },
        ],
    },
    {
        version: "1.10.1",
        title: "What counts as a play",
        summary:
            "Play counts now track what you've listened to, not what started loading. There's a one-off cleanup for the counts you've already got.",
        date: "2026-08-25",
        items: [
            {
                kind: "note",
                key: "plays.rule",
                title: "A play means you listened",
                summary: "A song counts once you've heard half of it, or 4 minutes of it.",
                body:
                    "A play used to be logged the moment a song started loading, so skipping through an album counted " +
                    "every song. Now a song counts once you've heard half of it or 4 minutes of it, whichever is " +
                    "less, the same rule Last.fm and ListenBrainz use. Songs 30 seconds or shorter never count.",
            },
            {
                kind: "note",
                key: "plays.repair",
                title: "Clean up old play counts",
                summary: "Find the skips that were counted as plays, and remove them.",
                body:
                    "Your old counts still include those skips. A tool on the Stats page finds plays that were followed " +
                    "seconds later by another play, shows you each one, and lets you remove them or keep them.\n\n" +
                    "It only removes what it can show was a skip, and it never touches your music files.",
                links: [{ label: "Open the cleanup", href: "/stats#false-starts" }],
            },
        ],
    },
];

/** The release a given version belongs to, if the window has anything to say. */
export function findRelease(version: string): Release | undefined {
    return RELEASES.find((r) => r.version === version);
}

/** Every choice a release asks, flattened — used to resolve a dismissal. */
export function choicesIn(
    release: Release,
): Array<{ key: string; defaultValue: boolean; requires?: "admin" }> {
    return release.items
        .filter((i): i is Extract<ReleaseItem, { kind: "choice" }> => i.kind === "choice")
        .map((i) => ({ key: i.key, defaultValue: i.defaultValue, requires: i.requires }));
}
