# Changelog — OxygenGS Kima Hub

## OxygenGS fork v1.48.14 — released 2026-12-28

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.14` for native AMD64 and ARM64, and `:latest` points at it. Kima Hub v1.48.14 is a round of security fixes, bug fixes and optimizations from an audit of the server, the web app and the image. No migrations.

### Security
- Podcasts: the media type a feed gives its audio is reduced to a plain `audio/…` or `video/…` type when the feed is read and when the episode is served. A feed could name it `text/html; x=mpeg` and have the server send a page of its own from Kima's address, which ran with the rights of whoever opened the link. Media responses carry `Content-Security-Policy: sandbox`.
- Covers: the cover proxy serves a remote image under the type its bytes have (JPEG, PNG, GIF, WebP, AVIF) and refuses anything else, also from its cache. An SVG with script used to pass under the other host's own type.
- SSRF: the check on addresses from feeds is now also made on the connection itself, so a name that resolves to a public address for the check and to an internal one for the request is refused.
- Login: compares for usernames that do not exist run at most two at a time, and the guess limits hold at most 100,000 counters. A flood of made-up usernames could fill every worker thread and grow memory without bound, without signing in.
- Podcasts: an episode download stops at 4 GB and after two hours; a feed is read up to 10,000 episodes.
- Redirects to an address from a feed only go to http(s) addresses.
- A stream ticket never counts as an administrator. `GET /api/enrichment/failures` and `GET /api/metrics` are for administrators only. The transcoder's ffmpeg reads local files only.
- Web app: podcast, audiobook and artist texts are cleaned of forms, style sheets and the `class`, `style` and `id` attributes; the content security policy adds `form-action 'self'`, `base-uri 'self'` and `object-src 'none'`.
- Image: curl and gnupg are removed as packages, with everything only they needed; the build fails when a compiler, curl or gnupg is left in the image. Compose: FlareSolverr and the development database listen on this computer only.
- Dependencies: bullmq 6.9.3, ip-address 10.7.8, semver, minimatch, typescript-eslint.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/52406729680), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/52408500481) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/52408527779) succeeded with 99 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes. That is 11 HIGH findings fewer than v1.48.13, because curl and gnupg and what only they needed are no longer in the image; the three CRITICAL findings are the same.

### Fixed
- Sign-in: a database error while checking a sign-in answers 503 instead of 401, so an app does not take a hiccup for a removed device.
- Downloads: a Soulseek album, or an album waiting for a free slot, is no longer failed after ten minutes as "never started".
- Downloads: the Soulseek limit per file is on silence instead of on the whole download, a download that is given up on closes its transfer, and success is reported once the file is on disk.
- Downloads: the limit on one album's acquisition is 30 minutes instead of 5 and stops the work when it is reached.
- Downloads: a Soulseek album from the Releases page is followed by a library scan.
- Downloads: downloads that ran inside the server and were cut off by a restart are failed at the next start.
- Downloads: the list leaves out Discover's jobs in the query instead of after it, so a fresh Discover batch no longer empties the page.
- Scan: a scan request that arrives while its scope is being scanned gets one follow-up scan instead of being dropped.
- Scan: the "better capitalisation" rename of an artist needs a real difference in case on the same name.
- Import: a playlist import does not count its downloads before every album was requested, measures a stuck download from its last progress, and a cancelled import is not saved again.
- Enrichment: the schedule is kept when the first cycle after a start fails.
- Shutdown: the backend closes its HTTP server and exits within eight seconds; Postgres stops with a fast shutdown and Redis gets time to write, and the compose files give the container 90 seconds to stop.
- Split-stack: the backend entrypoint no longer empties Redis at every start.
- Web app: clearing the queue unloads the song; Play on a paused playlist resumes it; cast status polling goes on after a failed request, pauses in a hidden tab and is reset at sign-out.

### Changed
- Scan: the files' dates are read in batches of 32, and progress is written once per percent.
- Soulseek: one blocked-user lookup per peer in a search answer instead of one per file.

## OxygenGS fork v1.48.13 — released 2026-12-28

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.13` for native AMD64 and ARM64, and `:latest` points at it. Kima Hub v1.48.13 rebuilds the fixes from upstream Kima v1.13.2 that apply to this fork. No migrations.

### Fixed
- Player: an audiobook or podcast that hit a stream error resumes where it was instead of at the beginning. A retry or reload resumes at the pending seek, a seek moves the engine's own position, and a failed or blocked audiobook no longer saves position zero.
- Player: the stall watchdog measures from the moment audio is ready, so a slow but successful reload is not retried.
- Player: the audiobooks list, the continue listening row on home and an open series page refresh after a saved position, so their progress bars move while listening.
- Downloads: downloading a whole artist queues every album and EP, past the first 100, leaves out live, compilation, soundtrack, remix and other non-studio releases, and starts the downloads four at a time.
- Podcasts: episodes with no guid, link or title keep their own audio address as identity instead of collapsing into one episode.
- Audio analyzer: SIGTERM, SIGINT and the control stop take nothing new, answer running tracks for six seconds and hand the rest back to the queue. An idle analyzer leaves within a second, inside Docker's stop window.

### Security
- Backend: axios 1.23.0.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/52274089974), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/52387325616) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/52387362147) succeeded with 110 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes. The 14 HIGH findings added since v1.48.12 are new Debian advisories without a fix, 12 in the Kerberos libraries and 2 in SQLite; the three CRITICAL findings are the same. The Dockerfile is unchanged.

## OxygenGS fork v1.48.12 — released 2026-12-18

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.12` for native AMD64 and ARM64, and `:latest` points at it. Kima Hub v1.48.12 makes the server keep watch over a speaker that is casting. No migrations.

### Fixed
- Cast: a speaker that gave up on a song (it cannot decode the file, or the stream broke off) stopped there and played nothing more, until a phone was picked up. A song that broke off half-way is now given again from that second, once; otherwise the queue goes on with the next song, also when the speaker refuses to load one. After three songs in a row the cast stops and says that the speaker could not play the song.
- Cast: the server only acted on what the speaker said of its own accord. It now asks the speaker every ten seconds what it is doing. A move to another song that was not reported is followed, so the next songs are added in time; a player that holds nothing any more is given the queue from the next song; a song that stays at the same second while loading for 40 seconds is given again. A paused speaker is left alone.

### Changed
- Cast: the server log names every stop of a speaker with its reason, and every time the server steps in.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/50348037597), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/50352009634) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/50352064517) succeeded with 96 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.11; the Dockerfile is unchanged. The ARM64 stage of the publication failed once on a registry upload, as for v1.48.11, and passed when run again.

## OxygenGS fork v1.48.11 — released 2026-12-17

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.11` for native AMD64 and ARM64, and `:latest` points at it. Kima Hub v1.48.11 keeps a cast going when the connection between the server and the speaker drops. No migrations.

### Fixed
- Cast: a connection to the speaker that closed (a Wi-Fi hiccup, 15 seconds without a heartbeat) ended the cast on the server. The speaker played on from the songs it held and fell silent at the last of them, because nobody was left to add the next ones; this showed as a playlist that stopped after a while until the phone was picked up. The server now connects again for up to two minutes, takes up the player that is still running and follows it from where it is. A speaker that was switched off is shown as casting for that long.
- Cast: a speaker that reports the end of the songs it holds while the queue has more is given the queue from the next song, instead of being left idle.

### Changed
- Cast: the server log says when a connection to a speaker was lost, made again or given up, and when a speaker ran out of songs.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/50144924113), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/50149241720) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/50149286190) succeeded with 96 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.10; the Dockerfile is unchanged. The ARM64 stage of the publication failed once on a registry upload and passed when run again.

## OxygenGS fork v1.48.10 — released 2026-12-17

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.10` for native AMD64 and ARM64, and `:latest` points at it. Kima Hub v1.48.10 makes the all-in-one image refuse a database that a newer release has migrated, and makes the `:latest` image tag follow the newest stable release. No migrations.

### Fixed
- Image: an image started on a database that a newer release had migrated. The older code then failed on columns that were gone, which looked like an empty installation and made linked apps drop their link. The start script now stops before it writes anything when the database holds migrations the image does not know, and names them. `KIMA_ALLOW_NEWER_DATABASE=true` starts it anyway.
- What's new: of two releases dated the same day, the lower version could count as the current one, because versions were compared as text ("1.48.10" before "1.48.9"). They are now compared number by number.

### Changed
- Release: the stable publisher points `:latest` at the manifest it has just verified, unless a higher stable version already exists. `:latest` had stayed on v1.10.0.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/49914726322), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/50010361662) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/50010417564) succeeded with 96 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes. v1.48.9 counted 92 HIGH a day earlier; the counts per package among the 25 most affected are the same, and which four findings were added was not established.

## OxygenGS fork v1.48.9 — released 2026-12-16

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.9` for native AMD64 and ARM64. Kima Hub v1.48.9 rebuilds the image's Debian base layer so that it carries the fix for `CVE-2026-150246` in `passwd` and `login.defs`. Application code is unchanged. No migrations.

### Security
- Image: the layer that upgrades the Debian base came from the build cache and predated the fix for `CVE-2026-150246` (`passwd`, `login.defs` 1:4.17.5-0+deb13u1). A dated `DEBIAN_SECURITY_REFRESH` build argument on that layer makes it build again.

### Changed
- CI: the Android and desktop app integration tests no longer run every night; they run for pull requests on their paths and when started by hand, and the Android ones try again when Maven Central refuses a download.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/49873975610), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/49878913902) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/49878972879) succeeded with 92 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes. v1.48.8 counted 90 HIGH when it was published; Debian has listed advisories since then, and a build with the earlier, cached base layer counted 94 HIGH on the same day, two of them with the fix this version carries.

## OxygenGS fork v1.48.8 — released 2026-12-15

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.8` for native AMD64 and ARM64. Kima Hub v1.48.8 makes a cast follow shuffle, repeat and queue changes, and adds a setting for the AcoustID user key that AcoustID requires from 2027-01-01. One additive migration (a nullable `acoustidUserKey` column on `SystemSettings`). Client contract level 6.

### Added
- AcoustID: Settings → Artwork has a field for your own AcoustID user key (also `ACOUSTID_USER_KEY`), stored encrypted and sent as `user` with every lookup. From 2027-01-01 AcoustID answers a lookup without it with error 21; such a refusal is shown as "AcoustID user key needed" and names the setting.
- Cast: `POST /api/cast/queue` changes what follows the playing song without a break in it, and how the queue repeats; `POST /api/cast/play` takes `repeat` and every cast status carries it. One song is repeated by the speaker; the whole queue is started again by the server when its last song ends. Contract level 6 (`cast.queue`, `cast.queue.not-casting`).

### Changed
- Web: while casting, switching shuffle, changing repeat, and adding or removing a song in the queue reach the speaker. A song picked while shuffle is on is cast in the shuffle order. A cast started on another device is not overwritten until something changes in this browser.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/49523614286), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/49527877784) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/49527931858) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.7; the Dockerfile is unchanged.

## OxygenGS fork v1.48.7 — released 2026-12-15

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.7` for native AMD64 and ARM64. Kima Hub v1.48.7 fixes three faults in server-side casting. No migrations.

### Fixed
- Cast: "previous" on the song a cast started at only restarted that song, because the speaker holds the queue from the start song on. The song before it is now loaded on the running player and the queue plays on from there.
- Cast: a second queue picked while the speaker was still loading the first made the speaker cancel that load, which was read as a failed cast; the player was stopped and launched again with the older queue. A load that a newer one replaced is no longer an error.
- Cast: "next" on the last song no longer asks the speaker to insert an empty list of songs.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/49420689875), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/49424462056) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/49424497299) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.6; the Dockerfile is unchanged.

## OxygenGS fork v1.48.6 — released 2026-12-14

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.6` for native AMD64 and ARM64. Kima Hub v1.48.6 makes an imported playlist appear at the start of its import instead of after the last download. No migrations.

### Changed
- A playlist imported by link (Spotify, Deezer and the other supported sources) that has songs to download is created before the downloads start. The tracks the library already holds are in it at their source position; every other track waits as a pending row at its own position.
- While an import downloads, it asks for a library scan at most once every two minutes, so finished downloads join the playlist without waiting for the last one. A pending track that a scan finds takes the place its row held instead of going to the end of the playlist; this also holds for playlists imported earlier.
- The build after the last download finishes that same playlist. Cancelling an import keeps a playlist that holds tracks and removes an empty one, and a playlist deleted during its import is not recreated. A playlist whose import is still running gets no "Playlist Updated" notification per scan.
- Web: the import screen and the Imports tab link to the playlist while the import runs.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/49379147496), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/49383994469) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/49384054394) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.5; the Dockerfile is unchanged.

## OxygenGS fork v1.48.5 — released 2026-12-12

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.5` for native AMD64 and ARM64. Kima Hub v1.48.5 fixes two faults in casting to a speaker. No migrations.

### Fixed
- The volume of a cast was reported as 1 whatever the speaker's volume was, so the slider in the web app and the Android app stood at full. The volume in a Cast `MEDIA_STATUS` is the stream's own, which stays at 1; it overwrote the speaker's volume from `RECEIVER_STATUS`. Only the receiver status is read now.
- Starting another queue on the speaker that is already playing for the same person (another playlist or album picked while casting) stopped the player app on the speaker and launched it again, which left seconds in which nothing was cast and could fail, ending the cast. The speaker is now given the new queue on the session it has; it is started anew only when that fails or another speaker was picked. An `IDLE` status with reason `INTERRUPTED` is no longer read as the end of the queue.
- Android app 0.7.2-beta.1: while a speaker plays, the app's media session shows the speaker instead of the phone's own paused player. The notification, the lock screen and the system's media controls follow the speaker, their buttons steer it, and the phone's volume keys set the speaker's volume.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48967947267), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48970069664) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48970086458) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.4; the Dockerfile is unchanged.

## OxygenGS fork v1.48.4 — released 2026-12-11

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.4` for native AMD64 and ARM64. Kima Hub v1.48.4 takes six small fixes from upstream Kima v1.13.1, rebuilt on the fork's own code. **One migration:** `20261211100000_file_size_bigint` changes `Track.fileSize`, `PodcastEpisode.fileSize` and `TrackDjCue.sourceSize` to `BIGINT`. It rewrites the `Track` table once at the first start, which can take a moment on a large library; keep a cold `/data` backup before updating.

### Fixed
- A song file over 2 GiB (a long hi-res WAV or DSF) failed its insert because its size was stored 32-bit, so it was listed as a scan error and never appeared. Sizes are now stored 64-bit; Subsonic `size` and every API answer still carry a plain number.
- A podcast feed that lists a wrong size, length, episode number, season or date no longer stops that show's new episodes being stored; the figure counts as unknown. A length with fractions of a second (`2400.5`) is read, and a stray NUL or broken character in a feed no longer reaches the database.
- A server fault while a password is checked, on the web or in a Subsonic app, no longer counts as one of the 20 wrong tries that lock an account for 15 minutes.
- A blank `ALLOWED_ORIGINS=` counts as unset. It used to become an allowlist nothing could match, so every page that sent an Origin header was refused.

### Security
- The example `docker-compose.yml` publishes Postgres (default password `changeme`) and Redis (no password) on `127.0.0.1` only. To reach them from another machine, remove the `127.0.0.1:` prefix and set a strong `POSTGRES_PASSWORD`. The all-in-one image is not affected.
- DOMPurify 3.5.1 and fast-xml-parser 5.12.1.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48790301883), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48793883910) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48793921825) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.3; the Dockerfile is unchanged.

## OxygenGS fork v1.48.3 — released 2026-12-10

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.3` for native AMD64 and ARM64. Kima Hub v1.48.3 makes the enrichment failures readable and stops asking AcoustID again for a request it refused. No migrations.

