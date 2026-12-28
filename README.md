<div align="center">

<img src="assets/readme-header.svg" alt="Kima Hub — Your music. Your space." width="100%" />

<h3>Your music. Your space. Your server.</h3>

A self-hosted music experience that combines your own library with intelligent discovery,<br />
a calm dark interface, flexible playback and practical tools for managing music.<br />
Run it on your own infrastructure, connect the services you choose, and keep control of your collection.

<br />

[![Stable release](https://img.shields.io/badge/stable-v1.48.14-fca200?style=for-the-badge&labelColor=161618)](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.14)
[![Docker image](https://img.shields.io/badge/image-GHCR-316797?style=for-the-badge&logo=docker&logoColor=white&labelColor=161618)](https://github.com/OxygenGS/kima-hub/pkgs/container/kima-hub)
[![Platforms](https://img.shields.io/badge/Linux-amd64%20%7C%20arm64-6b6b74?style=for-the-badge&labelColor=161618)](https://github.com/OxygenGS/kima-hub/actions/workflows/docker-publish.yml)
[![Languages](https://img.shields.io/badge/UI-EN%20%7C%20NL%20%7C%20DE%20%7C%20FR%20%7C%20ES-8150a1?style=for-the-badge&labelColor=161618)](docs/internationalization.md)
[![License](https://img.shields.io/badge/license-GPL--3.0-555?style=for-the-badge&labelColor=161618)](LICENSE)

**[What's new](#whats-new-in-v1488) · [Quick start](#quick-start) · [Tour](#a-tour-of-kima) · [Features](#features) · [Integrations](#integrations) · [Security](#security-and-release-quality) · [Docs](#documentation)**

<br />

<img src="assets/screenshots/desktop-home.png" alt="Kima Hub Home: a greeting, shortcuts to albums, tracks, Vibe Map and radio, and the floating player playing a track" width="100%" />

<sub>Home — your library, listening and discoveries together, with the floating player docked below</sub>

</div>

> [!NOTE]
> **This is an independent community fork.** OxygenGS Kima Hub builds on [Kima Hub by Chevron7Locked](https://github.com/Chevron7Locked/kima-hub) but is not an official upstream release, and its version numbers follow their own line. The fork publishes its own image, `ghcr.io/oxygengs/kima-hub`. Moving an existing upstream installation to it is a deliberate switch: follow [safe updates](docs/safe-aio-updates.md) with a verified cold backup first.

## What's new in v1.48.14

[**v1.48.14 is available now.**](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.14) Released on **28 December 2026** for native Linux AMD64 and ARM64. Administrator rights for a linked computer; since v1.48.1 a library scan and the daily cleanup of artists without albums no longer collide, since v1.48.2 the vibe map no longer waits for ever for tracks that will not be analysed, since v1.48.3 the enrichment failures are readable in every interface language, since v1.48.4 songs over 2 GiB are filed and a podcast feed with a wrong figure no longer loses new episodes, since v1.48.5 a cast shows the speaker's real volume and another playlist plays on, on the same speaker, since v1.48.6 an imported playlist appears at the start of its import and fills up while the downloads run, since v1.48.7 Previous on a speaker reaches the song before the one the cast started with, since v1.48.8 a cast follows shuffle, repeat and queue changes and Settings takes your own AcoustID user key, v1.48.9 carries Debian's fix for `CVE-2026-150246` in the image, since v1.48.10 an image refuses to start on a database that a newer version has migrated and `:latest` follows the newest stable version, since v1.48.11 a cast plays on when the connection between the server and the speaker drops, since v1.48.12 the server keeps watch over a speaker that is casting and goes on when it stops by itself, since v1.48.13 a failed stream keeps your place, progress bars move while you listen and a whole-artist download is complete, and v1.48.14 closes security holes in podcast feeds and the cover proxy and no longer fails Soulseek downloads while they run.

<table>
<tr>
<td width="58%"><img src="assets/screenshots/desktop-artist.png" alt="An artist page with its popular tracks" width="100%" /></td>
<td width="42%">

**Administrator rights for a linked computer**<br />
When you approve the link of the Kima Hub desktop app as an administrator, a switch lets that computer manage the server. It is off by default and never offered for a phone.

**An approval is for the device you saw**<br />
Approving a link names the device by its pairing number. If another device took its place, nothing is approved.

**The Android app tells you about updates**<br />
The new test version of the app looks for a newer version once a day and says so in the app. It never installs by itself, and a switch turns it off.

</td>
</tr>
</table>

As always, keep a cold `/data` backup before updating.

[All v1.48.14 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.14) · [v1.48.13 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.13) · [v1.48.12 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.12) · [v1.48.11 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.11) · [v1.48.10 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.10) · [v1.48.9 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.9) · [v1.48.8 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.8) · [v1.48.7 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.7) · [v1.48.6 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.6) · [v1.48.5 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.5) · [v1.48.4 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.4) · [v1.48.3 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.3) · [v1.48.2 release notes](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.2) · [Full changelog](CHANGELOG.md) · [Safe updates](docs/safe-aio-updates.md)

<details>
<summary><b>Earlier in v1.31 to v1.47.0: playing on a speaker from the Android app, podcasts and audiobooks in the Android app, music for offline in the Android app, continuing at the same second, hearts for songs and linking an app from Settings, the Cast button instead of Kima Connect, speaker casting, the cast menu on phones, previews in the player, a leaner image, your language on every device, your browser's language, German, French and Spanish, Debian 13, the complete redesign, Appearance and glow, Studio and a new player</b></summary>

[v1.47.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.47.0) let the Android app play on a Cast speaker, in Android Auto and from a widget. [v1.46.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.46.0) gave the Android app podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. [v1.45.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.45.0) let the Android app keep music offline, kept administrator rights away from installed apps and showed the vibe map sooner. [v1.44.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.44.0) let the web app continue a song at the second another device got to and brought the first test version of the Android app. [v1.43.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.43.0) gave songs a heart in the web app, linked apps from Settings with a QR code and made the server ready for the Kima Hub Android app. [v1.42.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.42.0) replaced Kima Connect with the Cast button for speakers and TVs, reconnected songs whose files had moved and fixed over a hundred bugs. [v1.41.2](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.2) played the song you tap on the speaker while casting. [v1.41.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.1) found speakers without setup. [v1.41.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.0) let the Kima server play on Chromecast speakers and TVs and gave Symfonium complete playlists again. [v1.40.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.40.0) made the cast menu fit on phones and kept Subsonic apps playing from song to song. [v1.39.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.39.1) showed a song preview in the player instead of the paused song. [v1.39.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.39.0) dropped Debian's second Python from the image (516 to 495 HIGH scanner findings). [v1.38.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.38.0) saved the interface language to your account, made non-English pages lighter and translated What's New into German, French and Spanish. [v1.37.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.37.0) opened Kima in the browser's language on a first visit, without an English flash. [v1.36.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.36.0) added German, French and Spanish to the interface, each loaded only when someone picks it. [v1.35.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.35.0) moved the all-in-one image to Debian 13 with current system libraries; its first start rebuilds the database's text indexes once (see [safe updates](docs/safe-aio-updates.md#debian-13-base-image-v1350)). [v1.34.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.34.1) put every button in the new style, finished the Dutch translations and updated DOMPurify for a security advisory. [v1.34.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.34.0) brought every page into the new design. [v1.33.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.33.0) put Appearance and Branding on one page and added glow colour, effects and film grain. [v1.32.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.32.0) redesigned Settings. [v1.31.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.31.0) introduced the calm dark design in your Branding color, simpler navigation, the ⌘K command palette, the Studio area and the floating player with Now Playing tabs.

</details>

## Quick start

**Current stable release:** [v1.48.14](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.14)

**Versioned image:** `ghcr.io/oxygengs/kima-hub:v1.48.14`

Kima's all-in-one Docker image includes the web interface, API, PostgreSQL, Redis and audio-analysis services. No separate database, Redis server, Lidarr or Audiobookshelf installation is required to listen to your own music.

**Requirements:** Docker on a compatible Linux AMD64 or ARM64 host, a real existing music directory and sufficient storage and memory for the database, artwork cache and audio analysis. The production Compose example allows 6 GiB RAM and 8 GiB combined memory and swap; resource use depends on library size and analysis settings. NVIDIA acceleration is optional.

### Docker — new installations

```bash
docker run -d \
  --name kima \
  --restart unless-stopped \
  -p 3030:3030 \
  --mount type=bind,source=/absolute/path/to/music,target=/music \
  --mount type=volume,source=kima_data,target=/data \
  ghcr.io/oxygengs/kima-hub:v1.48.14
```

Replace the example music path with your existing library directory. Docker's bind-mount syntax rejects a missing source instead of creating an empty directory. On NAS or DAS storage, independently verify that the intended filesystem is mounted.

Open `http://localhost:3030` on the Docker host, or the appropriate server address from another device on your network. Create the first administrator account and let Kima index and analyze your library. Advanced discovery becomes available as enrichment progresses.

### Docker Compose / Dockge — new installations

Use the [production Compose example](docker-compose.prod.yml) with an explicit image version and an existing music path:

```bash
MUSIC_PATH=/absolute/path/to/music VERSION=v1.48.14 \
  docker compose -f docker-compose.prod.yml up -d
```

For Dockge, use that production Compose file as your new stack and set the same environment variables. The file defaults to the published v1.48.14 image, requires `MUSIC_PATH` and prevents creation of a missing host music directory. The [optional companion stack](docker-compose.server.yml) adds download-management services; it is not required for Kima itself.

| Interface or mount | Purpose |
| :--- | :--- |
| `3030` | Web application and OpenSubsonic client API. |
| `/music` | Your existing music library. |
| `/data` | Database, accounts, generated secrets, settings, processing state and caches. Preserve this entire volume. |

[Complete installation guide](docs/install.md) · [Optional NVIDIA GPU setup](docs/gpu.md) · [Configuration](docs/configuration.md)

### Updating an existing installation

> [!IMPORTANT]
> Do not replace your existing stack with a new-install example. Keep the original Compose/Dockge project name, `/data` volume, media mounts and integration configuration.

1. Record the current image version and configuration privately. Stop data writers and make a **complete cold backup of /data**.
2. Verify restoration into a separate volume. Keep the original backup available for rollback.
3. Select the versioned v1.48.14 image in the same deployment. Pull it and redeploy through your existing Compose or Dockge workflow.
4. Verify login, playback, playlists, library data, downloads and integrations before retiring any old backup.

Do not use `docker compose down -v` to update an existing installation. Reverting a Docker image does not reverse a database migration. If rollback requires the original schema, restore the pre-upgrade data into an independent volume before starting the older image.

[Read the complete backup, upgrade and rollback procedure](docs/safe-aio-updates.md).

## A tour of Kima

Four clear areas — **Home, Library, Discover and Studio** — on desktop and phones, in a calm near-black design where every accent follows the color you choose in [Branding](docs/instance-branding.md) settings.

<sub>The screenshots below use an invented demo library: every artist, album and track name is fictional and all artwork is generated.</sub>

### Studio — make it your sound

Sound Lab, Auto DJ transitions, DJ Studio and Party mode together in one place instead of hidden in menus.

<img src="assets/screenshots/desktop-studio.png" alt="Studio: Sound Lab with the Warm preset and three-band equalizer, Transitions set to Auto DJ, Party mode and DJ Studio" width="100%" />

| Studio tile | What it does |
| :--- | :--- |
| **Sound Lab** | Three-band EQ with Flat, Bass, Voice, Warm and Custom presets, plus night compression, in an experimental desktop audio chain. |
| **Transitions** | Crossfade Off, 2, 4, 6 or 8 seconds, or **Auto DJ**: a fade length per song from Kima's measured intro and outro, silence skipped, tempo and pitch never changed. Optional beat-guided overlap. |
| **DJ Studio** | Prepare a set from your queue by tempo, key and energy. Review it first, then play. |
| **Party mode** | Guests scan a QR code and request songs from your library on their phone. Music only plays on your device; guests never stream audio. |

[DJ Studio and Sound Lab](docs/using-kima.md#dj-studio-and-sound-lab-v1280) · [Auto DJ](docs/using-kima.md#auto-dj-crossfades-v1290) · [Party mode](docs/using-kima.md#party-mode-v1290)

### Now Playing and the floating player

A floating player with quick Studio buttons follows you through the app. Expand it into **Now Playing** with **Queue, Lyrics, Sound and DJ** tabs. Phones get a smaller mini player.

<img src="assets/screenshots/desktop-now-playing.png" alt="Now Playing: large artwork, transport controls and the Queue tab with the songs coming up next" width="100%" />

### Find anything with ⌘K

Press **⌘K** or **Ctrl+K** (or **/**) anywhere to find music or start an action such as Party mode.

<img src="assets/screenshots/desktop-command-palette.png" alt="Command palette with actions, matching albums, tracks and playlists, and settings shortcuts" width="100%" />

### Your library, beautifully organized

Explore artists, albums, tracks, personal collections and playlists without losing ownership of your files. Search your local library and discover music beyond it. Review listening statistics, recently added albums, favorites and personalized recommendations.

<table>
<tr>
<td width="50%" align="center"><img src="assets/screenshots/desktop-library.png" alt="Collection with album artwork in a grid" width="100%" /><br /><sub>Your collection</sub></td>
<td width="50%" align="center"><img src="assets/screenshots/desktop-album.png" alt="Album page with artwork, play controls and the track list" width="100%" /><br /><sub>Album detail and tracks</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="assets/screenshots/desktop-artist.png" alt="Artist page with play, shuffle, artist radio and popular tracks" width="100%" /><br /><sub>Artist pages</sub></td>
<td width="50%" align="center"><img src="assets/screenshots/desktop-mood-mixer.png" alt="Mood Mixer with upbeat, energetic, calm, melancholic and intense moods" width="100%" /><br /><sub>Mood Mixer — shape your session</sub></td>
</tr>
</table>

### Discover your next favorite

**Kima Flow** is a simple way to discover music that is already in your library. Choose **My favorites**, **A bit of both** or **Surprise me**, tune Energy and Discovery, and preview a personalized mix before you start playback.

| Discovery feature | How it works |
| :--- | :--- |
| **Continuous Flow** | Extend a Flow queue as it runs low. Manual queue edits or switching listening mode stop automatic continuation without pausing music. |
| **Music DNA** | Give individual tracks reversible **More like this** or **Less like this** feedback. Preferences are private to each account. |
| **Discovery Radar** | On request, find similar artists beyond your playable library. |
| **Album Spotlight** | Preview source-backed albums or EPs from newly discovered artists. |
| **Library Radio & Mood Mixer** | Start genre, decade, favorite or mood-based listening sessions. |

Flow never starts playback merely because the server suggests a mix. Continuous Flow requires the originating browser to remain open. Radar and Album Spotlight never start downloads automatically.

For deeper exploration, the original **3D Vibe Map** remains available. Use Match Vibe, Similar, Song Path and Blend to find connections between tracks or shape a listening journey.

<img src="assets/screenshots/desktop-vibe.png" alt="The 3D Vibe Map: tracks shown as stars grouped by mood, with Song Path and Blend tools" width="100%" />

[Explore Flow and Vibe](docs/using-kima.md#kima-flow-v1260)

### Podcasts and audiobooks

Subscribe to podcasts, resume episodes and connect your Audiobookshelf library. Audiobook playback saves your listening position back to Audiobookshelf and supports the adjustable playback speed introduced in v1.27.0.

### Desktop, mobile and TV

Use responsive desktop and mobile layouts, install Kima as a PWA through a compatible browser, or use the dedicated television-browser layout. No separate native Kima mobile application is required.

### Apps

Kima works fully in a browser. For those who want an installed app there are two, both **pre-release test versions** and both clients of the server you already run:

| App | What it is | Guide |
| :--- | :--- | :--- |
| **Kima Hub for Android** | A native app that links to your server as a device and plays your library in the background, offline, in Android Auto and on a speaker. Published as a signed APK. | [Android guide](docs/apps/android.md) |
| **Kima Hub for desktop** | Your server's web interface in its own window on Windows, macOS and Linux, with a tray icon and media keys. The builds are unsigned; macOS and Linux are previews. | [Desktop guide](docs/apps/desktop.md) |

Downloads are on the [releases page](https://github.com/OxygenGS/kima-hub/releases), under names that start with `android-v` and `desktop-v`. What the apps store and send is in the [privacy policy](PRIVACY.md#the-apps).

<table>
<tr>
<td width="33%" align="center"><img src="assets/screenshots/mobile-home.png" alt="Phone: Home with the mini player and the tab bar" width="100%" /></td>
<td width="33%" align="center"><img src="assets/screenshots/mobile-now-playing.png" alt="Phone: Now Playing with Queue, Lyrics, Sound and Auto DJ" width="100%" /></td>
<td width="33%" align="center"><img src="assets/screenshots/mobile-studio.png" alt="Phone: Studio with Sound Lab" width="100%" /></td>
</tr>
<tr><td align="center"><sub>Home and mini player</sub></td><td align="center"><sub>Now Playing</sub></td><td align="center"><sub>Studio</sub></td></tr>
</table>

**Play on your speakers.** The Cast button plays your queue on Chromecast speakers and TVs from the Kima server; your phone or browser is the remote.

[Casting to speakers and TVs](docs/install.md#casting-to-speakers-and-tvs) · [Mobile and TV](docs/using-kima.md#on-a-phone-or-a-tv)

## Features

| Area | Available in the published stable release |
| :--- | :--- |
| **Playback** | Queue, shuffle, repeat, lyrics, radio, sleep timer, keyboard shortcuts and selectable streaming quality. |
| **Music library** | Local audio files, artist and album pages, collections, search, metadata enrichment and personal statistics. |
| **Playlists** | Private or public playlists, drag-to-reorder, share links, supported URL imports and M3U imports. |
| **Discovery** | Flow, Continuous Flow, Music DNA, Discovery Radar, Album Spotlight, Vibe Map, Song Path, Blend and Mood Mixer. |
| **Media** | Podcast subscriptions, optional Audiobookshelf playback, audiobook speed and progress synchronization. |
| **Speakers and TVs** | Server-side casting to Google Cast speakers and TVs, found on the home network without setup, with play, pause, skip, seek and volume. |
| **Downloads** | Per-account download history, optional Lidarr album requests, built-in Soulseek or external slskd, and import-status review. |
| **Library maintenance** | Library Doctor, Library Guardian, Smart Download Inbox, missing artwork repair and reversible supported album associations. |
| **Administration** | Separate accounts and roles, 2FA, client keys, branding, storage and enrichment controls, English/Dutch language selection. |
| **Client compatibility** | OpenSubsonic, including compatible clients such as Symfonium and Feishin. |

### Settings Studio

Settings are organized into **Personal, Appearance, Downloads & Services, Music Library, and Administration**. Find settings through desktop navigation search or mobile category selection. Only authorized administrators can change server-wide settings and integrations.

[Settings Studio and configuration](docs/configuration.md) · [Appearance preferences](docs/using-kima.md#appearance-preferences-v1270) · [User permissions](docs/user-permissions.md)

### Library maintenance without automatic destructive actions

- **Library Doctor:** on-demand reports of indexed missing or corrupt tracks, missing artwork and review candidates.
- **Library Guardian:** admin-only evidence for possible duplicate recordings using indexed metadata, duration and acoustic evidence. It does not delete files, retag songs or prove byte-identical duplicates.
- **Smart Download Inbox:** review qualifying import and album associations; supported reversible database-only corrections remain explicit user actions.
- **Artwork repair:** bounded repair of missing covers and artist pictures, preserving manually chosen artwork.
- **Redis recovery:** read-only diagnostic guidance; persistent data is never automatically wiped to recover a startup failure.

[Library Doctor and Guardian](docs/library-doctor.md) · [Administration](docs/administration.md) · [Redis recovery](docs/redis-recovery.md)

## Integrations

Configure integrations from Settings Studio. Each is optional; Kima can serve a local music library without external download services.

| Service | Purpose |
| :--- | :--- |
| **Lidarr** | Request albums and follow your existing library-import workflow. |
| **Soulseek / slskd** | Search for individual tracks with the built-in client or an external slskd server. |
| **Audiobookshelf** | Access audiobook and podcast libraries and save listening position. |
| **OpenSubsonic** | Connect compatible clients using per-client keys from **Settings → Native Apps**. |
| **ListenBrainz** | Optional scrobbling and listening-related recommendations. |
| **Fanart.tv / AcoustID** | Optional artwork enrichment and audio identification. |

Playlist imports support M3U and links from supported music providers; tracks are matched to your library, with missing entries handled through configured services. Availability depends on providers and your permissions. Music requests and downloads should only be used for material you are authorized to obtain.

The experimental Downtify connector was retired in v1.21.0. Previously imported music and historical database records are preserved; a separate Downtify service is no longer required.

[Integration guide](docs/integrations.md) · [OpenSubsonic and native clients](docs/subsonic.md) · [Privacy](PRIVACY.md)

## Security and release quality

The versioned v1.48.14 image has completed the [native AMD64/ARM64 preflight](https://github.com/OxygenGS/kima-hub/actions/runs/52406729680), [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/52408500481) and [multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/52408527779).

The tested source also passed backend/frontend checks, Security E2E, real-browser EN/NL playback, EN/NL/DE/FR/ES language loading and DJ timing checks, database migration and recovery, and actual historical upstream-image upgrade and rollback on synthetic test data. These tests are not a guarantee for every real installation or external service.

**Residual vulnerabilities remain:** the native v1.48.14 preflight reported **99 HIGH / 3 CRITICAL** findings on both AMD64 and ARM64, with no scanner-listed patched version; that is 11 fewer than v1.48.13, because curl and gnupg and what only they needed are no longer in the image, and the three CRITICAL findings are the same (v1.48.13: 110 HIGH / 3 CRITICAL, of which 14 were new Debian advisories without a fix, 12 in the Kerberos libraries and 2 in SQLite; v1.48.10 through v1.48.12: 96 HIGH / 3 CRITICAL; v1.48.9: 92 HIGH / 3 CRITICAL a day earlier, with the same packages; v1.42.0 through v1.48.8: 90 HIGH / 3 CRITICAL when they were published; Debian has listed advisories since, and v1.48.9 carries the two of them that have a fix, `CVE-2026-150246` in `passwd` and `login.defs`); since v1.42.0 the image builds on Debian 13.8, whose updated packages no longer carry most earlier findings, including the FFmpeg `CVE-2026-135736` entries (v1.40.0 through v1.41.2: 495 HIGH / 12 CRITICAL; v1.39.0 and v1.39.1: 495 HIGH / 10 CRITICAL; v1.35.0 through v1.38.0: 516 HIGH / 10 CRITICAL; v1.39.0 removed Debian's second Python) (v1.34.1 on Debian 12: 553/552 HIGH, 17 CRITICAL). v1.36.0 through v1.38.0 change only application code and v1.39.0 only drops Python 3.13, v1.39.1 changes only frontend code, v1.40.0 through v1.48.8 change application code only, v1.48.9 only rebuilds the layer that upgrades the Debian base, v1.48.10 changes the start script and application code, v1.48.11 through v1.48.13 change application code only, and v1.48.14 removes curl and gnupg from the image; v1.35.0 moved the OS layer from Debian 12 to Debian 13. The three CRITICAL findings in v1.48.14 are `CVE-2026-6653` in libxml2, which has no fix yet; and two advisories, `CVE-2026-115490` and `CVE-2026-116375`, in Debian's Mbed TLS crypto library `libmbedcrypto16` (affected, no fix yet). Those two also apply to earlier images. Publication and passing policy checks do not establish that the findings are safe or unreachable.

Use a versioned image, restrict unnecessary public exposure, keep the host and reverse proxy updated, protect credentials, and verify separately restorable cold backups. `:latest` follows the newest stable release from v1.48.10 on; a versioned tag keeps an installation on the release you chose. Publishing a release never upgrades existing installations on its own.

[Image-security report](docs/image-security.md) · [Security policy](SECURITY.md) · [Privacy policy](PRIVACY.md) · [Safe AIO updates](docs/safe-aio-updates.md)

## Documentation

| Getting started | Operating your server |
| :--- | :--- |
| [Installation and upgrades](docs/install.md) | [Settings Studio and configuration](docs/configuration.md) |
| [Using Kima](docs/using-kima.md) | [Administration](docs/administration.md) |
| [Integrations](docs/integrations.md) | [Library health and repairs](docs/library-doctor.md) |
| [OpenSubsonic clients](docs/subsonic.md) | [Image security](docs/image-security.md) |
| [Speakers and TVs](docs/install.md#casting-to-speakers-and-tvs) | [Backup and rollback](docs/safe-aio-updates.md) |
| [English and Dutch](docs/internationalization.md) | [Redis recovery](docs/redis-recovery.md) |
| [User permissions](docs/user-permissions.md) | [Optional GPU acceleration](docs/gpu.md) |
| [Branding](docs/instance-branding.md) | [Development](docs/development.md) |
| [Changelog](CHANGELOG.md) | [Upstream compatibility](docs/upstream-compatibility.md) |
| [Android and desktop apps](docs/apps/README.md) | [Privacy](PRIVACY.md) |

## Contributing and license

Contributions and reproducible bug reports are welcome. See [contributing](CONTRIBUTING.md) and [issues](https://github.com/OxygenGS/kima-hub/issues). Do not include server addresses, credentials, database backups or private installation details in public reports.

Licensed under [GNU GPL v3.0](LICENSE). Original contributions and third-party components remain with their respective owners; see the [audio model notices](services/audio-analyzer/models/LICENSE-upf-models).

---

<div align="center">

<img src="assets/kima-mark.svg" alt="Kima" width="56" />

**Your music. Your space. Your server.**

[Releases](https://github.com/OxygenGS/kima-hub/releases) · [Install](docs/install.md) · [Changelog](CHANGELOG.md)

</div>
