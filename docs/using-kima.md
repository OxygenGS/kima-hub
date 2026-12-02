# Using Kima

A tour of the web app once it is running. Setup is in [install.md](install.md).

## First start

The first account you create becomes the administrator. When setup finishes, Kima scans your music folder and starts enrichment in the background: five steps that work out each song's sound, feel and genres and then build the map. The vibe map and the match data appear when enrichment has finished, which takes roughly 1 minute per 100 songs on a 16-core machine (see [library enrichment](administration.md#library-enrichment)). Progress is shown in **Settings > Library Enrichment**; see [administration.md](administration.md).

## Home

The home page shows the sections that have something to show:

- **Library Radio:** one-click stations. Shuffle All, Workout (high energy), Discovery (lesser-played) and Favorites (most played), plus stations for your common genres and decades.
- **Continue Listening** and **Recently Added.**
- **Made For You:** generated mixes. The **Mood Mixer** button beside it makes a playlist from one of the five moods: Upbeat, Melancholic, Calm, Intense or Energetic.
- **Recommended:** artists picked from your listening.
- **Popular Artists** (from ListenBrainz) and **Featured Playlists** (from Deezer).
- **Popular Podcasts** and **Audiobooks.**

## Kima Flow (v1.26.0)

The **Flow** navigation item offers a simple way to listen
without learning the 3D Vibe controls. It reuses Vibe audio matching but presents
three straightforward listening choices (**My favorites**, **A bit of both**,
**Surprise me**) and **Energy / Discovery** sliders. A preview shows the
proposed library tracks and why they were selected.

**Start Flow** plays the proposed songs using the existing Kima player, only
after a user click. If the first proposed song is already playing, Flow keeps
the song going and changes only the upcoming queue. The preview does not
download, relocate or change any music. Click **Explore the Vibe map** to use
the full 3D view.

**Continuous Flow (v1.26.0):** while a Flow session is playing, Kima prepares
more eligible library songs as the current queue nears its end. A rolling
queue retains the most recent previously heard songs. Editing the queue
manually or selecting a different mode automatically stops continuation
without pausing music. Choose **Stop automatic Flow** on the Flow or Queue
screen to stop adding new songs while keeping what is already queued.

**Music DNA (v1.26.0):** click **More like this** or
**Less like this** next to a proposed Flow song. These personal preferences
influence future Flow suggestions and are independent from global Favorites.
Tap a selected preference again to undo it. Each signed-in Kima account
has its own saved signals, and no external service receives these choices.
The current audio session and manually edited queue are never interrupted.

**Discovery Radar (v1.26.0):** while on Flow, click
**Find new artists** under **Beyond your library**. This on-demand search
compares the current playable song's artist with public similar-artist
sources. Suggestions exclude artists with playable tracks already in your
local library. Open **Explore albums** to reach the regular artist
discography, where album requests are optional and governed by the
existing user's music permissions. Radar never starts a Lidarr or Soulseek
download on its own. It never changes the current playback or queue.

**Album Spotlight (v1.26.0):** for a MusicBrainz-identified
new artist, choose **Preview albums** within its Discovery Radar card to see
up to three album/EP entries. These are unranked MusicBrainz source results,
not locally playable songs or guaranteed missing releases. Choose **Album
details** to open the existing page; any album request is still optional
and subject to that page's existing permission checks. No provider lookup
runs when merely opening Flow or the artist list.

Flow never starts audio automatically in response to the server. It only
extends playback that you explicitly started. The browser must remain open,
and the library must contain suitable songs; a small, fully used library
ends naturally.

**Upgrade safety:** Music DNA introduces a new database table. Before moving
from an earlier version to v1.26.0, stop all `/data` writers,
make a complete cold backup of the AIO volume, and verify that it restores
into a separate volume. Reverting only the image does not undo a migration.
See [safe AIO updates](safe-aio-updates.md).

[Flow technical documentation](kima-flow.md).

## Library Guardian (v1.26.0)

Administrators can open **Settings → Library Doctor → Inspect possible
duplicates**. The new on-demand report groups files sharing the same
MusicBrainz recording ID and shows the scanned album, duration and any
matching acoustic-fingerprint evidence. Click **Review album** to compare
existing library editions. This is not a disk scan or a confirmed identical
file check. It never removes or edits music automatically.

## The vibe map