### Fixed
- An AcoustID lookup that AcoustID refused with HTTP 400 (for example an invalid fingerprint) was recorded as a retryable failure with the message `400` and asked again at every retry. It is now closed as `ACOUSTID_REJECTED` with AcoustID's own reason and error code; "Retry what didn't work" reopens it. Other AcoustID HTTP errors stay retryable and now name their status and reason.
- Settings → Library enrichment shows a failure's code in words in the interface language (INCONCLUSIVE, DAMAGED, UNSUPPORTED, MULTICANNEL, ACOUSTID_REJECTED); other codes are shown as before. The buttons that open the failure list and the corrupt-track details were built from two separate words ("Weergeven Fouten") and are now one phrase per language ("Fouten tonen").
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48588015229), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48596782044) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48596839714) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.2; the Dockerfile is unchanged.

## OxygenGS fork v1.48.2 — released 2026-12-10

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.2` for native AMD64 and ARM64. Kima Hub v1.48.2 lets the vibe map be drawn when a few tracks will not be analysed. No migrations.

### Fixed
- The vibe map's first layout, and the "N of M tracks analysed" count on its page, waited for work the server never offers: tracks whose file is missing but whose analysis or sound vector was never asked (the scan closes only records that exist), and sound vectors whose analysis failed, for good or until a retry. The map could stay on "charting your library" a few dozen tracks short of the total for days. Both now count only present tracks whose analysis, or whose sound vector after a done analysis, is still to be asked or being computed; a track left out is placed on the map when its file returns or its analysis succeeds.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48540191654), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48547377509) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48547414637) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.1; the Dockerfile is unchanged.

## OxygenGS fork v1.48.1 — released 2026-12-10

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.1` for native AMD64 and ARM64. Kima Hub v1.48.1 fixes a rare collision between a library scan and the cleanup of artists without albums. No migrations.

### Fixed
- A library scan that ran at the same moment as the cleanup of artists without albums (shortly after the server starts, once a day, and at the end of each scan) could report `Foreign key constraint violated: Album_artistId_fkey` for a song and leave it out until the next scan, or lose a just-added album from the library until the next scan. The cleanup now locks the artists it is about to remove and repeats the check inside the delete, so an album that is being written is waited for and kept; a scan that finds its artist gone processes the file once more. Music files were never affected.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48508833219), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48515782416) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48515851940) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.48.0; the Dockerfile is unchanged.

## OxygenGS fork v1.48.0 — released 2026-12-10

The stable image is `ghcr.io/oxygengs/kima-hub:v1.48.0` for native AMD64 and ARM64. Kima Hub v1.48.0 lets an administrator give a linked Kima Hub desktop app administrator rights, by an explicit choice at each approval. Existing apps, the web app's own sign-in and Subsonic clients are answered as before. No migrations.

### Added
- An administrator who approves the link of a Kima Hub desktop app can give that computer administrator rights. The switch is off by default, is never offered for a phone or to a standard user, and cannot be asked for by an app. Settings → Native Apps and the link page mark such a computer with "Administrator rights"; removing it there takes the rights away, and so does the account no longer being an administrator.
- `POST /api/device-link/approve/:code` accepts the optional fields `adminRights` and `pairingNumber`; a waiting status carries `canGrantAdminRights: true` when the choice would be honoured. A request without the fields is answered exactly as before. The client API level stays 5.

### Changed
- Approving a link in the web app names the device by its pairing number. If another device took its place, nothing is approved and the page says that another device is waiting (`409`, `WAITING_DEVICE_CHANGED`).

### Apps
- Desktop `desktop-v0.3.0-beta.1`: the sign-in question says that an administrator can give a linked computer administrator rights when approving in Kima on the web. A computer that is linked already signs out and links again to get them.
- Android `android-v0.6.0-beta.1`: the app looks for a newer version at most once a day, with a switch under Settings → Updates, and tells you in the app; it never downloads or installs by itself. It asks GitHub and sends nothing about you or your server.
- Neither app is part of the server image.

### Upgrade
- No database migrations. Preserve the complete `/data` volume and media mounts as usual before updating; see `docs/safe-aio-updates.md`.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48484347867), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48489711233) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48489748419) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.47.0; the Dockerfile is unchanged.

## OxygenGS fork v1.47.0 — released 2026-12-10

The stable image is `ghcr.io/oxygengs/kima-hub:v1.47.0` for native AMD64 and ARM64. Kima Hub v1.47.0 puts the answers a remote control reads from the cast routes under the client contract, for the next test version of the Android app. Casting itself is not new; the web app and Subsonic clients send and receive what they did before, with the additions under Changed. No migrations.

### Added
- Client API level 5: 14 answers of `GET /api/cast/devices`, `POST /api/cast/play`, `GET /api/cast/status`, `POST /api/cast/control` and `POST /api/cast/stop` are part of the client contract, each with a schema, a test against the real route and an example.

### Changed
- Every refusal of `cast/play` and `cast/control` carries a `code` next to its sentence (`CAST_INVALID_REQUEST`, `CAST_INVALID_MEDIA_ADDRESS`, `CAST_DEVICE_NOT_FOUND`, `CAST_NOTHING_CASTABLE`, `CAST_SPEAKER_REFUSED`, `CAST_UNREACHABLE`, `CAST_NOT_ACTIVE`, `CAST_COMMAND_FAILED`). The status codes and sentences are unchanged.
- `POST /api/cast/control` answers `400` for a `seek` or `volume` without a value. The web app always sends one.

### Android app
- `android-v0.5.0-beta.1` is published on GitHub Releases as a signed pre-release: the library in Android Auto with voice search, a home-screen widget, a quick-settings tile, app shortcuts, and playing on a Cast speaker through the server. The speaker needs this server version; everything else works with older servers. It is not part of the server image.

### Upgrade
- No database migrations. Preserve the complete `/data` volume and media mounts as usual before updating; see `docs/safe-aio-updates.md`.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48445217891), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48450365919) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48450416032) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.46.0; the Dockerfile is unchanged.

## OxygenGS fork v1.46.0 — released 2026-12-09

The stable image is `ghcr.io/oxygengs/kima-hub:v1.46.0` for native AMD64 and ARM64. Kima Hub v1.46.0 puts the answers an installed app reads for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar under the client contract, for the next test version of the Android app. The routes existed for the web app; the web app and Subsonic clients send and receive what they did before, with the one exception under Changed. No migrations.

### Added
- Client API level 4: 37 answers for podcasts, audiobooks, notifications, `vibe/search`, `vibe/path`, Discover Weekly and Release Radar are part of the client contract, each with a schema, a test against the real route and an example.
- `GET /api/client/bootstrap` gains the capabilities `notifications`, `discover` and `releaseRadar` (true only while Lidarr is configured).
- The stream of a podcast episode the server holds sends `ETag` and `Last-Modified`, so a download can be continued safely.

### Changed
- `POST /api/podcasts/:podcastId/episodes/:episodeId/progress` checks its input: a position that is not a finite number of zero or more is answered `400` with details, and an episode that does not exist, belongs to another podcast, or belongs to a podcast the account does not follow is answered `404`. Before, such requests gave a `500` or wrote a row. The web player's requests pass unchanged; a save that arrives after unfollowing the show now gets the `404`.

### Android app
- `android-v0.4.0-beta.1` is published on GitHub Releases as a signed pre-release: podcasts with episode downloads, audiobooks with chapters, speed and skip buttons for spoken audio, notifications with an optional background check, search by sound and Song Path, Discover Weekly and Release Radar. These parts need this server version; on an older server the app works as before. It is not part of the server image.

### Upgrade
- No database migrations. Preserve the complete `/data` volume and media mounts as usual before updating; see `docs/safe-aio-updates.md`.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48404983781), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48408474599) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48408515293) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.45.0; the Dockerfile is unchanged.

## OxygenGS fork v1.45.0 — released 2026-12-09

The stable image is `ghcr.io/oxygengs/kima-hub:v1.45.0` for native AMD64 and ARM64. Kima Hub v1.45.0 adds the server side of offline listening in the Kima Hub Android app: a permission, a library revision, app keys without administrator rights and plays that can be reported later. The vibe map no longer waits for answers that are due a retry. Every change is additive: the web app and Subsonic clients send and receive what they did before. Three migrations.

### Added
- A per-user permission to keep music offline in the apps (`canKeepOffline`, on for every account), with a third switch in Settings → User Management and `permissions.keepOffline` in `GET /api/client/bootstrap`. The server cannot enforce it on a device; see `docs/user-permissions.md`.
- `GET /api/library/revision`: a token that changes when the library does, so an app knows whether its cached lists still hold.
- `POST /api/plays` accepts an optional `playedAt`: a play heard without a connection is recorded at the time it was heard, up to a year back, and a repeated report is not counted twice.
- The vibe page says how many tracks are analysed while the first map layout waits.
- Client API level 3.

### Changed
- API keys have a scope. A key an installed app obtains (by linking with a code, or asked for by an app) never has administrator rights, also for an administrator's account: such a request is answered `403` with the code `APP_KEY_NOT_ADMIN`, on `/api` and for Subsonic clients. Keys made by hand in Settings keep the account's rights, as do all existing keys except those the Android app had obtained. The device list shows "No administrator rights" for such a key.
- The first vibe map layout waits only for analyses that were not tried yet or are running, not for failed ones waiting for a retry.
- A moved or renamed track that is merged into its twin keeps its analysis and its place on the map.
- In the sidebar, the Playlists heading opens all playlists; the separate link is gone.

### Android app
- `android-v0.3.0-beta.1` is published on GitHub Releases as a signed pre-release: downloads of albums, playlists and tracks, playing without a connection, and likes, plays and playlist changes that are sent later. It is not part of the server image and also works with v1.44.0.

### Upgrade
- Three additive migrations (`User.canKeepOffline`, the `LibraryRevision` table, `ApiKey.scope`); they run by themselves at start. Preserve the complete `/data` volume and media mounts as usual before updating; see `docs/safe-aio-updates.md`.
- An administrator who uses an API key from the Android app for administration must make a key by hand in Settings instead.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/48248755231), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48253214404) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48253260037) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.44.0; the Dockerfile is unchanged.

## OxygenGS fork v1.44.0 — released 2026-12-08

The stable image is `ghcr.io/oxygengs/kima-hub:v1.44.0` for native AMD64 and ARM64. Kima Hub v1.44.0 lets the web app continue a track at the second another device got to. The change is in the web player only: the server has accepted and stored the position since v1.43.0, and Subsonic clients and the Android app send and receive what they did before. No migrations.

### Added
- The web app saves how far into a track it is: when it stops, every half minute while it plays, and when its tab goes to the background. It is a small save of its own (`position`, no queue) on top of the state the page last saw; a save another device was ahead of is dropped.
- A page that opens, and a silent page whose account moved on elsewhere, continue at the saved place. A page that plays keeps its own place. The end of a track is not saved as a place.

### Changed
- A page that takes over another device's track no longer keeps showing the previous track's time.

### Android app
- The first signed pre-release of the Kima Hub Android app, `android-v0.2.0-beta.1`, is published on GitHub Releases. It is not part of the server image.
- The Android release workflow can be started by hand with a version, and gives a release made on the website its signed file.

### Upgrade
- No migrations. Preserve the complete `/data` volume and media mounts as usual before updating; see `docs/safe-aio-updates.md`.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47936225671), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48041304843) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48041340974) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.43.0; the Dockerfile and the dependencies are unchanged.

## OxygenGS fork v1.43.0 — released 2026-12-07

The stable image is `ghcr.io/oxygengs/kima-hub:v1.43.0` for native AMD64 and ARM64. Kima Hub v1.43.0 adds likes to the web app and to `/api`, gives the device-link page its place in Settings, and adds the server side of the Kima Hub Android app: a versioned client contract, a saved queue that carries its position, and an event when that queue changes. Every change is additive: the web app and Subsonic clients send and receive what they did before. The Android app itself is in testing and is not published. One migration.

### Added
- Likes in `/api`: `PUT` and `DELETE /api/library/tracks/:id/like`, `GET /api/library/liked` and `GET /api/library/liked/ids`, on the rows a Subsonic client reads and writes as stars.
- A heart for tracks in the web app: in album rows from tablet width up, in the player bar and in the full-screen player.
- Settings → Native Apps → Link a device opens the device-link page. Approval shows the pairing number the app displays (an optional `pairingNumber` in `POST /api/device-link/verify`, not stored). On Android the page offers "Open in the app".
- `GET /api/client/info` (public: product, version, API level, sign-in methods) and `GET /api/client/bootstrap` (signed in: user, permissions, capability flags, limits, the key in use, language).
- `POST /api/device-link/verify` and `POST /api/api-keys` return the new key's `id`; `GET` and `DELETE /api/api-keys/current` let a client read and remove the key it is signed in with, and no other.
- `POST /api/playback-state` accepts an optional `position` in milliseconds and `changedBy`. A client that sends neither leaves both untouched, except when it moves to another item, where they are reset.
- Every change of the saved queue, through `/api` or Subsonic, sends a `playback-state:updated` event to the account's connected clients. The web app ignores it.
- A key remembers the client type and version reported in `X-Kima-Client`; the device list in Settings shows them.
- `POST /api/auth/change-password` accepts an optional `revokeApiKeys`; only a plain `true` removes the account's keys, in the same transaction as the password. The form has an unticked box "Also unlink all apps and devices".

### Changed
- A track in the search answer carries its real track number, disc and the album's cover instead of placeholders; albums and tracks also name the cover `coverArt`, as the library answers do.

### Fixed
- `POST /api/events/ticket` on the web app's port also gives a ticket to a client that signs in with an API key in `X-API-Key`. Until now only a browser session got one there, so a linked app could not open the event stream through the address people actually use.

### Client contract
- 58 answers of the API are under contract at API level 2: each has a schema, a real example in `apps/shared/contract/` and a test that calls the real route and fails when a field is dropped or retyped.

### Repository
- `apps/` holds the source of the Android app, the shared contract, design tokens and translations. It is excluded from the server image, and a check on every pull request keeps it out and keeps app release tags from publishing the image.

### Upgrade
- One migration adds two nullable columns, `clientType` and `clientVersion`, to `ApiKey`. Existing keys keep working and show no client until one reports itself. Preserve the complete `/data` volume and media mounts as usual before updating. Reverting the image does not remove the columns; follow the rollback procedure in `docs/safe-aio-updates.md`.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47839022917), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47842195429) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47842231595) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.42.0; the Dockerfile and the dependencies are unchanged.

## OxygenGS fork v1.42.0 — released 2026-12-05

The stable image is `ghcr.io/oxygengs/kima-hub:v1.42.0` for native AMD64 and ARM64. Kima Hub v1.42.0 removes Kima Connect in favour of server-side casting, re-attaches moved or renamed tracks, and fixes the bugs found in a full audit of the player, pages, Subsonic API, streaming, casting and background jobs. No migrations.

### Removed
- Kima Connect (device handoff between browsers) is removed: the `/api/connect` routes, Connect device registry and handoff events. The player's Connect button is replaced by a Cast button that opens the speaker list. Casting to Chromecast speakers, soundbars and TVs is unchanged.

### Library
- Tracks flagged missing whose file reappeared at a new path (same MusicBrainz recording, same AcoustID fingerprint, or same title, disc, number and length on the same album) are merged into the new track at startup and after every scan. Plays, likes, playlist entries, Subsonic bookmarks, feedback and hand-edited titles move to the new track; the stale row is deleted.
- Only files that cannot be parsed are marked corrupt; discovery matching handles non-Latin, empty and generic titles; later files of a Discover album no longer mark it owned; MBID reassignment keeps the ownership source.

### Player
- Shuffle order is rebuilt after a reload or remote sync; the sleep timer pauses with the full-screen player closed; Next advances with repeat-one; truncated streams during a system pause are recovered; queue screens and casting follow shuffle order; seeks clamp to the loaded duration; audiobook and podcast progress is saved before switching media; remote skips move the index and unload stale audio.

### Subsonic and streaming
- Podcast episodes stream through stream.view and download.view; maxBitRate and format are honoured; unsupported source formats are always transcoded; search paging is stable and search3 returns full entries without Discover albums; play queue and playlist edits stay consistent; XML attributes, jsonp, dates and cover sizes follow the spec.
- Casting stops the previous session before starting a new one, handles repeated and uncastable songs, keeps queue windows within the stream ticket lifetime, and only accepts LAN speaker ids a scan found.

### Security and API
- Download retry checks permissions; the Spotify import session log is admin-only; podcast stream and refresh require a subscription; 2FA cannot be re-enrolled while active and recovery codes are single-use; first-user registration is serialised; paging values are clamped; early-closed event streams release their slot; partial settings saves keep Lidarr's state.

### Frontend
- Transient refresh failures keep the session; playlist drag-and-drop, release dates, the Mood Mixer dialog, search field sync, podcast search races and many untranslated strings are fixed.

### Upgrade
- No migrations. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47579741707), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47580906278) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47580929818) succeeded with 90 HIGH / 3 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes (v1.41.2: 495 / 12); the image now builds on Debian 13.8.

## OxygenGS fork v1.41.2 — released 2026-12-05

The stable image is `ghcr.io/oxygengs/kima-hub:v1.41.2` for native AMD64 and ARM64. Kima Hub v1.41.2 fixes playing on a speaker, finding speakers when Kima is opened on its own domain, and player menus behind the side panel. No migrations.

### Casting
- While a cast is active, `playTrack` and `playTracks` send the picked song and its queue (a window of up to 1000 around it) to the speaker being cast to and keep the browser paused; before, the song started in the browser and the speaker kept the old queue. Play, pause, next and previous in the regular player control the speaker. Without a cast nothing changes.
- When the request gives no home network (Kima opened on its own domain through a tunnel or proxy) and nothing else found a speaker, the server tries the default networks of common home routers one after another (port 8009 only, 500 ms per address, stopping at the first network with speakers). Networks where speakers were found are remembered and searched first next time.

### Player
- The desktop player dock now stacks above the right side panel, so Sound Lab and the cast menu open over it instead of behind it.

### Upgrade
- No migrations. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47560887507), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47562054208) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47562080189) succeeded with 495 HIGH / 12 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.41.1.

## OxygenGS fork v1.41.1 — released 2026-12-05

The stable image is `ghcr.io/oxygengs/kima-hub:v1.41.1` for native AMD64 and ARM64. Kima Hub v1.41.1 makes casting to speakers work without setup. No migrations.

### Casting
- When the cast menu opens, the server searches the requester's home network for Google Cast devices (`services/cast/castScan.ts`): it derives the /24 from the request address, forwarded addresses and the address Kima was opened on (`near`), limited to private home ranges (10/8, 192.168/16, 100.64/10; Docker's 172.16/12 is skipped; at most three networks), checks TCP port 8009 and reads the device name. Results are cached for 60 seconds. Unlike the mDNS search, this works from Docker's default bridge network.
- Found speakers get a `lan:<ip>` id that only accepts private IPv4 addresses; the routes stay behind login.
- The cast menu shows a searching hint and a clearer empty state; adding a speaker by IP address (admins) moves behind a Speaker not listed? toggle. `CAST_MEDIA_URL` is now documented as only needed when the speaker cannot reach the address Kima was opened on.

### Upgrade
- No migrations. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47552163742), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47553550214) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47553575122) succeeded with 495 HIGH / 12 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.41.0.

## OxygenGS fork v1.41.0 — released 2026-12-05

The stable image is `ghcr.io/oxygengs/kima-hub:v1.41.0` for native AMD64 and ARM64. Kima Hub v1.41.0 adds server-side casting to Google Cast speakers and TVs and fixes incomplete playlists in Subsonic apps. It adds one additive migration (`CastDevice`).

### Casting
- The Kima server plays the queue on Google Cast speakers and TVs itself (`services/cast`), like Spotify Connect: phones and browsers are remote controls, so playback continues when the phone sleeps and works from any browser. The Cast v2 protocol (length-prefixed protobuf over TLS, heartbeat) and an mDNS query for `_googlecast._tcp.local` are implemented without new dependencies. Sessions launch the Default Media Receiver, load the queue in windows of 25 tracks with fresh stream tickets and append the next window before the speaker runs out; one session per person and per speaker.
- `/api/cast`: devices (with re-discovery), admin-only add and remove by address (private-network addresses only, port 8009, loopback refused; new `CastDevice` table), play, control (play, pause, next, previous, seek, volume), status and stop.
- `CAST_MEDIA_URL` optionally sets the address speakers fetch audio from, for homes where the browser's address does not work for a Cast device (an internal-only name or a self-signed certificate).
- The cast menu lists Speakers and TVs with controls, volume and seek; admins can add a speaker by IP address; a Playing on bar shows on every page. Browser casting through Google's Web Sender SDK from v1.40.0 is removed, together with its `www.gstatic.com` CSP entry.
- With Docker's default bridge network the mDNS search cannot reach the home network; add speakers by address or run the container with `network_mode: host`. See docs/install.md, Casting to speakers and TVs.

### Subsonic
- The per-IP Subsonic limit rises from 1500 to 5000 requests a minute, like the web API, and `getCoverArt` and `getAvatar` no longer count. Since v1.30.0 cached verified credentials, a full Symfonium sync could exceed 1500 a minute; the refused requests left songs out of the app's library and so out of its playlists.

### Upgrade
- One additive migration creates the `CastDevice` table; older images ignore it. Preserve the complete `/data` volume and media mounts as usual before updating. Run a full sync in Subsonic apps once after updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47544268762), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47545493212) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47545513381) succeeded with 495 HIGH / 12 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.40.0.

## OxygenGS fork v1.40.0 — released 2026-12-05

Kima Hub v1.40.0 adds Chromecast casting and fixes the cast menu on phones and Subsonic playback stopping between songs. There are no database migrations. The stable image is `ghcr.io/oxygengs/kima-hub:v1.40.0` for native AMD64 and ARM64. The stream-scoped ticket from `POST /api/auth/stream-ticket` is now also accepted on GET/HEAD `/api/library/cover-art`.

### Casting
- The Kima Connect menu can cast the queue, from the current song and position, to a Chromecast through Google's Cast Web Sender SDK (Default Media Receiver). Chrome and Chromium-based browsers on Android and desktop only. The SDK loads from `www.gstatic.com` only when the menu opens; the CSP `script-src` allows that host. Originals in formats every Chromecast decodes (MP3, FLAC, Ogg/Opus, WAV, AAC) are sent as they are, anything else as the 320 kbps MP3. The Chromecast fetches audio and covers with a stream-scoped ticket. Local playback pauses; the menu offers previous, play/pause, next and stop while casting.
- On phones the Connect menu is a sheet inside both screen edges that scrolls when needed; it no longer runs off the left edge. It now uses the design tokens.

### Subsonic
- `stream`, `download`, `hls` and `getTranscodeStream` no longer count toward the per-IP Subsonic limit (1500 a minute). A client syncing its library or prefetching covers could use up the budget, so the next song's stream request got a 429 and playback stopped. Per-user password-guess limits are unchanged.
- A read error in the middle of a file now aborts the response instead of leaving it open with an unmet `Content-Length`, which left players waiting for the rest of the song. An error before the first byte returns a 500 without the file's length headers.
- Song `contentType` and `suffix` come from the file extension, the same mapping `stream.view` uses. AAC `.m4a` was reported as mp3 and Ogg Vorbis as `Vorbis I`/mp3.

### Upgrade
- Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47519726755), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47524239632) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47524261488) succeeded with 495 HIGH / 12 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes. HIGH is unchanged from v1.39.1; the two added CRITICAL findings are newly published advisories in Debian's `libmbedcrypto16` (`CVE-2026-115490`, `CVE-2026-116375`, no fix yet). Publication with that increase was explicitly approved by the maintainer.

## OxygenGS fork v1.39.1 — released 2026-12-04

Kima Hub v1.39.1 is a bug-fix release. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.39.1` for native AMD64 and ARM64.

### Player
- A song preview (a top track or album track that is not in the library) plays in its own audio element and pauses the main player. The dock and the mobile player kept showing the paused track, and its row stayed highlighted, while a different song played. `usePreview` now publishes the active preview to `lib/preview-store.ts`; the desktop dock and mobile player show the previewing song with Preview playing / Loading preview and turn the play button into Stop preview, and the artist and album track lists mark the previewing row as playing. Four new strings in all five languages.

### Upgrade
- Frontend-only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47435428824), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47437424788) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47437477506) succeeded with 495 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.39.0.

## OxygenGS fork v1.39.0 — released 2026-12-04

Kima Hub v1.39.0 removes Debian's Python 3.13 from the all-in-one image. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.39.0` for native AMD64 and ARM64.

### Image
- Supervisor 4.3.0 is installed from PyPI on the image's Python 3.11, pinned by sha256 (`--require-hashes`, `--no-deps`), with Debian's config layout (`/etc/supervisor/supervisord.conf` including `conf.d/*.conf`) and `/usr/bin/supervisord` and `/usr/bin/supervisorctl` kept as links. It loads plugins through `importlib`, so the runtime stays free of setuptools.
- `lsb-release` is no longer installed; the PostgreSQL repository codename comes from `/etc/os-release`. The build fails if `python3.13` is installed again.
- The non-root service launcher runs on `/usr/local/bin/python3` (the image's Python 3.11) instead of `/usr/bin/python3`, which only existed through Debian's Python 3.13.
- In the PR rehearsal the AMD64 image scan dropped from 516 to 495 HIGH findings (CRITICAL unchanged at 10). The remaining findings are dominated by the nine Debian FFmpeg 7.1 packages.

### Release
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47424014472), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47426668478) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47426710016) succeeded with 495 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 (down from 516 HIGH in v1.38.0) and no scanner-listed fixes.

## OxygenGS fork v1.38.0 — released 2026-12-04

Kima Hub v1.38.0 saves the interface language to the account, stops embedding translation tables in the HTML and adds German, French and Spanish release notes. It adds one database migration and one API route. The stable image is `ghcr.io/oxygengs/kima-hub:v1.38.0` for native AMD64 and ARM64.

### Languages
- The interface language is saved to the signed-in account (`UserSettings.language`, nullable) through the new `PUT /api/settings/language`, kept apart from `POST /api/settings` so a whole-settings save can never revert it. At sign-in the account's language wins; an account without one takes the browser's explicit choice. Languages detected from the browser or applied from the account are never written back.
- What's New is translated into German, French and Spanish from v1.36.0 on; older releases keep the server's English for those languages. `prepare-release-candidate.py` accepts optional `german`, `french` and `spanish` blocks with the same completeness checks as `dutch`.
- The German, French and Spanish tables were reviewed for consistent terminology, shorter labels and corrected meanings (80, 64 and 85 values). The Stats Discover-plays line is now one translatable sentence.

### Performance
- Non-English pages no longer serialize the whole translation table into the HTML (about 60 KB gzipped). `LanguageProvider` waits for the language's own immutable chunk before rendering, on the server and before hydration, so pages still appear in their language without an English flash.

### Database
- Migration `20261204180000_user_settings_language` adds the nullable `UserSettings.language` column. Older images ignore the column, but as always keep a cold `/data` backup before updating.

### Release tooling
- The image vulnerability summary lists HIGH/CRITICAL findings by source package. On the current image, 414 of the 526 come from the nine Debian FFmpeg 7.1 packages (46 advisories each).

### Release
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47405956927), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47408702666) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47408731496) succeeded with 516 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.37.0.

## OxygenGS fork v1.37.0 — released 2026-12-04

Kima Hub v1.37.0 renders the interface language on the server and detects it on a first visit. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.37.0` for native AMD64 and ARM64.

### Languages
- Without a saved choice, the first visit uses the browser's `Accept-Language` (q-values respected) when it names English, Dutch, German, French or Spanish; English otherwise.
- The root layout reads the `kima-hub-language` cookie or `Accept-Language`, renders `<html lang>` and the page in that language, and hands the table to `LanguageProvider`, so no English text flashes before the translation loads and hydration matches the server HTML.
- Explicit choices are mirrored into a first-party cookie (`SameSite=Lax`, one year); choices saved only in browser storage before this release are copied over on the next visit.

### Performance
- A non-English full page load carries its table inline (about 60 KB gzipped) instead of fetching a separate chunk; English pages are unchanged and client-side navigations do not resend it.

### Release
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47393035157), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47395667763) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47395711667) succeeded with 516 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.36.0.

## OxygenGS fork v1.36.0 — released 2026-12-04

Kima Hub v1.36.0 adds German, French and Spanish to the interface. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.36.0` for native AMD64 and ARM64.

### Languages
- The interface is available in German, French and Spanish alongside English and Dutch. Every UI key is covered; the new tables are machine-translated with the Dutch table as reference. German and Spanish use the informal form, French uses `vous`. What's New release notes stay in English for these languages.
- A language registry (`frontend/lib/i18n/locales.ts`) replaces the hard-coded English/Dutch pair. The pickers (top bar, mobile menu, Settings, onboarding, party guest page) and the command palette list every language by its own name; the party guest page detects German, French and Spanish browsers.
- Dates, numbers, relative times and the Stats weekdays, months and ordinals follow the chosen language.

### Performance
- Every language, Dutch included, is a separate chunk that loads only when someone picks it, so English pages download no translations (about 167 KB less than before). A saved choice starts loading before React mounts; until its table arrives the interface stays in English, never half-translated.

### Translations
- Sentences built from fragments around names and counts (user permissions, delete confirmation, login subtitle, release countdown, radio errors, Discover clear result and more) are single sentences with placeholders, so each language can order them itself. 33 fragment keys that are no longer used are removed.

### Release
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47353402826), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47356169513) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47356223286) succeeded with 516 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes, identical to v1.35.0.

## OxygenGS fork v1.35.0 — released 2026-12-04