Open **Vibe** in the sidebar. Your library appears as a 3D space where songs that match sit close together. How matching works is described in the [Vibe and music analysis](administration.md#library-enrichment).

- Click a star to select it. A panel shows the song with four actions. Double-click a star to play it.
- Right-click a star for a menu with the same actions.
- **Play** plays the song.
- **Match Vibe** replaces the queue with the song and its 50 closest matches.
- **Similar** lights up the 50 closest matches on the map without changing the queue.
- **Song Path** starts a path from this song. Then click the song the path should end on.
- The search box at the top finds songs and artists by name. Song Path and Blend can also pick songs from a description of the sound; a description matches on sound only, because a sentence has no feel or genre.
- The mood buttons list the moods in your library, largest first. Pick one to light up its songs.

### Song Path

Pick a start and an end, either a song, an artist or a sound, and choose **Generate Path**. Kima queues a run of songs that moves from one to the other.

### Blend

Add songs to **More Like** and, if you want, songs to **Less Like.** Kima finds the songs that match the first group and not the second, and builds a playlist from them.

## Searching

The search page has the tabs **All Results**, **Library** and **Discover**. Library results are your artists, albums, tracks, podcasts and audiobooks. Discover finds music and podcasts you do not own. When Soulseek is connected, a **P2P Network** tab appears; see [integrations](integrations.md#soulseek).

## Playlists

The Playlists page makes new playlists, public or private. A public playlist is visible to the other accounts on your server. Add a song from the menu on any track and drag to reorder.

A playlist page has a share button. It makes a link that anyone can open without an account, and the page plays the songs. You can import playlists from other services; see [integrations](integrations.md#importing-playlists).

## Podcasts and audiobooks

Search for a show on the Podcasts page and subscribe. Episodes stream from the show's own feed, and Kima saves your place so you can carry on from another device.

Audiobooks come from [Audiobookshelf](integrations.md#audiobookshelf). Your place is saved back to it.

## Stats

The Stats page shows what you replay most, which artists make up most of your listening, and how much of your library you have never played, over the last 30 days, the last 12 months or all time. The full player shows how many times you have played the current song.

## Playback

Streaming quality is set in **Settings > Playback**: Original, 320, 192 or 128 kbps. See [configuration.md](configuration.md).

Keyboard shortcuts in the web app:

| Key | Action |
| --- | --- |
| Space | Play or pause |
| N | Next track |
| P | Previous track |
| S | Shuffle on or off |
| M | Mute or unmute |
| Up, Down | Volume up or down by 10% |
| Right, Left | Seek forward or back 10 seconds |

N, P and S work on music; the other keys also work on podcasts and audiobooks.

## On a phone or a TV

On compatible phones and browsers Kima can be installed to the home screen as a web app. Open your running Kima URL and use the browser's **Install app** or **Add to Home Screen** option. On a television browser Kima switches to a separate television layout.

## Downloads

The **Downloads** screen shows the current account's Kima download jobs from supported Lidarr and Soulseek workflows. Import status is separate from the download result. Configure services under **Settings** and see [integrations](integrations.md).

## Other apps

Apps that speak the Subsonic API can play from Kima. See [subsonic.md](subsonic.md).


## Appearance preferences (v1.27.0)

In **Settings → Appearance** you can keep the original capitalization of artist,
album and song names instead of the default lowercase display, and show or hide
the Browse shortcut in the desktop navigation. Both choices are stored locally
per browser and update immediately without changing metadata, permissions or
media files. Hidden links remain accessible through their URL.


## Audiobook listening speed (v1.27.0)

Choose 0.75×, 1×, 1.25×, 1.5×, 1.75× or 2× on an audiobook page, in
the full player, or in the mobile player options. Kima remembers your speed
in the current browser. The same speed applies when an audiobook changes
chapter or its playback engine recovers. Ordinary music and podcasts remain
at 1×, and progress is still saved in the original audiobook timeline.

## Duplicate a playlist (v1.28.0)

Open one of your playlists or a public playlist shared by another Kima user,
then select **Duplicate playlist**. Review or edit the proposed copy name (up
to 200 characters) in the dialog, then choose **Create private copy**. A new
playlist is created under your account with **private visibility**,
independently of the original. The copy opens automatically; an account
notification records how many tracks were copied or skipped.

- Copies up to 2,000 currently playable library tracks, retaining their order.
- Unavailable, corrupt, missing or discovery-only tracks and all pending
  download placeholders are not copied. The result reports skipped items.
- No download, import, scanner or external service request is started.
- The original playlist, ownership, sharing and media files are unchanged.
- Large playlists above the limit are rejected before creating a partial copy.

Available since v1.28.0.

## Custom playlist cover art (v1.28.0)

Open a playlist you own and select the image-upload icon on its cover to
choose a **JPEG, PNG or WebP**, up to **3 MB**. Kima checks the decoded raster,
rejects invalid or oversized images, strips metadata and stores a square WebP
copy at 512 × 512 pixels. Other accounts can view the artwork only when they
already have access to the playlist. They cannot replace or delete your image.

Select **Remove custom playlist cover** to restore the automatic album-art
mosaic. Removing artwork does not delete or alter the playlist or its tracks.
Deleting the playlist permanently removes its associated artwork.

The cover is stored as an isolated table in Kima's database, not in the
mounted music directory. The migration is additive but requires a backup of
the stopped /data volume and a verified restore before production upgrades.
There is no new external dependency or change to media mounts.

## Find and organize playlists (v1.28.0)

The **Playlists** workspace has server-side name search and filters for **All
owners**, **My playlists** and **Public playlists by others**. The latter means
public playlists from other accounts, not only playlists shared via a direct
link. Sort by newest, oldest or
name, and move between pages of 24 playlists. Searches cover your complete
accessible collection, not just the first 50 returned by the legacy list API.
Visible and hidden playlist counts are calculated for the current search and
owner filters; the Hidden view keeps the same controls.

This is read-only browsing: it does not change the music files, playlist
contents, or visibility. Owners retain their existing edit rights. All search
queries are limited to 120 characters, pagination is capped at 60 records per
request, and the backend always applies access permissions before filters.
Existing playlist integrations continue to use the unchanged
`GET /api/playlists` response. No database migration is required.

## DJ Studio and Sound Lab (v1.28.0)

On the **Queue** page, open DJ Studio and prepare a set from the current and upcoming music (up to 60 entries). Choose smooth, build or cooldown, preview the order and inspect available intro/outro measurements. Starting a set explicitly replaces the queue and starts the proposed music order; preview alone changes nothing.

Open **Sound Lab** in Queue or **Settings > Playback**. Activate the experimental desktop audio chain to adjust the three EQ bands, presets and night compression. The signal meter shows measured post-processing peak samples, not calibrated loudness. Settings remain on the device, but activation and crossfade mode reset on reload. Bypass disables effects within the same Web Audio graph; reload returns to the original native route. A failed or interrupted graph may require a manual resume or reload.

Choose Off, 2, 4, 6 or 8 seconds of crossfade. The incoming track must be ready and both tracks must be suitable local music. Beat guidance optionally uses a current measured timing result and falls back on missing data, browser latency or drift. Pausing, seeking, changing the next track or leaving the foreground cancels an active overlap. No tempo change, phrase alignment or sample-accurate beat lock is provided. Mobile devices, podcasts and audiobooks do not use music crossfades.

The cue profile is populated during normal or explicitly requested audio analysis. There is no forced whole-library reanalysis. A missing profile or unreliable beat estimate is normal; ordinary playback remains available.

## Auto DJ crossfades (v1.29.0)

In Sound Lab on a desktop browser, choose **Auto (DJ)** as the crossfade. For each song change Kima reads the measured end of the current song and the start of the next one. Songs that fade out get a longer blend (up to 8 seconds), abrupt endings a short one (2 seconds), and silence at the end and start is skipped. When beat measurements line up, the overlap follows them. Without usable measurements Kima uses a regular 4-second crossfade. Tempo and pitch are never changed, and phones and podcasts keep normal playback.

## Volume leveling (v1.29.0)

Turn on **Level volume between songs** in **Settings > Playback** (or below Sound Lab on the Queue page). Kima uses each song's estimated loudness to lower loud songs toward a common level, by at most 12 dB. Quiet songs are never boosted, so leveling cannot cause distortion. The estimate comes from the audio analysis of the last part of each file, so it is approximate. Leveling works in desktop and Android browsers; iPhone and iPad do not allow per-song volume.

## Artwork Studio (v1.29.0)

Administrators see an image button next to **Edit** on album and artist pages. In Artwork Studio you can:

- **Upload** a JPEG, PNG or WebP image (up to 10 MB) and crop it. Album covers are square; artist images can be free, 16:9 or square.
- **Choose from sources**: pictures embedded in your files, images in the album folder, Cover Art Archive, Fanart.tv (with an API key), Deezer and Wikidata.
- **Reset to automatic** at any time.

Kima stores a re-encoded copy in its own image folder; your music files are never modified. The chosen image is used across the app, in OpenSubsonic clients and on shared links.

## Smart playlists (v1.29.0)

On **Playlists**, choose **New smart playlist**. Combine up to 20 rules with **all rules** or **any rule**: genre, BPM, key, energy, danceability, mood, year, length, favorites, how often or when you last played a song, and how recently its album was added to the library. Set a track limit and sorting, and watch the live preview. Kima refreshes smart playlists when you save, when you press **Refresh now**, after library scans and once a day. Their songs cannot be reordered or removed by hand; choose **Convert to regular playlist** to edit freely. Play history rules always use the playlist owner's history.

## Party mode (v1.29.0)

On the **Queue** page, open **Party mode**, choose a name, how long the party lasts (1–12 hours), how many open requests each guest may have and whether you approve requests. Kima shows a QR code and link. Guests open it on their phone without an account, search the songs in your library and request them. Accepted songs are added after the current song in your open browser tab. Guests never play music themselves, cannot see other guests' requests and cannot reach anything else in Kima. Use **Make a new link** if the link spreads too far, and **End party** when you are done; the link also stops working at the end time.