Kima Hub v1.35.0 moves the all-in-one image to Debian 13. There are no Prisma migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.35.0` for native AMD64 and ARM64.

### Image
- Base image `python:3.11-slim-trixie` (Debian 13) with Node.js 24 and npm copied from `node:24-trixie-slim`. The analyzer keeps Python 3.11 and the validated NumPy 1.24.4 / SciPy 1.10.1 / pandas 2.0.3 pins; the Essentia, MusiCNN and CLAP build gates are unchanged.
- PostgreSQL stays at 16 (PGDG trixie suite), so existing `/data` clusters start unchanged.
- The base image's `setuptools` and `wheel` (CVE-2026-23949, CVE-2026-24049) are removed from the runtime image.

### Database
- Debian 13's glibc 2.41 sorts text differently from 2.36. Before migrations, the start script runs `REINDEX DATABASE` and `ALTER DATABASE … REFRESH COLLATION VERSION` for every database whose recorded collation version differs. Ordinary restarts skip it; a failure stops the start.

### Upgrade
- Keep a cold backup of the complete `/data` volume. The first start rebuilds text indexes once. Rolling back to v1.34.1 or older requires the pre-upgrade `/data` copy; see docs/safe-aio-updates.md.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47333656972), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47336230955) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47336279127) succeeded with 516 HIGH / 10 CRITICAL image findings on both AMD64 and ARM64 and no scanner-listed fixes (v1.34.1: 553/552 HIGH, 17 CRITICAL).

## OxygenGS fork v1.34.1 — released 2026-12-04

Kima Hub v1.34.1 is a polish release. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.34.1` for native AMD64 and ARM64.

### UI
- The shared `Button` uses the redesign tokens: `rounded-control`, hairline borders, the brand focus outline; `secondary` matches the Settings buttons and `primary` uses `bg-brand text-brand-ink`. It is covered by the brand-colour guard test.
- Remaining hard-coded English UI text is translated (Audiobooks title, onboarding, playlist import counters and selection, collection delete dialogs, not-found messages, activity panel, SpokenHero labels, Beta badge); 12 new EN/NL keys.

### Code quality
- Frontend lint warnings drop from 35 to 23 (0 errors): state that was reset in an effect after a prop or path change is now reset during render (Sidebar, TV layout, TV search, player swipe offset, page clamps), and unused variables are removed.

### Tests
- Backend tests for the music scanner, audio streaming and AcoustID use the single mapped `music-metadata` mock instead of duplicate virtual or automatic mocks, the pattern that made the cover-art test flaky.

### Security
- DOMPurify is updated from 3.4.17 to 3.5.0 for CVE-2026-144292 (HIGH), reported by the dependency scan of the release candidate.

### Upgrade
- Frontend, dependency and test changes only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47296294664), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47298283205) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47298314442) succeeded with 553 HIGH / 17 CRITICAL (AMD64) and 552 HIGH / 17 CRITICAL (ARM64) image findings and no scanner-listed fixes, identical to v1.34.0.

## OxygenGS fork v1.34.0 — released 2026-12-03

Kima Hub v1.34.0 completes the redesign across the remaining pages. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.34.0` for native AMD64 and ARM64.

### Pages
- Playlist detail, playlists, browse playlists, playlist import, mix, album, artist, library, Home, podcasts, audiobooks, Discover, Flow, Release Radar, stats, queue and DJ Studio, search and the Soulseek browser, downloads, devices, sync and onboarding use the surface, hairline, radius and Branding tokens; fields and buttons match Settings; hard-coded violet, green and blue accents are removed. Artwork scrims, chart and mood colours stay.
- `PageHeader` uses the Studio/Settings heading. Plain section headers keep the item count outside the heading's accessible name.

### Fixes
- TV layout: one helper decides the active tab for the highlight, initial focus and Back; detail pages map to their tab and Back no longer jumps to Home.
- About 110 inline Dutch/English strings moved to translation keys.
- The unused `MiniPlayer` component is removed.

### Tests
- Vitest now runs every unit test under `app/`, `components/` and `features/` as well (20 files, 106 tests that previously never ran).

### Upgrade
- Frontend-only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47187075631), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47189735946) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47189780474) succeeded with 553 HIGH / 17 CRITICAL (AMD64) and 552 HIGH / 17 CRITICAL (ARM64) image findings and no scanner-listed fixes, identical to v1.33.0.

## OxygenGS fork v1.33.0 — released 2026-12-03

Kima Hub v1.33.0 continues the redesign. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.33.0` for native AMD64 and ARM64.

### Appearance
- Settings > Appearance and Branding are one page: a live glow preview, glow strength, glow colour, glow effect, film grain, text capitalization and the Browse shortcut, followed by the administrator-only installation branding. The separate Branding navigation item is gone; `#branding` links resolve to Appearance.
- Glow colour: follow the cover (default), the accent colour, or a custom colour (seven presets or any colour).
- Glow effects: Soft (default), Spotlight, Aurora (two-tone, second hue rotated in OKLCH) and Wash. All are static gradient layers with no blur filter and no animation; film grain is a tiled SVG noise layer.
- Preferences are per browser and validated on read; unknown or corrupt values fall back to the defaults.
- New strings in English and Dutch.

### README
- New header, logo mark, social card and screenshots captured from the app against an invented demo library.

### Upgrade
- Frontend-only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47134711116), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47138720340) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47138794110) succeeded with 553 HIGH / 17 CRITICAL (AMD64) and 552 HIGH / 17 CRITICAL (ARM64) image findings and no scanner-listed fixes, identical to v1.32.0.

## OxygenGS fork v1.32.0 — released 2026-12-03

Kima Hub v1.32.0 continues the redesign. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.32.0` for native AMD64 and ARM64.

### Settings
- Studio-style header, an overview with one tile per group, a settings sidebar matching the main navigation (search, grouped rows, Branding-tinted active row) and a breadcrumb back to the overview.
- Every section is a card with consistent headings, hairline-separated rows and shared field, button, danger and status styles; switches share the Toggle track while staying native checkboxes.
- Phones get one section picker instead of a horizontally scrolling chip row; no horizontal overflow at 390 px or 1280 px.
- Settings always uses normal case. Inline Dutch/English strings in the settings chrome moved to translation keys.

### Navigation
- Library and Discover have a chevron button in the desktop sidebar and mobile drawer to show or hide their pages without navigating (`aria-expanded`/`aria-controls`, 44 px touch targets). The active area opens by default; choices persist per browser.

### Upgrade
- Frontend-only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47083881551), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47112647030) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47112683548) succeeded with 553 HIGH / 17 CRITICAL (AMD64) and 552 HIGH / 17 CRITICAL (ARM64) image findings and no scanner-listed fixes. Image contents are unchanged from v1.31.0; the 81 additional HIGH findings come from the updated vulnerability database and apply equally to v1.31.0. The CRITICAL list is unchanged.

## OxygenGS fork v1.31.0 — released 2026-12-03

Kima Hub v1.31.0 is a frontend redesign. There are no database migrations and no API changes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.31.0` for native AMD64 and ARM64.

### Design system
- New surface, border, radius and brand-tint tokens with matching Tailwind utilities and shared primitives (Surface, Chip, IconButton, Toggle, AmbientGlow).
- Every accent is derived from the Branding accent color at runtime; a guard test rejects hard-coded accent colors outside the Branding defaults.

### Navigation
- Sidebar and mobile tab bar reduced to Home, Library, Discover and Studio, with playlists and settings in the sidebar.
- Command palette (⌘K / Ctrl+K or /) for music search and actions, with keyboard navigation and a search fallback.

### Studio
- New `/studio` area with Sound Lab, transitions (Auto DJ), DJ Studio and Party mode tiles; the queue page links to it.

### Player
- Floating desktop dock with Sound Lab popover, Auto DJ toggle, Party mode status, queue and devices.
- Now Playing with faint album-art glow and accessible Queue / Lyrics / Sound / DJ tabs, including a next-transition label.
- Mobile: smaller floating mini player above the tab bar, and Now Playing chips that open the same panels in a sheet.

### Upgrade
- Frontend-only. Preserve the complete `/data` volume and media mounts as usual before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46969232388), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47054431372) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47054486613) succeeded with 472 HIGH / 17 CRITICAL (AMD64) and 471 HIGH / 17 CRITICAL (ARM64) image findings and no scanner-listed fixes: one HIGH more than v1.30.0 from a newly published advisory, with unchanged dependencies and the same CRITICAL list.
- CI: backend tests now close each test file's database pool (fixes intermittent "too many clients" failures), and the app shell uses `overflow: clip` so off-screen panels can no longer shift the page sideways.

## OxygenGS fork v1.30.0 — released 2026-12-02

Kima Hub v1.30.0 is a quality release driven by measured audits of the frontend, backend and codebase. No checks were removed. The stable image is `ghcr.io/oxygengs/kima-hub:v1.30.0` for native AMD64 and ARM64.

### Security
- Cover-art proxy, cover colors, audiobook covers, stored artwork downloads and podcast feeds/streams/downloads now validate every redirect hop against private and special-purpose ranges, with deadlines and byte caps (covers 15 MB, feeds 20 MB). Tests use a real redirecting stub server.
- `requireAdmin` now guards Soulseek connect/disconnect, `POST /enrichment/artist|album/:id`, Audiobookshelf sync, image-backfill status and scan status.
- Dependencies: Next.js 16.4.2 → 16.4.6 (four moderate advisories); test tooling (happy-dom, vite via vitest, ws, handlebars via ts-jest) updated so no HIGH/CRITICAL advisories remain in either lockfile.

### Playback and frontend performance (measured)
- The playback position lives in its own store: consumers that only read play state, and the whole controls context, no longer re-render on each time update (40 ticks: 40 → 0 re-renders); media-session position is set only on discrete changes.
- The queue page is virtualized (3,000 items: ~740 ms → ~3 ms per render in tests).
- Album/artist handlers keep stable identities; unchanged auth/feature refreshes no longer re-render the app.
- First Load JS is about 28 KB (gzip) smaller on every route (median 367 → 339 KB; `/vibe` 412 → 345 KB): the English catalog is type-only and only 16 real rewrites ship, release notes and the What's new window load on demand, and the Vibe panel is lazy.
- Kima Connect sends one heartbeat with handoff status instead of three requests, and slows to 25 s in hidden tabs while SSE stays connected (~25.7 → ~8.6 requests/min visible, ~2.4 hidden).
- Playback-state sync compares only server timestamps (clock-skew bug fixed), rejects stale writes with 409 and merges, supports `?since=`/ETag polling and compact saves (10,000-track queue: ~3.1 MB per poll → 57 B). Old clients keep the full responses.

### Backend performance (measured on 80k tracks, 200k plays)
- Narrow track selects drop `acoustidFingerprint`, `filePath` and pipeline columns from list/detail payloads (e.g. `/library/tracks?limit=100` 485 → 199 KB).
- Playlist detail no longer sends items twice (`mergedItems` removed; 1,000 tracks 10.65 MB / 281 ms → 2.15 MB / 118 ms).
- Postgres JIT disabled for the Kima database (migration with role fallback); `/library/genres` pre-aggregated and cached (402 → 73 ms, 3 ms cached); owned-album filter uses `EXISTS`; new indexes `Album(location, lastSynced DESC)` and `OwnedAlbum(rgMbid)`.
- Stats walk plays once per request and cache the heavy sections for 5 minutes keyed by play count and latest play (≈2.5 s → ≈0.6–1 s first view, ≈0.2 s repeat).
- OpenSubsonic: password checks share one bcrypt compare and a short-lived in-memory verified-credential cache (ping 85 → 3 ms); concurrent correct requests no longer trip the guess limiter; `getPlaylists`, `getPlaylist` and `getStarred2` are aggregated, access-checked first and narrowed.
- Web playlist cover candidates use one LATERAL query (47 → 18 ms).

### Fixes
- Metadata editor sends only changed fields; blank overrides become null (migration normalizes existing blanks); a non-empty user genre list replaces enriched genres; one override-or-canonical helper is used across web, OpenSubsonic, sharing, party and smart playlists.
- Cover pipeline: resized variants rebuild when the original changes; missing-cover recovery finds `albums/` covers; covers are served with their real content type; Artwork Studio files are cached for a day.
- Dialogs portal to the document body and page entrance animations no longer leave a transform behind.
- More Dutch translations, touch access to the mix page queue button, a labelled Save as Playlist button, and a self-clearing pending-download indicator.

### Compatibility
- Removed from responses: `mergedItems` on web playlist detail (use `items` + `pendingTracks`, ordered by `rank`), and `acoustidFingerprint`/`filePath`/raw analysis columns on web track lists. OpenSubsonic responses are unchanged.

### Upgrade
- Three additive or data-normalizing migrations (blank metadata overrides to null, JIT off, two indexes). Preserve the complete `/data` volume and media mounts, and verify a cold backup and independent restore before updating.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46931157194), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46932912426) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46932934748) succeeded with the same 471 HIGH / 17 CRITICAL (AMD64) and 470 HIGH / 17 CRITICAL (ARM64) image findings as v1.29.1 and zero scanner-listed fixes.

## OxygenGS fork v1.29.1 — released 2026-12-02

Kima Hub v1.29.1 fixes the edit and artwork controls on artist and album pages. The stable image is `ghcr.io/oxygengs/kima-hub:v1.29.1` for native AMD64 and ARM64.

### Fixes
- The metadata edit and Artwork Studio buttons beside artist and album titles used a `group-hover` reveal inside a hero without a `group` ancestor, so they stayed invisible (only their tooltip showed) and were unreachable on touch screens. They are now always visible for administrators, with a 40 px touch target and a focus ring. Regression tests cover both triggers.

- The Edit metadata and Artwork Studio dialogs are portalled to the document body. The page wrapper animates with a transform, which made their `fixed` overlay resolve against it, so later page sections painted over the dialogs.
- The metadata image URL field no longer shows internal `native:` stored-image ids. It starts empty with a hint to use Artwork Studio, and an unchanged empty field never alters the stored image.

### Upgrade
- No database migration, new service, port or mount. Keep your existing `/data` volume and media mounts, and keep a verified backup as usual.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46901037497), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46904296243) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46904365770) succeeded with the same 471 HIGH / 17 CRITICAL (AMD64) and 470 HIGH / 17 CRITICAL (ARM64) findings as v1.29.0 and zero scanner-listed fixes.

## OxygenGS fork v1.29.0 — released 2026-12-02

Kima Hub v1.29.0 adds five new capabilities and several fixes. The stable image is `ghcr.io/oxygengs/kima-hub:v1.29.0` for native AMD64 and ARM64.

### Auto DJ and volume
- **Auto (DJ) crossfades** (desktop Sound Lab): `POST /api/vibe/dj/auto-transition` plans each transition from the stored DJ cue profile. Fade length follows how the outro decays (2–8 s; abrupt endings 2 s), trailing and leading silence is skipped (1 s resolution, capped), and valid beat timing is used when no silence is skipped. Failures fall back to a regular 4 s crossfade. Tempo and pitch are never changed.
- **Volume leveling** (opt-in, per device): lowers loud tracks toward −16 LUFS (at most 12 dB) using the analyzer's EBU R128 estimate, which is measured on the last ≤90 s of each file. It never boosts. Not available on iOS, where element volume is read-only. New endpoint `GET /api/library/tracks/loudness`.

### Artwork Studio
- Administrators can upload and crop artist and album images, choose from candidates (embedded pictures, folder images, Cover Art Archive, Fanart.tv, Deezer, Wikidata) or reset to automatic. Images are re-encoded (JPEG, metadata stripped) to new files under the covers directory; music files are never modified.
- Remote candidates are fetched server-side only, with redirect-by-redirect SSRF checks, size and time limits. `validateUrlForFetch` now checks every resolved address and blocks IPv6 ULA/link-local, 100.64/10 and related ranges.
- Fixes: album lists/details, Subsonic artist art, caches and share links now use the admin-chosen image; metadata reset routes require admin; metadata image URLs are validated.

### Smart playlists
- Rule-based playlists (genre, BPM, key, energy, danceability, valence, mood, year, duration, liked, play count, last played, added to library) with match-all/any, limit and sort. Items are materialized so detail pages, sharing and OpenSubsonic keep working; manual edits return 409 until converted to a regular playlist. Refreshes on create/edit, on request, after library scans and daily. Additive migration `20261202120000_smart_playlists`.

### Party mode
- Hosts start an expiring party and share a QR link. Guests without an account search playable library tracks and request songs; hosts accept or decline (or auto-accept), and accepted songs are added after the current track in the host's browser. Tokens are stored only as SHA-256 hashes; guest cookies, per-guest, per-address and per-party limits apply; guest responses use explicit allow-lists. Additive migration `20261202130000_party_mode`.

### Other
- The Flow page badge no longer shows an internal codename; workflows lost duplicate jobs (no checks removed).

### Upgrade
- Two additive migrations (smart playlist columns, party tables). Preserve the existing complete `/data` volume and media mounts and verify a cold backup and independent restore before updating. Rollback uses the pre-upgrade data copy.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46883739338), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46885924865) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46885959196) succeeded. The preflight recorded 471 HIGH / 17 CRITICAL (AMD64) and 470 HIGH / 17 CRITICAL (ARM64), identical to v1.28.2, with zero scanner-listed fixes.

## OxygenGS fork v1.28.2 — released 2026-12-02

Kima Hub v1.28.2 is a security update for the audio analyzer. The stable image is `ghcr.io/oxygengs/kima-hub:v1.28.2` for native AMD64 and ARM64.

### Security
- Every Python BullMQ release pins python-semver 3.1.0, which is affected by CVE-2026-140095 (super-quadratic ReDoS in version parsing, fixed in 3.1.3). The AIO and standalone CLAP images now install semver 3.1.3 after BullMQ, assert the version at build time, and the real-Redis BullMQ Worker integration test verifies the override. The analyzer only parses the version string of Kima's own loopback Redis, so external exposure was low.

### Continuous integration
- Pull-request image builds, the fresh-install smoke and Playwright setup now run in parallel, a main-branch workflow keeps the Docker build cache warm, and the AMD64 job is split into a browser smoke and an upgrade/rollback/scan job. No check was removed.

### Upgrade
- No database migration, new service, port or mount. Keep your existing `/data` volume and media mounts, and keep a verified backup as usual.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46863212515), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46865534137) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46865774277) succeeded. The preflight recorded 471 HIGH / 17 CRITICAL (AMD64) and 470 HIGH / 17 CRITICAL (ARM64), one HIGH fewer than v1.28.1 per architecture, with zero scanner-listed fixes.

## OxygenGS fork v1.28.1 — released 2026-12-02

Kima Hub v1.28.1 fixes Release Radar album requests and documents a review of a new FFmpeg advisory. The stable image is `ghcr.io/oxygengs/kima-hub:v1.28.1` for native AMD64 and ARM64.

### Fixes
- Release Radar sends the artist and album title shown on each card with `POST /releases/download/:albumMbid`. The endpoint has required both fields since v1.19, so radar requests previously failed with "artistName and albumTitle are required to download a release". A frontend regression test covers the request shape.

### Security review
- CVE-2026-135736 affects FFmpeg's `deband` video filter when it receives `sendcmd` or `zmq` commands. Kima's streaming transcode, waveform decoder and audio analyzer use fixed audio-only arguments without filtergraphs or remote filter commands. The Debian FFmpeg package is unchanged until a fixed version is available; see [image security](docs/image-security.md).

### Upgrade
- No database migration, new service, port or mount. Keep your existing `/data` volume and media mounts, and keep a verified backup as usual.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46765051805), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46767937244) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46767989964) succeeded. The preflight recorded the same 472 HIGH / 17 CRITICAL (AMD64) and 471 HIGH / 17 CRITICAL (ARM64) findings as v1.28.0, with zero scanner-listed fixes.

## OxygenGS fork v1.28.0 — released 2026-12-01

Kima Hub v1.28.0 combines Playlist Studio, DJ Studio and Sound Lab in one update. The stable image is `ghcr.io/oxygengs/kima-hub:v1.28.0` for native AMD64 and ARM64.

### Playlist Studio
- Duplicate readable playlists into independent private copies, preserving the order of locally playable tracks and reporting skipped entries.
- Upload JPEG, PNG or WebP as a bounded, metadata-stripped square cover, or reset to the automatic album-art mosaic. Private artwork follows the playlist's reader permissions.
- Search, filter and sort the full accessible collection, including hidden playlists, using server-side pagination. Keep the legacy playlist response shape and enforce ownership and visibility at the database read boundary.

### DJ Studio and measured transitions
- Prepare a set of up to 60 selected local tracks from the queue with tempo, key compatibility and smooth/build/cooldown energy profiles. Preview before explicitly replacing the queue.
- Store optional measured intro/outro beat positions and per-second RMS signal levels in a separate cue profile. Missing, stale or uncertain measurements are not invented. Existing files are not forcibly reanalyzed.
- Inspect actual measured cue strips and overlap suggestions. Enable optional foreground desktop crossfades of 2/4/6/8 seconds with guarded dual-deck handoff, master volume and mute preservation.
- Optional beat-guided timing adjusts overlap by up to 750 ms around the selected duration, within 2–8 seconds. Missing cues, browser delay or drift use ordinary playback. No pitch shifting, sample-accurate beat lock, tempo matching or phrase alignment.

### Sound Lab
- Experimental desktop Web Audio processing: three EQ bands, Flat/Bass/Voice/Warm/Custom profiles, conservative positive-gain headroom, optional night compression, live output signal meter and dry bypass.
- Controls are available in Queue and Settings > Playback in English and Dutch. Profiles stay on the device; DSP and crossfades require explicit activation per browser session. Reload restores the original native route. Mobile playback and third-party clients do not use the new audio chain.

### Upgrade and validation
- Two additive Prisma tables store custom playlist covers and measured DJ cue profiles. Preserve the existing complete /data volume, music and download mounts, accounts and integration configuration. Verify an independent cold backup and restore before updating. Rollback uses the pre-upgrade data copy, never an old image over migrated data.
- Analysis adds a bounded optional intro read and local rhythm measurement; synthetic native timing checks record its cost. These measurements do not establish whole-library speed or a general application performance improvement.
- Development tooling: the lockfiles resolve cross-spawn 7.1.2 to address CVE-2026-137199 (command injection on Windows when spawning batch files). This is a build/test dependency fix within the existing major version; it does not resolve the unfixed findings in the published image.
- FFmpeg test provisioning uses verified test binaries; no production dependency upgrade is implied. Tests cover permissions, playlist operations, measured cue freshness, audio lifecycle and native builds.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46746301939), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46749557028) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46749715826) succeeded. The preflight recorded 472 HIGH / 17 CRITICAL findings on AMD64 and 471 HIGH / 17 CRITICAL on ARM64, with zero scanner-listed fixes. The increase from v1.27.0 comes from new advisories against unchanged Debian packages, mainly CVE-2026-135736 in FFmpeg 5.1.9. The findings remain unresolved; see [image security](docs/image-security.md).
- Publication does not automatically upgrade running deployments or promote `:latest`.

## OxygenGS fork v1.27.0 — released 2026-11-24

Kima Hub v1.27.0 brings personal display preferences, audiobook playback speed, safer Redis diagnostics, OpenSubsonic direct-play compatibility and preservation of existing artist biographies. The stable image is `ghcr.io/oxygengs/kima-hub:v1.27.0` for native AMD64 and ARM64.

### Personal settings and audiobook playback
- PR #271 adds Settings → Appearance for browser-local original capitalization and optional Browse shortcut visibility. The default lowercase appearance and all music metadata, routes and permissions remain unchanged.
- PR #272 adds 0.75x–2x audiobook-only speed in the book page, desktop dock and mobile player. The preference survives chapter changes and audio element rebuilds; music and podcasts remain at 1x.

### Reliability and client compatibility
- PR #273 reports Redis AOF startup problems with bounded read-only diagnostics after disk exhaustion. It never repairs, truncates, deletes or flushes user data automatically. Recovery guidance requires a verified cold full-/data backup and explicit operator review.
- PR #275 normalizes audio MIME/codec names for OpenSubsonic getTranscodeDecision, improving direct-play reporting without changing stream or download endpoints or touching media files.
- Artist biography preservation keeps existing summaries when Wikidata has no replacement or MusicBrainz is temporarily unavailable, rather than writing null during startup enrichment. Verified incorrect artist identities can still have their mismatched metadata cleared.

### Safe upgrade and release verification
- No new Prisma migration, service port, external dependency or required media mount is added by these changes. Retain existing Compose/Dockge identity, persistent /data, /music, /downloads and integration credentials; upgrades from before v1.26.0 must also account for the previous Music DNA database migration.
- The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/45379839167), [explicit stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/45384258511) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/45384297510) succeeded. The preflight recorded 391 HIGH / 8 CRITICAL findings on AMD64 and 390 HIGH / 8 CRITICAL on ARM64, with zero scanner-listed fixes. The findings remain unresolved; see [image security](docs/image-security.md).
- Publication does not automatically upgrade running deployments or promote `:latest`. Playlist Studio is a separate future update.

## OxygenGS fork v1.26.0 — released 2026-11-18

Kima Hub v1.26.0 adds guided local-library Flow mixes, private listening feedback, opt-in artist and album discovery, and administrator-only duplicate-recording evidence. The published stable image is `ghcr.io/oxygengs/kima-hub:v1.26.0` for native AMD64 and ARM64.

### Kima Flow and safe continuation
- PR #263 adds a guided, explainable, local-library-only Flow experience over the existing Vibe matching engine. The original advanced 3D Vibe view remains available; preparing a preview does not start playback.
- PR #264 extends a user-started Flow queue in the originating open browser, without replacing the currently playing song. Owner/session and manual-edit guards prevent stale refills; it stops cleanly when the eligible local library is exhausted.

### Music DNA and opt-in discovery
- PR #265 introduces private, reversible More like this / Less like this signals per track and Kima account. It adds one additive NovaFlowFeedback Prisma migration: upgrades require a complete, separately restorable cold backup of /data including the embedded database and secrets.
- PR #266 adds user-requested Discovery Radar for related artists absent from the playable local library. External matching sources are contacted only after an explicit click; there is no automatic acquisition or playback modification.
- PR #268 adds a separately clicked, bounded MusicBrainz Album Spotlight sample for identified artists. The preview shows source-backed album and EP entries, not inferred streaming availability, and navigates to existing album pages for separate user actions.

### Read-only library evidence
- PR #267 adds the admin-only Library Guardian potential-duplicate-recordings report. It uses existing indexed MusicBrainz IDs and conservative duration/acoustic evidence. Matching fingerprints do not prove byte-identical files; no automatic deletion, moving, retagging, repair or other mutation occurs.

### Upgrade safety and release verification
- Preserve existing Compose/Dockge project identity, /data volume, /music and /downloads mounts, accounts, integrations, Lidarr/Soulseek and OpenSubsonic clients. Do not run an old image against a newly migrated database; restore a verified pre-upgrade snapshot into an independent volume for rollback.
- Feature PRs #263–#268 and release-metadata PR #269 passed source, language, security, database upgrade/restore and native build checks. The exact-main [v1.26.0 native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/44255014369), [explicit stable release approval](https://github.com/OxygenGS/kima-hub/actions/runs/44257548201) and [multi-architecture Docker publisher](https://github.com/OxygenGS/kima-hub/actions/runs/44257591587) succeeded. Publication did not update existing live installations automatically.
- The native v1.26.0 scans reported **393 HIGH / 8 CRITICAL** (AMD64) and **392 HIGH / 8 CRITICAL** (ARM64), with no scanner-listed patched version. Publication approval does not establish that these issues are safe or unreachable. See [image-security evidence](docs/image-security.md).

## OxygenGS fork v1.25.0 — released 2026-11-16

The published [v1.25.0 release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.25.0) introduces **Kima Connect** to the independent OxygenGS fork. The stable Docker image is `ghcr.io/oxygengs/kima-hub:v1.25.0` on native AMD64 and ARM64; the `:latest` alias is not automatically promoted.

### Kima Connect: devices, handoff and remote controls
- PR #255: discover up to 12 short-lived authenticated Kima browser tabs per account and offer Pause, Previous and Next to another active browser.
- PR #257: offer up to 50 local-library track IDs, queue position and approximate seek point to another Kima browser; the receiver must explicitly choose **Play here**. The source is paused only after receiver playback confirmation and a matching source track/position check.
- PR #258: show honest, bounded command statuses (queued, handled, ignored, unconfirmed). A browser handling a command does not prove that audio is audible.
- PR #259: reuse the authenticated SSE event stream for best-effort device wake notifications, with the seven-second Redis heartbeat as fallback.
- PR #260: accelerate source acknowledgement on verified receiver playback; recover safely from failed Redis writes and retry cleanup of short-lived handoff pointers.
- The new controls are for signed-in Kima browsers under the **same account**, not third-party OpenSubsonic players or arbitrary speakers. There is no remote autoplay, synchronized multiroom or guaranteed gapless handoff.

### Compatibility and safe upgrade
- Keep Settings Studio 2.0, Lidarr, Soulseek, OpenSubsonic app-key integrations, music/library data, playlists, existing accounts and media mounts. No new ports, required external services or database migrations were added for Kima Connect.
- [Release-candidate source CI](https://github.com/OxygenGS/kima-hub/pull/261) passed, followed by the [exact-main native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43942681293), [explicit stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/43945776519) and [Docker image publication](https://github.com/OxygenGS/kima-hub/actions/runs/43945829307).
- The preflight recorded **393 HIGH / 8 CRITICAL** on AMD64 and **392 HIGH / 8 CRITICAL** on ARM64, with no scanner-listed fixed package version. Publishing the image does not establish that the findings are safe or unreachable; see [image security](docs/image-security.md).
- Before updating a running installation, verify a separately restorable **cold backup of the full `/data` volume** and preserve the existing Compose identity and `/music` and `/downloads` mounts. An older container version might not support a migrated database; a rollback may require restoring the original data backup.
- Publishing v1.25.0 does **not** upgrade running deployments automatically. Existing installations change only when their operator updates the pinned image.

## OxygenGS fork v1.24.1 — released 2026-11-14

A targeted maintenance release for the OxygenGS fork after user-reported EACCES failures in old Singles folders blocked new Lidarr music. The fork remains independently configurable. The published v1.24.1 image is now the stable default for new installations; existing deployments must explicitly review and apply any upgrade.

### Partial scans without losing existing music
- PR #252: treat EACCES/EPERM on nested real music directories as a documented partial scan. Continue indexing files in readable branches; never silently discard the failure.
- Do not treat tracks in an unreadable subtree as missing: preserve track records, playlists, play history, artist/album associations and the existing missing flag.
- Keep an unreadable library root or unexpected filesystem I/O errors fatal to avoid falsely treating inaccessible storage as deleted.
- Update manual scan notifications to report a warning and identify a blocked directory rather than displaying an unqualified success.
- Add regression coverage for inaccessible folders, fatal root and EIO errors, and fresh music appearing elsewhere while an existing library subtree remains inaccessible.

### Retire obsolete integration hooks
- PR #253: remove the discontinued Downtify-specific scanqueue request field, job ID branch and obsolete tests. Supported full-library, Lidarr, Soulseek, album and discovery scans remain unchanged.
- Preserve historical Prisma migration files and tables rather than destructively rewriting existing database migration history. Do not remove, move or chmod any user music.

### Documentation and build workflow cleanup
- PR #251: refresh the public README, installation examples, changelog, security report and versioned Compose defaults for the published v1.24.0 baseline.
- Retire four redundant, manual or duplicate GitHub Actions definitions while keeping mandatory source tests, security checks, native AMD64/ARM64 image builds and explicit stable-release approval.
- The individual changes passed source/compatibility/security/native AIO checks. The exact-main [native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43631175191) passed on commit `94999192731eda338c6eb9c154982a6f1a9c8b68`; [explicit security-reviewed publication](https://github.com/OxygenGS/kima-hub/actions/runs/43634518503) and [native Docker publishing](https://github.com/OxygenGS/kima-hub/actions/runs/43634534788) succeeded. No running installation was changed by publication.

### Safe installation and remaining risks
- No new database migration, external service, download protocol, storage mount or media operation is introduced by this patch.
- A scanner warning means some media is inaccessible; correct the actual host and container permissions to index those files. The patch does not change or bypass permissions.
- Keep the existing Compose project identity and music/download mounts. Create and verify a restorable cold backup of the complete /data volume before any live upgrade.
- The v1.24.1 native scan still reports 331 HIGH and 8 CRITICAL advisories on AMD64, and 330 HIGH and 8 CRITICAL on ARM64, without scanner-listed fixes. A green build does not mean zero vulnerabilities. Review [current image-security evidence](docs/image-security.md) before deployment.

## OxygenGS fork v1.24.0 — released 2026-11-13

This source update improves artist artwork and artist-page responsiveness while keeping the OxygenGS fork independently configurable. It retains Settings Studio 2.0, Dutch/English UI, the existing Lidarr/Soulseek workflows and modern OpenSubsonic authentication.

### Better artist artwork and manual recovery
- PR #244: search up to 25 Deezer artist candidates; require verified artist-name matches, prefer a valid high-quality photo and refresh stale negative caches on an explicit administrator recovery request.
- Preserve existing local artwork, hand-picked photos and conditional updates rather than overwriting user choices or changing existing media files.

### Less duplicate work on artist pages
- PR #245: reuse the albums already fetched for playable tracks and popular-track response data, removing redundant per-track album joins.
- PR #246: reuse stored artist portraits without another artist-row lookup and normalize accented or ampersand artist names when matching similar artists to the local library.
- These are query and rendering improvements; no measured universal page-load speedup is claimed.

### Consistent covers and reliable navigation
- PR #247: keep user-selected album covers across the quick overview, full artist detail, popular tracks and local-play-count fallback.
- PR #248: determine local-library versus external-discovery source from the successful API response, rather than inferring it from dashed or undashed IDs.
- PR #249: update visible album cards when enriched artwork becomes available and prevent late lazy-cover requests from replacing newer supplied images.

### Verification and safe upgrades
- The individual PRs passed source CI, native AIO build checks, security scans and relevant Dutch/English UI verification before merge. New regression tests cover artwork precedence, image refresh, source classification, artist-data contracts and local library matching.
- No database migration, new dependency, new Docker volume, automatic media move, new storage mount, or live deployment is introduced. Existing accounts, music, settings and library data remain unchanged by preparing the source release.
- The exact-main [native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43513883835), [explicit release approval](https://github.com/OxygenGS/kima-hub/actions/runs/43517341212) and [multi-architecture publisher](https://github.com/OxygenGS/kima-hub/actions/runs/43517365837) succeeded for v1.24.0. The image still has 327/326 HIGH and 8 CRITICAL preflight findings, with no scanner-listed fixed versions. See [image security](docs/image-security.md). Back up and independently verify restoration of `/data` before any live update.

## OxygenGS fork v1.23.0 — released 2026-11-13

This release integrates the stable upstream Kima 1.12.3 and 1.12.4 improvements into OxygenGS without replacing the fork, its Settings Studio 2.0, EN/NL locale, custom branding, modern OpenSubsonic app-key support, library performance improvements or its Lidarr/Soulseek features.

### Security, accounts and external links
- Preserve encrypted credentials that temporarily cannot be decrypted; add separate per-username failed-login limits for web and Subsonic requests.
- Require owner approval for device pairing; tighten public share responses to an allowlist of fields.
- Validate imported music URLs and downloader extractors; reject obsolete Bandcamp imports.
- Keep slskd finished-file access inside its configured downloads directory, and repair Lidarr webhook secrets without accepting unsigned callbacks.

### Library, queue and listening
- Follow and deduplicate symlinks within the music root; deliberately block targets outside that root to retain OxygenGS stream and deletion safeguards.
- Extend safe deletion to Discover Weekly's Lidarr/file cleanup and handle missing audio files without internal server errors.
- Preserve cleared queues across reloads and devices, avoid stale playback echo, and persist audiobook progress resets.
- Add daily playback counts to the opt-in public library export (feed version 2).

### Verification and upgrades
- Upstream integration PR #241 passed source, UI, Dutch/English browser, backend, database upgrade/restore, real browser security E2E and native AMD64/ARM64 AIO build checks.
- No Prisma migration or Docker media mount change is introduced by this update. Existing accounts, music and historical migration records remain in place; retired Downtify code remains absent.
- Do not deploy this release candidate without a verified restorable /data backup. A separate exact-source release preflight and explicit review of unresolved image vulnerabilities are required before a stable tag or container image can be published.

## OxygenGS fork v1.22.0 — released 2026-11-13

Settings Studio replaces Kima's old sprawling Settings page with a focused, responsive configuration experience that matches the OxygenGS fork's dark theme and amber accent color.

### Redesigned settings
- Introduce a five-category overview with personal, appearance, downloads/services, music library and administration cards, plus a persistent searchable navigation sidebar on desktop.
- Provide responsive mobile category shortcuts and grouped section selection; remove a dead Integrations navigation target.
- Show one focused settings panel at a time while keeping all underlying forms mounted so unsaved state survives panel switching.
- Use consistent themed section cards, accessible inputs, toggles, selections and larger interactive targets, with mobile-width service connection fields.
- Preserve the existing Settings APIs, user/admin permissions, two-factor authentication, Lidarr, Soulseek, artwork management, user management and library maintenance.

### Verification and safe updates
- Settings UI PR #237 passed frontend and backend tests, English/Dutch browser checks, fork compatibility and security workflow checks.
- No new database migrations, media moves, deleted files, or automatic host changes.
- The [exact-main native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43379684353), [explicit security approval](https://github.com/OxygenGS/kima-hub/actions/runs/43391025604) and [stable multi-architecture publisher](https://github.com/OxygenGS/kima-hub/actions/runs/43391050043) all succeeded for v1.22.0. Residual HIGH/CRITICAL advisories remain in [image security](docs/image-security.md). Before upgrading an existing installation, independently verify a complete `/data` backup and preserve its `/music` mount and Compose identity.

## OxygenGS fork v1.21.0 — released 2026-11-12

This release retires the experimental Downtify integration after post-upgrade setup and storage verification proved unreliable across container identities. The application once again focuses on stable, independently configurable Kima, Lidarr and Soulseek workflows.

### Retired connector and native importer
- Remove the Downtify Settings panel, device pairing, remote job queue, submission controls, native importer worker, staging probe, dedicated API routes and obsolete adapter modules.
- Remove importer-specific Compose staging overrides and runtime bootstrapping without changing existing Docker bind mounts on any host.
- Keep the Download Manager for authenticated Kima jobs, including Soulseek and Lidarr history.

### Media and data continuity
- Do not delete, move or re-tag any previously indexed track. The normal music scanner continues to recognize existing library files.
- Preserve retired database tables, historical migration files and receipts to avoid destructive schema changes and to support updates from previously released versions.
- Preserve ordinary Lidarr, Soulseek, artwork and OpenSubsonic capabilities; externally deployed Downtify services must be managed independently.

### Verification and upgrade discipline
- Removal PR #234 passed source tests, frontend and backend typechecking, production non-root guards, AIO builds on AMD64 and ARM64, security checks and the disposable-database upgrade/restore rehearsal.
- [Native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43303576669), [security-reviewed approval](https://github.com/OxygenGS/kima-hub/actions/runs/43306060604), and [stable Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/43306092748) succeeded for v1.21.0. Residual HIGH/CRITICAL advisories remain in [image security](docs/image-security.md). Before any live upgrade, verify `/data` backup restoration and preserve the correct `/music` mount.

## OxygenGS fork v1.20.0 — released 2026-11-12

Kima Hub v1.20.0 introduces an optional first-party native Downtify single-track importer with separate Kima-only and Lidarr-managed library ownership. A real pre-release canary confirmed correct artist and album association, final physical file SHA-256, successful Kima indexing and playback in both Lidarr and Kima. This proves one end-to-end flow, not that every host mount or external service is configured correctly.

### Native Downtify automatic import
- Automatically discover only new, owner-bound completed single tracks after a safe activation baseline; keep historical downloads out of scope.
- Verify remote server/account, exact Spotify ID, original metadata/tags, full audio decode, size and SHA-256 before any publication. Never silently replay uncertain work.
- Provide an explicit administrator switch and meaningful English and Dutch import-status counters. Existing Kima-only behavior remains available without Lidarr.

### Optional Lidarr-managed handoff
- Stage approved originals in a separate shared downloads directory. Prove the real shared staging mapping and keep /music ownership under Lidarr.
- Preview one unique MusicBrainz artist, album, edition and track. Permit the advisory Has missing tracks rejection solely for a valid single-track import. Do not guess an artist, overwrite tracks or initiate a music search.
- Submit exactly one durable, non-replayed ManualImport copy command. Lidarr alone determines final filename and folders, whether Artist/Track or Artist/Album/Track.
- Confirm the registered Lidarr TrackFile, exact identity, duration, size and complete final SHA-256 before requesting Kima's independent scanner receipt. A completed command with result unknown is accepted only after these full file checks.

### Storage safety and compatibility
- Only fully verified Lidarr staging files become readable across container users; verification-stage temporary audio stays private.
- Keep strict no-overwrite, non-symlink, disjoint mount and on-volume identity checks. An outage, ambiguous match or uncertain remote POST does not cause a blind retry.
- Preserve previously imported Kima recordings and ledger state. No existing files are bulk moved, retagged or deleted. Artist creation requires explicit opt-in and remains unmonitored without automatic search.

### Upgrades and release validation
- Add forward-only PostgreSQL migrations for native-import discovery and optional Lidarr handoff, without altering existing /music or /data mounts.
- Upgrade only after a full independent /data backup and verified restore. A Docker-image downgrade cannot reverse schema migrations.
- Validate source CI, old-database upgrade/restore, EN/NL UI, native AMD64 and ARM64 image builds, vulnerability/secret scans and an exact-main native preflight before stable publication. The tested pre-release canary does not replace host-specific installation checks; no :latest alias or running host is modified by the source release.

## OxygenGS fork v1.19.0 — released 2026-11-07

Published [v1.19.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.19.0) adds administrator-managed Downtify integration settings to the OxygenGS fork. Existing music imports, DAS mounts and external Importer v5 remain unchanged. Publishing a new image does not automatically upgrade any installation.

### Downtify pairing and configuration
- PR #210: add Settings > Integrations > Downtify for administrators, with connection testing and explicit account pairing using a device token. Preserve English and Dutch user-facing copy.
- Verify the public Downtify API v1 identity before sending a token, pin the remote server and numeric user identity, and store the device token encrypted at rest using Kima's existing settings encryption key. Redact secrets, private identifiers and upstream error payloads from all admin API responses.
- Add four independent, default-OFF controls: owner-scoped queue viewing, saving Spotify track requests, confirmed manual single-track dispatch and manual remote-job reconciliation. Each re-pair resets every switch to OFF.

### Existing Docker and music importer boundaries
- Existing Docker-managed Downtify connections or tokens take priority until explicitly migrated; new DB configuration is projected only per request and never rewrites process.env, Compose files or mounts.
- Source, staging-file, full-audio, metadata and import verification switches remain OFF in DB mode. A separately reviewed read-only staging mount and safe single-writer handoff are required before enabling those stages.
- No automatic track retry, album or playlist dispatch, file move, copy, delete, retag, SSD-to-DAS transfer, Kima scanner receipt or Importer v5 takeover is introduced.

### Data safety and release gate
- Add one forward-only, default-OFF DowntifyIntegration PostgreSQL migration. Before any production upgrade, back up all persistent /data and independently verify a restore; image downgrade alone is not a database rollback.
- PR security, database upgrade/restore, EN/NL browser tests and full-stack AIO checks passed. Exact-source native [AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/42394711879), [stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/42397547487) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/42397561696) completed successfully. Residual image advisories remain documented in [image security](docs/image-security.md).
- The published image is `ghcr.io/oxygengs/kima-hub:v1.19.0` for AMD64 and ARM64. It does **not** change a running Proxmox installation or Importer v5. Keep a tested complete `/data` backup and independent rollback procedure before deployment.

## OxygenGS fork v1.18.0 — released 2026-11-06

Kima Hub v1.18.0 delivers the **first guarded stage** of the Unified Download Manager. The new `/downloads` screen combines a read-only Kima download overview with a user-owned Spotify link/request flow and selectively enabled Downtify checks. Existing Soulseek and Lidarr behavior stays intact. This is **not** the promised autonomous Downtify-to-DAS importer: Importer v5 remains the independent live importer.

### Download Manager and safe Spotify intake
- PRs #190–#194: introduce an optional, default-OFF Downtify connection probe, owner-scoped read-only download overview, remote queue ownership checks and an English/Dutch Download Manager screen.
- PRs #195–#197: validate canonical Spotify track links, persist each authorized user's requests idempotently and show their saved track requests without exposing other accounts.
- PR #199: add **explicit, single-track-only** Downtify submission, guarded by owner-pinned server/account identity, current download permission, duplicate-library checks and a separate default-OFF dispatch gate. Uncertain outcomes remain `dispatch_unknown` and are **never automatically resubmitted**. Albums/playlists, arbitrary Downtify accounts and automatic downloads remain unsupported.
- D3–D5 (PRs #200–#202): confirm unique completed remote queue jobs, assess the staging/music filesystem topology and observe a nonempty staged source file without copying or modifying it.
- D6–D8 (PRs #203–#205): optionally examine the bounded audio container header, read and decode an entire audio stream while calculating an internal SHA-256, and compare untrusted embedded ISRC/duration with the requested Spotify track. Matching metadata is **not** a proof of recording identity, intact transfer or successful library import.
- PR #206 (D9): add one explicit **Verify completed download** action that walks through the five read-only checks in order and stops on any incomplete, inconsistent or unavailable result. The original diagnostic actions remain available. These stages require separately enabled operator flags and a supported, pinned Downtify installation; the staging mount must be provisioned read-only.

### Reliability and data protection
- PR #207: make Docker's download of the official PostgreSQL signing key resilient to truncated HTTP/2 responses using HTTP/1.1, bounded retries and validation before GPG import.
- Add **two forward-only, additive PostgreSQL migrations** for `SpotifyDownloadIntent` and dispatch claim metadata. Existing music files, `DownloadJob`, `Track`, scanner tables and current Importer v5 jobs are not migrated or moved.
- Keep EN/NL translations, stored Kima account permissions, per-user isolation, session-change guards, modern Symfonium/Feishin authentication and the upstream refinements already released in v1.17.1.
- No new required integration, enabled download engine, automatic retry, audio copy/move/delete, retag, Kima library re-indexing, Importer v5 service/timer shutdown or Proxmox/DAS reconfiguration is part of this version.

### Upgrade and release boundaries
- **Before an upgrade:** back up the **entire persistent `/data` volume**, verify an independent restore, retain the exact original Compose/Dockge project, configuration and music mounts, and ensure enough space for the new database tables. A version rollback **without a pre-upgrade `/data` restore is not safe** after these migrations.
- v1.18.0 was published after exact-source [native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/42180411701), security review and [stable Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/42182749230). That publication did not deploy to any running installation.
- A later, independently reviewed importer phase must establish verified physical mount identity, an immutable source-to-destination file handoff, copy checksums, duplicate/collision prevention, a Kima index/playback receipt, exclusive writer ownership and tested rollback **before** changing Importer v5.

- **Release record:** The [v1.18.0 GitHub Release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.18.0) contains the original versioned notes; these historical migration and security requirements remain applicable to upgrades from older images.


## OxygenGS fork v1.17.1 — released 2026-11-04

Kima Hub v1.17.1 selectively integrates nine independently tested reliability, UI and accessibility backports from official upstream Kima v1.12.2, while preserving OxygenGS Library Intelligence and modern native-client authentication.

### Faster and more reliable operation
- PR #180: replace the frontend-only AIO health check with the complete web, backend, PostgreSQL, Redis and optional analyzer readiness probe; allow 300 seconds for cold startup.
- PR #182: display each Home shelf as soon as its own query completes without leaking data across account changes.
- PR #181: make Stats figures fit their real container width with both sidebars open.

### Artwork and navigation
- PR #183: use browser-selected responsive variants for authenticated library cover art, respecting the existing 2048px resize cap and protected cache behavior.
- PR #185: draw distinct mix/playlist covers as adaptive one-, two-, three- or four-tile mosaics; remove broken images and reflow the remaining tiles.
- PR #186: raise only the authenticated artwork rate budget from 500 to 3000 requests per IP per minute; keep every other API, login and webhook limit unchanged.
- PR #184: expose the existing Release Radar in the desktop and mobile navigation without changing its API or download permissions.

### Interface and accessibility
- PR #187: match native browser controls, text selection, typing caret and Firefox scrollbars to the dark theme.
- PR #188: label desktop/mobile player landmarks as Now Playing while retaining the separate Playback controls group and established player behaviors.

### Upgrade and security safeguards
- No new PostgreSQL migration, music file move, new dependency, native-client authentication change, new LAION-CLAP music model or automatic re-enrichment is included. The existing v1.17.0 library database migration still requires careful backup and compatible rollback planning.
- Independently back up the entire persistent /data volume and verify a restore before upgrading. Preserve existing /music mounts, collection permissions and the dedicated Soulseek import folder.
- The v1.17.1 source was approved and published after native AMD64/ARM64 preflight #41838331069, documented residual-vulnerability review, stable-release gate #41841115999 and native Docker image publication #41841145420. The existing known image advisories remain documented in docs/image-security.md. Live installations must still be backed up and upgraded separately.

## OxygenGS fork v1.17.0 — released 2026-11-04

Kima Hub v1.17.0 introduces Library Intelligence and the privacy and Soulseek fixes merged from PRs #175 and #176.

### Library Doctor and Smart Download Inbox
- Add an on-demand administrator library report from indexed metadata: missing or corrupt tracks, absent album covers and artist images, and suspected import problems.
- Show the administrator's 25 newest own manual Soulseek jobs, separating transfer completion from exact-path library indexing, and mark legacy jobs without a file path as unverified.
- Keep report queries bounded and user-scoped; do not automatically rescan or retag files.

### Safe review and reversible album corrections
- Preview existing artist and album candidates from conservative identity, folder, title and duration evidence; reject ambiguity and conflicting artist metadata.
- Require separate confirmation before writing; perform complete caller, track, destination and file-version checks inside a serializable transaction.
- Store a SmartImportRepair audit entry, use a migration-backed scanner override guard and update both affected artists' counts in the same transaction.
- Allow explicit undo only while the previous and current album records still match; never move, rewrite or delete audio files.

### Privacy and playback reliability
- Integrate PR #175 account isolation, protected artwork access, SSE reconnection and duplicate-Soulseek interaction guards.
- Integrate PR #176 precise single-track availability on MusicBrainz artist and album pages; playable rows use real local IDs and missing tracks remain previews.
- Preserve modern OpenSubsonic/Symfonium/Feishin authentication without legacy compatibility settings.

### Migration and deployment safeguards
- This release introduces a PostgreSQL migration and a manual album override trigger. Back up the entire persistent /data volume and independently verify restore before upgrading; keep /music mount points and ownership unchanged.
- A tag downgrade alone does not reverse migrated data; rollback requires a tested pre-upgrade backup when necessary.
- Upstream Kima v1.12 audio-model replacement and background re-enrichment are not included.
- This version was published after native AMD64/ARM64 preflight and separate stable-release approval. The previously reviewed residual image advisories remain documented in docs/image-security.md.

## OxygenGS fork v1.16.2 — released 2026-10-31

Kima Hub v1.16.2 restores accurate per-track availability for Soulseek singles on artist and MusicBrainz album pages after the published v1.16.1 download-permission hotfix.

### Show locally downloaded singles within artist albums (PR #173)
- Match cached and freshly fetched MusicBrainz release tracklists with verified local, non-missing, non-corrupt files from the same identified artist. Prefer recording MBIDs; otherwise use conservative title, version, artist and duration matching.
- Recognize unambiguous numbered or artist-prefixed filenames from the dedicated `Singles/Kima Downloads` import folder without weakening matching for unrelated library tracks.
- Display each matched row as available, with its real local track and album IDs, without falsely marking an incomplete release as fully owned. Keep remaining catalog entries as previews and preserve the option to request the full album.
- Play, shuffle, queue and add to playlists only verified locally available tracks; preserve correct local album identity for playback.
- Classify future manual Soulseek imports as library music and refresh relevant album/artist/library views after a successful scan. Older indexed imports can be recognized without a file move or database backfill.

### Verification and upgrade safeguards
- Includes backend catalog matching, cached-release and scanner regression coverage plus frontend mixed-availability tests. PR #173 passed backend/frontend tests, typechecks, security/privacy guards, AIO smoke and native no-push builds.
- No schema migration, music file movement or retagging, new download permission, Soulseek transport change, authentication change or artwork recovery change.
- Back up persistent `/data` and independently verify restore before upgrading; keep the existing `/music` mount and dedicated Soulseek import folder permissions unchanged.
- The v1.16.2 stable image was published on 2026-10-31; native image checks and any subsequent upgrades are governed by the documented release safeguards.

## OxygenGS fork v1.16.1 — released 2026-10-30

Kima Hub v1.16.1 is a focused Soulseek download permission hotfix for the published v1.16.0 Artwork Recovery release.

### Fix Soulseek downloads on non-root all-in-one installations (PR #171)
- Fix manual Soulseek P2P and automatic fallback downloads failing with "Cannot create destination directory: EACCES: permission denied" when the backend cannot create directories under /music.
- Store all new Soulseek downloads under /music/Singles/Kima Downloads/<artist>/<album>/<filename> so existing library folders remain unchanged.
- During AIO bootstrap, provision only the dedicated import leaf for the unprivileged backend user. Never recursively chown or chmod a mounted music collection and never take ownership of an existing foreign-owned import directory.
- Preserve user-level download permissions and use a containment-checked, sanitized P2P destination path.
- Explain restricted or read-only host mounts clearly; a host may still require narrow write access to the import folder.

### Verification and compatibility
- Added backend path/route regression tests and Python non-root permissions tests; the full AIO install smoke verifies write access inside the dedicated folder while rejecting write access to the /music root.
- No database migration, playback change, authentication change or data migration. Previous downloads and artist folders are not moved. Artwork Recovery, Symfonium and Feishin are unchanged.
- Back up the persistent /data volume and independently verify the restore before any upgrade. Only update to a published stable tag, not a release candidate.
- Release requires exact-commit tests, native AMD64/ARM64 preflight and residual vulnerability review before protected Docker publication. No-pass CI status or scanner result establishes zero vulnerability risk.

## OxygenGS fork v1.16.0 — released 2026-10-30

Kima Hub v1.16.0 adds bounded artwork recovery for already-indexed libraries after v1.15.0. The release improves missing image coverage without deleting music, replacing manually selected artwork or requiring a full library rescan.

### Local album artwork (PR #165)
- Preserve the existing cached/embedded priority, then look for cover, folder, front or album image files beside music tracks, including case-insensitive JPEG, PNG and WebP filenames.
- Decode and normalize recovered folder images into real JPEG cache entries. Reject invalid sizes, unreadable media and symlink candidates.
- Continue to the existing ordered external artwork sources when local artwork cannot be recovered.

### Repair album covers for existing library entries (PR #166)
- Admin-only Settings > Artwork control for at most 200 candidate albums per round, with observable progress and a continuation option.
- Repair null/empty album artwork and stale native cache references without rescanning unchanged music or rewriting track tags.
- Preserve existing good images, external URLs and user overrides; use conditional database updates to protect concurrent changes.
- Prefer embedded/local cover files, then the existing Deezer, Cover Art Archive and Fanart.tv provider chain, with paced requests.

### Repair artist images for existing library entries (PR #167)
- Admin-only Settings > Artwork control for at most 100 candidate artists per round, with local/online/skipped/failed counts.
- Search for artist-named image files and accept folder images only in a directory matching the artist name, avoiding accidental use of album covers as artist portraits.
- Validate physical music-root containment; normalize local portraits to actual JPEG; fall back to existing Fanart.tv and Deezer providers.
- Preserve good, manually selected and externally stored images; refresh artist-image cache after successful conditional database writes.

### Compatibility, limitations, backups and security
- No v1.16.0 database schema migration, authentication change, audio engine replacement or change to working modern Symfonium and Feishin connections. Existing user data and media remain intact.
- Repairs require a manual admin action; a source may have no artwork and not every missing picture can be recovered. Progress and resume cursors are in-memory and reset when the API process restarts.
- Back up the complete persistent data volume before upgrading and verify an independent restore. Earlier releases such as v1.14.0 may include database migrations.
- **Release gate:** Candidate only. Require exact-commit CI, real AIO install/upgrade checks and AMD64/ARM64 native preflight; review residual image vulnerabilities and explicitly approve stable publication. Passing a fixable-security gate does not mean that native images are vulnerability-free.

## OxygenGS fork v1.15.0 — released 2026-10-30

A focused frontend-only update following v1.14.0: keep navigation responsive, make the selected search source trustworthy and give artist pages a visible section index. No measured production speed percentage is claimed.

### Loading and navigation (PR #158)
- Album, collection and search routes now show layout-stable placeholders that match the destination instead of an unrelated full-screen loader.
- Retain reduced-motion accessibility and existing translation behavior.

### Search results (PR #159)
- Restrict local artists, discovery matches and P2P tracks to the selected tab, avoiding unrelated top matches and empty track headings.
- Scope loading indicators and empty states to the current source; do not block completed Library or Discover views on P2P polling.
- Include accessible filter-selection state, Dutch artist labels and regression tests.

### Faster local-first artist pages (PR #160)
- Use intent-only prefetch of the existing database overview from library cards, local top matches and similar artists actually in the library.
- Keep local overview and full enrichment under separate cache keys; opening the artist still loads full details independently.
- Show a localized progress status while optional enrichment completes, with an explicit retry on failure that does not hide owned albums.
- Do not claim exact latency improvements without on-device measurements.

### Artist section jump links (PR #161)
- Add horizontally scrollable navigation to populated About, Popular, Discography, Available Albums and Fans Also Like sections.
- Preserve keyboard/TV access; handle single/EP-only artists without broken or duplicate anchors; hide the links when fewer than two sections exist.

### Compatibility and safe upgrades
- No new v1.15 database migration, API protocol, audio engine, authentication format or user-permission change; preserve existing modern Symfonium and Feishin support.
- If upgrading from before v1.14.0, the earlier PostgreSQL trigram/index migration can still apply. Back up the full persistent /data volume and verify independent restore before updating. Rollback after a migration requires the original pre-upgrade backup.
- Existing security advisories may remain; any native-image findings require explicit review before publishing stable artifacts.

- **Release verification:** Final PR #162 passed frontend/backend checks, real AIO browser/audio tests, database-upgrade/restore guards and native AMD64/ARM64 build checks. [Exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/41025248575) verified commit `ababa1c1`; [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/41026923680) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/41026945547) succeeded, producing a verified multi-architecture OCI index and the [official v1.15.0 GitHub Release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.15.0). The images still contain unpatched HIGH/CRITICAL advisories (preflight reported AMD64: 270 HIGH / 8 CRITICAL; ARM64: 269 HIGH / 8 CRITICAL). Passing the fixable-advisory gate does not imply zero security risk; refer to [image security guidance](docs/image-security.md) and the native preflight evidence.

## OxygenGS fork v1.14.0 — released 2026-10-29

Performance and search improvements following the published v1.13.1 artist-loading update. This release improves two independent hot paths without replacing the v1.13 UI or audio engine.

### Artwork and responsiveness

- Native cached covers now use asynchronous canonical path checks, file reads and writes rather than synchronous filesystem calls in the request path.
- Deduplicate simultaneous requests for the same cold cover variant, bound different concurrent resize jobs and publish completed variants atomically.
- Preserve existing image-fallback behavior and path/symlink containment checks. No production latency percentage is claimed.

### Local music search

- Preserve accented and non-Latin music names in PostgreSQL full-text query terms; normalize combining marks in search cache keys.
- Rank exact titles and artist names before prefix and broader full-text matches in local search.
- Use pg_trgm similarity only after full-text and substring search return no results, with bounded query length and missing tracks excluded.
- Install the built-in PostgreSQL pg_trgm extension and three new GIN indexes (Artist.name, Album.title, Track.title). A large library may require temporary disk space and I/O during migration; no user music data is rewritten.

### Compatibility, backup and release checks

- Existing player, permissions, music analysis and modern Symfonium/Feishin authentication are retained. No dependency upgrade or audio-engine replacement.
- Review English/Dutch in-app release notes and real native application/upgrade tests. Do not claim unmeasured speedups or vulnerability-free images.
- Back up the complete persistent /data volume before upgrading; independent pre-upgrade backup is required for rollback after database migration.

- **Release verification:** Final-head PR checks, real AIO browser/audio and database upgrade/restore gates passed. Native AMD64/ARM64 preflight [40900664321](https://github.com/OxygenGS/kima-hub/actions/runs/40900664321) verified main commit `e37eb740`; explicit stable approval [40935953707](https://github.com/OxygenGS/kima-hub/actions/runs/40935953707) and Docker publication [40935980117](https://github.com/OxygenGS/kima-hub/actions/runs/40935980117) succeeded, including the multi-architecture manifest and [GitHub Release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.14.0). Residual image security advisories remain and a passing scan is not a guarantee of zero vulnerabilities.

## OxygenGS fork v1.13.1 — released 2026-10-29

Maintenance update following v1.13.0, focused on the first opening of local-library artists.

### Artist loading

- Render saved artist information and playable local albums from a database-only overview, independently of slow external discography, popularity and artwork providers.
- Continue loading the complete artist details separately; preserve discovery fallback, the existing full-detail cache and warm navigation.
- Keep the local snapshot available when the optional full-detail request fails. Keep partial and complete cache entries separate and refresh after completed downloads.
- Preserve Play All, Shuffle, album navigation, user permissions and modern native-client authentication. No database migration, dependency upgrade or audio-engine change.
- Include matching English and Dutch in-app release notes.

### Documentation and upgrade

- The repository front page now documents the published v1.13 interface with a new header and verified synthetic application screenshots. No private installation data is included.
- Back up the complete persistent `/data` volume before updating; use an independent pre-upgrade backup for rollback.
- External services can still be slow, and discovery-only artists still require them. No measured production-latency percentage is claimed. Existing image security advisories still require review.

- **Release verification:** The v1.13.1 GitHub Release and native Docker images were published after final-head CI, exact-main native preflight and explicit approval. Existing dependency advisories remain subject to review.

## OxygenGS fork v1.13.0 — released 2026-10-28

A visible interface refresh across the home screen, desktop navigation, music detail pages, playback surfaces and queue. The public application name remains Kima Hub — Oxygen's Fork.

### Interface

- New home presentation using existing collection artwork, grouped icon navigation and consistent media cards. No invented listening counters or extra recommendation endpoints.
- Larger artist/album artwork, wrapping titles, collection breadcrumbs, labelled actions and matching loading placeholders.
- Redesigned desktop player dock, mobile mini player and full-screen listening view; existing seek, lyrics, sleep timer, Vibe and media controls retained.
- Responsive queue with a selected-track panel, upcoming/history sections, persistent edit controls and explicit clear confirmation.
- English/Dutch copy, visible keyboard focus, reduced-motion support and touch/landscape handling across the refreshed surfaces.

### Compatibility and upgrade

- No new database migration, audio engine, authentication protocol or media-processing dependency. Existing modern Symfonium/Feishin support and music permissions remain in place.
- Include these notes in the application's own release catalog in English and Dutch. No new consent choices or enrichment reset are introduced.
- Back up the complete persistent `/data` volume before updating. For rollback, restore an independent pre-upgrade backup rather than reusing a migrated database.
- Existing dependency security advisories remain subject to image scanning and review; this release does not claim zero vulnerabilities.

- **Release verification:** Full PR validation, real AIO browser/audio acceptance and independent upgrade/restore tests passed. Native preflight 40773886516 verified the exact main source; stable publisher 40776257407 completed on its retry. Existing dependency advisories remain documented; passing these checks is not a zero-risk guarantee.

## OxygenGS fork v1.12.1 — released 2026-10-28

Maintenance patch for the already-published v1.12.0 release:

- Restore missing **in-app What's New** entries for Project Turbo + UI 2.0 (v1.12.0). The backend release catalog previously stopped at upstream v1.11.0, independently of GitHub Releases.
- Include an in-app entry for this patch, plus English and Dutch editorial copy. Existing release acknowledgement and consent behavior is preserved; no new choices or destructive actions.
- Refresh the fork README, release history and image-security documentation to reflect the published v1.12.0 release.
- No new database migration, music processing change, permissions change, or deployment change. The published immutable v1.12.0 Docker tag is not rebuilt or overwritten.
- **Release gate:** tests, native AMD64/ARM64 builds and scans, disposable AIO checks, and explicit stable release approval remain required before publishing v1.12.1.

## OxygenGS fork v1.12.0 — released 2026-10-28

**Project Turbo + UI 2.0:** performance, responsive polish and client security hardening since published v1.11.10.

- Avoid excessively large image-palette canvases, stabilize artist discography rendering and avoid invalid album gradient placeholders (PR #131).
- Reuse already loaded artist album tracks for Play All/Shuffle instead of re-requesting every album; overlap independent album-detail lookup work (PR #132).
- Make artist and album heroes more responsive on narrow screens, improve action touch/focus targets and reduce blurred album backdrop image work (PR #133).
- Preserve refreshed titles and album palette colors in memoized track rows; improve keyboard, mobile track controls and media-card focus (PR #134).
- Prefetch the next library page and alternate tabs only on hover/focus/touch intent; improve mobile library track controls (PR #135).
- Reuse cached/in-flight album detail data for discography navigation and playback. Defer uncached offscreen album cover lookups until near the viewport (PR #136).
- Patch CLAP analyzer Python msgpack CVE-2026-114613 in both standalone and AIO dependency paths: upgrade BullMQ and require msgpack 1.2.3; retain strict dependency and container vulnerability checks (PR #136).
- No *new* database migrations, API-key format changes or user permission changes from these Turbo/UI batches. The existing v1.11.9 Native Apps key encryption migration still applies when upgrading from older releases.

**Release verification:** The stable v1.12.0 GitHub Actions publisher completed after the native AMD64/ARM64 preflight, with automated tests and image security checks. Residual Debian dependency advisories remain documented in [image security](docs/image-security.md); no measured performance percentage is claimed. **Known documentation bug:** the shipped v1.12.0 image did not include this version in the in-app What's New catalog; the correction is prepared in v1.12.1.


## OxygenGS fork v1.11.10 — released 2026-10-27

- Normalize the quoted-empty `query=""` used by Symfonium native fast synchronization to the existing paginated empty-search3 library enumeration path (PR #127).
- Add regression coverage for 500-song sync batches at an offset of 500. Preserve ordinary non-empty searches, app-key authentication, and existing client compatibility.
- No new database migrations or installation-specific settings. Symfonium native sync without Compatibility Mode was confirmed after publishing.


## OxygenGS fork v1.11.9 — released 2026-10-27

Native Subsonic/OpenSubsonic interoperability for music clients:
- Support paginated empty-query `search3.view` for Symfonium library fast-sync, with stable artist/album/song ordering and bounded query sizes (PR #124).
- Include complete playable song metadata using the existing Subsonic mapper. Exclude DISCOVER-only albums and missing/corrupt tracks, and preserve the old `search.view` and `search2.view` behavior (PR #124).
- Accept standard Subsonic salted `t=/s=` token authentication with newly issued high-entropy Native Apps keys so Symfonium and Feishin can connect with Legacy Authentication disabled (PR #125).
- Continue storing SHA-256 key hashes for lookup, and store an authenticated-encrypted copy for salted-token verification. Preserve key revocation, 2FA restrictions and pre-upgrade key behavior.
- Add one optional `ApiKey.tokenSecretEncrypted` column through an additive Prisma migration. Existing keys still work with `p=` or `apiKey=` but **must be reissued** to use `t=/s=`; test the new key in each client before revoking the old one.
- Native salted-token sign-in was verified in Symfonium and Feishin. The remaining Symfonium fast-sync issue was fixed in v1.11.10. No installation-specific changes.

This file tracks changes to the [OxygenGS fork](https://github.com/OxygenGS/kima-hub), not the full history of the original Kima Hub. For previous releases and all original contributors, read [upstream's changelog](https://github.com/Chevron7Locked/kima-hub/blob/v1.11.0/CHANGELOG.md). Older fork development notes remain accessible through Git history.

## OxygenGS fork v1.11.8 — released 2026-10-26

Docker image size optimization work since v1.11.7:
- Read-only image size auditing and largest-layer ranking for AMD64 and ARM64 (PRs #111-112).
- Remove redundant Hugging Face offline model-cache duplication while retaining model checksums and offline verification (PR #113).
- Keep frontend development dependencies out of earlier final-image layers (PR #114).
- Consolidate backend npm installation, Prisma generation, build and pruning into one Docker layer (PR #115).
- Automatically compare native main builds to the v1.11.7 baseline (PR #116). Native uncompressed image measurements versus v1.11.7: AMD64 1.729 GiB to 1.650 GiB (81.0 MiB, 4.57% smaller); ARM64 4.102 GiB to 3.843 GiB (265.3 MiB, 6.32% smaller). These are local image sizes, not compressed registry download sizes.
- No database migrations, removed audio functionality, or production deployment changes.

## OxygenGS fork v1.11.7 — released 2026-10-25

Performance, accessibility and localization refinements following the v1.11.5 published baseline (v1.11.6 was a development version, not confirmed as published):
- Open artist pages faster when browsing the library: prefetch detail queries on card hover/focus and reuse the existing 10-minute React Query cache; only fall back to external discovery for genuine library 404 responses (PR #91).
- Fetch independent artist details (discography, popular tracks, hero artwork and similar artists) concurrently instead of one long sequential metadata waterfall, retaining existing API responses, permissions, media playback and provider fallbacks. Add concurrency regression coverage (PR #94).
- Replace artist-page full-screen loading with an accessible, motion-aware hero/tracks/albums skeleton and polish biography spacing, sort focus, request-album labels and keyboard controls (PRs #92, #94).
- Finish Dutch translations for empty library tracks and account settings heading (PRs #89, #90).
- Add a manual, read-only, upstream-tag-specific merge compatibility audit and documented human review process; no automatic upstream merges or publishing (PR #93).
- Polish album navigation with detail prefetching, accessible loading skeletons and translated empty states (PR #96).
- Improve library reliability and speed: refresh artist/album cards and track rows when metadata changes, reduce unnecessary track-row renders and strengthen keyboard focus (PRs #101-104).
- Refine queue/player accessibility, mobile actions, seek previews and reduced-motion behavior (PRs #97-100).
- Polish Discover Weekly mobile controls, localized match tiers and play/pause feedback with regression coverage (PRs #105-108).
- Avoid repeated artist album sorting on unrelated renders (PR #109).
- No database migrations, persistent-volume changes or installation-specific changes. Verify native AMD64/ARM64 image scans, full CI, and upgrade/rollback rehearsals before publishing.

## OxygenGS fork v1.11.6 — released 2026-10-24

Development version superseded by v1.11.7 release preparation; no separate stable v1.11.6 publication is claimed here.

## OxygenGS fork v1.11.5 — released 2026-10-24

Security follow-up for v1.11.4 (release image publication blocked by Trivy):
- Update backend multer and Zod to fixed major-compatible dependencies; regenerate pinned lockfiles and resolve both Express 4 and 5 body-parser trees to patched versions.
- Retain strict HIGH/CRITICAL image vulnerability gates without allowlisting or weakening scans.
- Validate backend schema compatibility, tests, AMD64/ARM64 AIO images, permissions, and EN/NL UI before publishing.
- Supersedes the failed v1.11.4 Docker image publication; does not change database migrations, volumes, or user data.

## OxygenGS fork v1.11.4 — released 2026-10-24

Patch release based on v1.11.3 with the consolidated Dutch interface work from merged PRs #81–#86:
- Complete the typed EN/NL catalog and localize the home, search, library, artist, album, playlist, metadata editor and error interfaces.
- Localize notifications, activity timestamps, import progress, preview errors, download failures, podcast/audiobook actions and accessibility tooltips.
- Localize Stats charts, month labels and playback counts, retaining English behavior and preserving third-party music metadata.
- Expand unit and public browser language-switching regressions; preserve user permissions and existing data formats.
- No new database migrations or persistent-volume changes in this patch.

## OxygenGS fork v1.11.3 — released 2026-10-20

Patch release for v1.11.2:
- Hide Browse → Playlists import-by-URL controls and modal when album-request or track-download permission is missing, matching the server-side import policy.
- Reuse the same two-permission predicate across Browse, playlist details, and playlist imports, and add regression coverage for every permission combination.
- Clearly label album acquisition actions as “Request album(s)” instead of “Download”; leave Soulseek individual track downloads controlled exclusively by the track-download right.
- Add English/Dutch labels for album requests and permission-aware UI tests.
- No new database migrations or persistent-volume changes.

## OxygenGS fork v1.11.2 — released 2026-10-20

Patch release for v1.11.1:
- Enforced album-request and track-download permissions consistently across playlist import flows, including the M3U API path.
- Hid or gated unauthorized acquisition actions in album and artist views, Release Radar, Soulseek single-track and bulk results, and external playlist imports.
- Removed the language selector from the login screen, retaining language changes in authenticated Settings.
- Added EN/NL permission feedback and regression tests for denied playlist import requests.
- No new database migrations or persistent-volume changes; administrators and existing listener data remain unchanged.

## OxygenGS fork v1.11.1 — released 2026-10-19

Patch release for v1.11.0:
- Restored administrator controls to grant and revoke album requests and individual track downloads for standard users.
- Display the configured installation logo in the top navigation instead of always displaying the built-in waveform.
- No changes to existing database migrations or persistent volumes.

## OxygenGS fork v1.11.0 — released 2026-10-19

The first combined OxygenGS release based on official upstream [Kima Hub v1.11.0](https://github.com/Chevron7Locked/kima-hub/releases/tag/v1.11.0).

### Features
- Integrated upstream v1.11 features such as **Stats**, **Discover Weekly**, **Vibe Map**, audio analysis, library and playback updates.
- Added **English / Dutch interface selection**, from onboarding and login to Settings and supported signed-in screens. The preference is browser-local.
- Preserved **OxygenGS branding** and per-installation branding settings.
- Preserved per-user **album request** and **track download** permissions, enforced by the backend.

### Security and reliability
- Isolated service environments, persistent database credentials and server-side permission verification.
- Dedicated unprivileged backend and analyzer processes; native AMD64 and ARM64 smoke tests confirmed process and secret boundaries.
- Pinned model, dependency and audio-processing components, strengthened waveform/transcoding resource limits and improved attribution for redistributed model files.
- Full source/native builds, migration/rollback rehearsals and English/Dutch browser tests passed on the combined source; [end-to-end browser tests](https://github.com/OxygenGS/kima-hub/actions/runs/39301901157) passed.
- **Known risk:** Debian package scanner reports still include 8 CRITICAL and 295/294 HIGH findings (AMD64/ARM64) with no listed fixed versions. This is not a clean-security certificate; see [current image risk notes](docs/image-security.md).

### Updating
This release may run database migrations. Back up the complete original `/data` volume and restore it to a separate volume for any rollback. See [safe AIO updates](docs/safe-aio-updates.md).

[GitHub v1.11.0 release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.11.0) · [upstream v1.11.0](https://github.com/Chevron7Locked/kima-hub/releases/tag/v1.11.0)

## OxygenGS fork v1.10.0 — 2026-10-13

Initial OxygenGS fork release, retaining upstream v1.10 functionality with additional branding, user permissions, security hardening and fork-specific publishing. Its [versioned image](https://github.com/OxygenGS/kima-hub/releases/tag/v1.10.0) remains available for installations whose data has **not** been migrated by v1.11.

## Earlier Kima Hub releases

The full pre-fork version history, original attributions and historical fixes are maintained by [Chevron7Locked](https://github.com/Chevron7Locked/kima-hub/blob/v1.11.0/CHANGELOG.md). The complete original changelog is also present in this repository's earlier Git commits and v1.10.0 tag. The original license remains [GPLv3](LICENSE).
