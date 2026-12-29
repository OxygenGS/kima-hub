# Install OxygenGS Kima Hub

**Current version:** [v1.48.14](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.14) — published 28 December 2026: security fixes for podcast feeds, the cover proxy and sign-in, Soulseek downloads that are no longer failed while they run, a faster library scan and a leaner image; no migration. [v1.48.13](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.13): a failed stream keeps your place, progress bars move while you listen, a whole-artist download is complete and the audio analyzer stops cleanly; no migration. [v1.48.12](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.12): the server keeps watch over a speaker that is casting, and goes on with the next song when the speaker gives up on a song or falls silent; no migration. [v1.48.11](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.11): a cast plays on when the connection between the server and the speaker drops, where the playlist used to stop after a while; no migration. [v1.48.10](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.10): the image refuses to start on a database that a newer release has migrated, and `:latest` follows the newest stable release; no migration. [v1.48.9](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.9): the image carries Debian's fix for `CVE-2026-150246` in `passwd` and `login.defs`, and Kima itself is unchanged; no migration. [v1.48.8](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.8): a cast follows shuffle, repeat and queue changes, and Settings takes your own AcoustID user key, which AcoustID requires from 1 January 2027; one additive migration. [v1.48.7](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.7): while casting, Previous reaches the song before the one the cast started with, and two lists picked quickly no longer restart the speaker with the older one; no migration. [v1.48.6](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.6): an imported playlist appears at the start of its import and fills up while the downloads run; no migration. [v1.48.5](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.5): a cast shows the speaker's real volume, and another playlist picked while casting plays on, on the same speaker; no migration. [v1.48.4](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.4): songs over 2 GiB are filed, a podcast feed with a wrong figure no longer loses new episodes, and a server fault is no wrong password; one migration. [v1.48.3](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.3): enrichment failures are readable and AcoustID is not asked again for a request it refused; no migration. [v1.48.2](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.2): the vibe map no longer waits for tracks that will not be analysed; no migration. [v1.48.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.1): a library scan and the cleanup of artists without albums no longer collide, which could leave a song or a new album out until the next scan; no migration. [v1.48.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.48.0): an administrator can give a linked Kima Hub desktop app administrator rights, and an approval names the device by its pairing number; no migration. [v1.47.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.47.0): the server gives the Kima Hub Android app what it needs to play on a Cast speaker and to control it, and says why when casting fails; no migration. [v1.46.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.46.0): the server gives the Kima Hub Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar, and podcast progress is checked before it is saved; no migration. [v1.45.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.45.0): the Kima Hub Android app can keep music offline and an administrator decides who may, installed apps never get administrator rights, and the vibe map appears sooner; three additive migrations. [v1.44.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.44.0): the web app continues a song at the second another device got to, and a first signed test version of the Kima Hub Android app is on the releases page; no migration. [v1.43.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.43.0): songs get a heart in the web app (the same likes Subsonic apps show as stars), an app is linked from Settings → Native Apps with a QR code instead of your password, the device list names the app behind each key, and the server is ready for the Kima Hub Android app, which was not published yet; one additive migration (two nullable columns on `ApiKey`). [v1.42.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.42.0): Kima Connect is replaced by the Cast button for speakers and TVs, songs whose files moved or were renamed play again, and over a hundred bugs are fixed; no migration. [v1.41.2](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.2): while casting, the song you tap plays on the speaker; speakers are also found when Kima is opened on its own domain; player menus open over the side panel; no migration. [v1.41.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.1): speakers show up in the cast menu without setup. [v1.41.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.0): the Kima server plays on Chromecast speakers and TVs, like Spotify Connect (see [Casting to speakers and TVs](#casting-to-speakers-and-tvs)), and Subsonic apps such as Symfonium see every song in playlists again; one additive migration (`CastDevice`). v1.40.0 made the cast menu fit on phones and kept Subsonic apps playing from song to song. v1.39.1 showed song previews in the player; v1.39.0 made a leaner image without Debian's second Python (495 instead of 516 HIGH scanner findings); no migration and no functional change. v1.38.0 saved the interface language to your account, made non-English pages lighter and translated What's New into German, French and Spanish, with one additive migration for the language column. v1.37.0 opened Kima in the browser's language on a first visit, without an English flash. v1.36.0 added German, French and Spanish to the interface, with each language loaded on demand. v1.35.0 moved the image to Debian 13; the first start rebuilds the database's text indexes once (see [safe updates](safe-aio-updates.md#debian-13-base-image-v1350)). v1.34.1 put buttons in the new design, finished the Dutch translations and updated DOMPurify. v1.34.0 brought every page into the new design. v1.33.0 added one Appearance page (including Branding) and a choice of glow colour, effect and film grain. v1.32.0 redesigned the Settings area and added expandable Library and Discover menus. v1.31.0 introduced the redesign with Branding-colored design, simpler navigation, a command palette, the Studio area and a new player. v1.30.0 was a quality release with smoother playback, faster library pages, security hardening and fixes. v1.29.0 added Auto DJ crossfades, volume leveling, Artwork Studio, smart playlists and party mode. v1.28.0 (1 December 2026) This release adds Playlist Studio (private copies, custom covers, server-side search and pagination), DJ Studio set preparation with measured cues, the experimental desktop Sound Lab and optional crossfades. Flow and Music DNA remain available; Kima Connect was removed in v1.42.0.

The published all-in-one image is `ghcr.io/oxygengs/kima-hub:v1.48.14` for **linux/amd64** and **linux/arm64**. The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/52406729680), [explicit release approval](https://github.com/OxygenGS/kima-hub/actions/runs/52408500481) and [native Docker publisher](https://github.com/OxygenGS/kima-hub/actions/runs/52408527779) succeeded. Publication does not upgrade running installations automatically, and `:latest` follows the newest stable release from v1.48.10 on.

**Existing installations:** Keep the original Compose/Dockge project, explicit image pin, music/download mounts and persistent `/data` volume. v1.29.0 adds smart-playlist columns and party tables; v1.28.0 added two additive tables (custom playlist covers and DJ cue profiles); v1.26.0 added an additive Music DNA Prisma database migration. Stop data writers, make a **complete cold backup** of `/data` and verify a restore into a separate volume before upgrading. Reverting the Docker image does not reverse a database migration. [Safe update and recovery](safe-aio-updates.md).

The all-in-one container includes the web UI, API, PostgreSQL, Redis and audio-analysis services. Lidarr, Soulseek and compatible OpenSubsonic clients remain optional. The Downtify connector was retired in v1.21.0; historical database records may remain.

## Fresh install

You need Docker, an existing music folder and space for the persistent `/data` volume. Replace `/absolute/path/to/music` with the host directory containing your audio files.

```bash
docker run -d \
  --name kima \
  -p 3030:3030 \
  -v /absolute/path/to/music:/music \
  -v kima_data:/data \
  --restart unless-stopped \
  ghcr.io/oxygengs/kima-hub:v1.48.14
```

Open `http://localhost:3030` on the Docker host, finish setup and create the administrator account. If connecting from a different computer, use your server's appropriate address.

| Path or port | Purpose |
| :--- | :--- |
| `/music` | Mounted library; preserve the correct host music path when upgrading. |
| `/data` | Database, users, generated secrets, configuration, processing state and cached artwork. **Back up the entire volume.** |
| `3030` | Web and OpenSubsonic client API. Internal services do not need separate public ports. |

**Soulseek download permissions:** v1.16.1 creates a narrowly writable `/music/Singles/Kima Downloads` import directory for the backend when possible. The rest of `/music` remains unchanged. If the host mount is read-only or prevents creating/chowning that folder, grant the container's backend user limited write access to this specific import directory; never recursively make the whole music collection writable.

### Docker Compose / Dockge

Use the repository's [production Compose file](../docker-compose.prod.yml) for the all-in-one stack. The [server Compose file](../docker-compose.server.yml) includes optional download-management companions; review its extra services and additional music/download mounts before deploying. **The optional full-stack example adds separate download services.** Its default Kima image is the published, versioned v1.48.10 release. Explicitly pin `VERSION` to your chosen version. It also requires an explicit existing `MUSIC_PATH` for Kima. Review the extra download-service mounts separately before using it. Existing installations should preserve their own pinned tag until their backup/restore is verified.

For a **new** production Compose installation, explicitly set `VERSION=v1.48.14` for the current published stable image. Compose uses a versioned fallback (never `:latest`). Set `MUSIC_PATH` to an existing **absolute path** to the intended music filesystem; Compose rejects a missing setting and does **not** create a missing host folder. For a NAS/DAS, independently confirm the correct disk or share is mounted: an existing but empty directory is not proof of storage identity.

For an **existing** installation, continue pinning its exact image tag in `VERSION`, and preserve its Compose project name, `/data` and `/music` mounts. Do not let a changed example version trigger an upgrade before backup and restore validation:

```bash
MUSIC_PATH=/absolute/path/to/music VERSION=v1.48.14 docker compose -f docker-compose.prod.yml up -d
```

Minimal standalone Compose example:

```yaml
services:
  kima:
    image: ghcr.io/oxygengs/kima-hub:v1.48.14
    ports:
      - "3030:3030"
    volumes:
      - /absolute/path/to/music:/music
      - kima_data:/data
    restart: unless-stopped

volumes:
  kima_data:
```

This release does not include the retired Downtify external-provider staging overlay. Keep normal Lidarr and Soulseek mounts configured separately; do not mount a download directory inside Kima merely to recreate a removed integration.

For source development use [development.md](development.md); the general `docker-compose.yml` runs source services instead of the published all-in-one image.

## Updating an existing installation

**Back up and verify a restore before updating.** An existing installation's database may undergo migrations, and reverting a Docker tag does not reverse them.

1. Privately record the running image version, deployment configuration, Compose project name and volume mounts. Never post installation-specific values to this repository.
2. Stop the current stack and make a **cold, complete backup** of its original `/data` volume, including secrets, plus the Compose/environment configuration.
3. Verify an independent restore into a **different** volume. Keep the pre-upgrade original and backup intact for rollback.
4. Once the pre-upgrade backup and independent restore are verified, select the published `ghcr.io/oxygengs/kima-hub:v1.48.14` image in the existing deployment without changing its music mount, `/data` volume or Compose project identity. Test with a separate non-production copy where possible.
5. After updating, verify accounts, music playback/seek, playlists, user permissions, client authentication and language settings. If rolling back after a migration, restore the independent **pre-upgrade data backup** before starting the older image.

**Database migration note:** v1.48.14, v1.48.13, v1.48.12, v1.48.11, v1.48.10 and v1.48.9 add no migration. v1.48.8 adds one additive migration: a nullable `acoustidUserKey` column on `SystemSettings`; older images ignore it, but rolling back still means restoring the pre-upgrade `/data` copy. v1.48.7, v1.48.6 and v1.48.5 add no migration. v1.48.4 adds one migration that changes `Track.fileSize`, `PodcastEpisode.fileSize` and `TrackDjCue.sourceSize` to `BIGINT`; it rewrites the `Track` table once at the first start, and rolling back means restoring the pre-upgrade `/data` copy. v1.48.3, v1.48.2, v1.48.1, v1.48.0, v1.47.0 and v1.46.0 add no migration. v1.45.0 adds three additive migrations: a `canKeepOffline` column on `User`, the one-row `LibraryRevision` table and a `scope` column on `ApiKey`; older images ignore them, but rolling back still means restoring the pre-upgrade `/data` copy. v1.44.0 adds no migration. v1.43.0 adds one additive migration: two nullable columns, `clientType` and `clientVersion`, on `ApiKey`. Rolling back means restoring the pre-upgrade `/data` copy, as described in [safe updates](safe-aio-updates.md). v1.42.0, v1.41.2 and v1.41.1 add no migration. v1.41.0 adds one additive migration, the `CastDevice` table for speakers added by address; older images ignore it. v1.40.0, v1.39.1 and v1.39.0 add no migration. v1.38.0 adds one additive migration: a nullable `language` column on user settings; older images ignore it, but rolling back still means restoring the pre-upgrade `/data` copy. v1.37.0 and v1.36.0 add no Prisma migration and change only the interface. v1.35.0 adds no Prisma migration but rebuilds PostgreSQL's text indexes once on its first start (Debian 13 C library); rolling back afterwards requires the pre-upgrade `/data` copy. v1.34.1, v1.34.0, v1.33.0, v1.32.0 and v1.31.0 add no migration. v1.30.0 adds three migrations: blank metadata overrides become NULL, Postgres JIT is turned off for the Kima database, and two indexes are added. v1.29.1 adds no migration. v1.29.0 adds two additive migrations (smart-playlist columns and party tables). v1.28.1 and v1.28.2 add no migration. v1.28.0 adds the additive `PlaylistCustomCover` and `TrackDjCue` tables. v1.26.0 added a private Music DNA feedback table. A complete pre-upgrade `/data` backup and verified independent restore are essential. v1.20.0 adds native import cursor, ledger and optional Lidarr-hand-off fields; v1.19.0 added the `DowntifyIntegration` table, and v1.18.0 added the `SpotifyDownloadIntent` and dispatch-claim migrations. Earlier versions also introduced reversible album links and search indexes. When upgrading from before v1.14.0, the earlier PostgreSQL `pg_trgm` extension and three search indexes may still need to be created. Allow disk space and I/O time, particularly with large libraries.

Follow the complete [safe all-in-one backup and rollback guide](safe-aio-updates.md). Its named-volume commands apply only to named Docker volumes, not arbitrary host-directory bind mounts. **Never use `docker compose down -v`** when the application data must be retained.

## Download sources

Configure supported Lidarr and Soulseek integrations through **Settings**. The **Downloads** page displays Kima's own download history. Retired external importer records are not deleted or migrated. See [integrations](integrations.md) for setup.

## Recover missing images after updating

Administrators can go to **Settings → Artwork** and initiate:

- **Repair missing album covers:** at most **200 albums** per round, using embedded artwork, local cover/folder/front/album images and existing trusted external providers.
- **Repair missing artist photos:** at most **100 artists** per round, with local `artist.*` images and existing external providers.

Each control displays progress and a continuation option if more candidates remain. Good existing images, manually chosen artwork and music files are preserved. The normal music scanner does not need to rescan unchanged files; artwork repair is a separate manual action. Batch progress resets after an API restart, and providers may not have a picture for every item.

## Native music applications

Symfonium and Feishin already had upstream support. The fork improves modern authentication and Symfonium synchronization so newly generated keys work with **Legacy Authentication disabled**, and Symfonium can work with **Compatibility Mode disabled**.

Create a new API key under **Settings → Native Apps** for each client; use the appropriate Kima username and new key in the client. Older keys may require replacement for salted-token authentication. Read [OpenSubsonic client setup](subsonic.md) for exact methods and troubleshooting.

## Casting to speakers and TVs

Kima can play your queue on Google Cast speakers and TVs (Chromecast, or "Chromecast built-in" on soundbars and TVs). The Kima server plays on the speaker itself, the way Spotify Connect does: your phone or browser is only the remote, so music keeps playing when the phone sleeps or leaves, and it works from any browser, iPhones included. Open the cast menu next to the player and choose a speaker under **Speakers and TVs**.

- **Finding speakers.** Nothing to set up. When you open the menu, Kima searches the home network your phone or computer is on for Google Cast devices, also when the container runs on Docker's default bridge network. When you open Kima on your own domain (through a tunnel or proxy), it tries the networks home routers use by default and remembers where it found your speakers. It takes a few seconds the first time. If a speaker still does not show up, check that it is switched on and on the same network. An admin can also add it by its IP address under **Speaker not listed?** (the Google Home app shows the address under the speaker's settings, Device information). Only private-network addresses are searched or can be added.
- **The address the speaker plays from.** The speaker downloads the music from the address you opened Kima on, so this usually just works. Cast devices use their own DNS servers and accept only certificates from a public authority, so a name that resolves only inside your home, or a self-signed certificate, does not work for them. Only in that case set `CAST_MEDIA_URL` to an address the speaker can reach, for example `http://YOUR_KIMA_SERVER_IP:3030` (the server's address on your home network), and restart Kima.
- **What can be cast.** Songs from your library. Files in formats every Cast device plays (MP3, FLAC, Ogg/Opus, WAV, AAC) are sent as they are; other formats as a 320 kbps MP3. Podcasts and audiobooks cannot be cast yet.

## Release and security notes

| Channel | Image | Recommendation |
| :--- | :--- | :--- |
| Stable | `ghcr.io/oxygengs/kima-hub:v1.48.14` | Versioned production release; pin a tag or immutable digest. |
| Historical test images | Older explicitly pinned `prerelease-…` tags, if retained | Unsupported test artifacts; do not treat as stable. |
| `:latest` | The newest stable release, from v1.48.10 on | A pull updates to whatever is newest. Back up `/data` first; use a versioned tag to decide yourself when to update. |

The [v1.48.14 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/52406729680), [explicit security approval](https://github.com/OxygenGS/kima-hub/actions/runs/52408500481) and [multi-architecture publication](https://github.com/OxygenGS/kima-hub/actions/runs/52408527779) all succeeded. Residual HIGH and CRITICAL advisories remain; automatic scanner success and explicit approval do not establish that an image is vulnerability-free. See the [image security report](image-security.md) and the exact release's native preflight for risk guidance.

[Native preflights](https://github.com/OxygenGS/kima-hub/actions/workflows/v112-native-preflight.yml) · [All releases](https://github.com/OxygenGS/kima-hub/releases) · [GHCR image](https://github.com/OxygenGS/kima-hub/pkgs/container/kima-hub) · [Safe updates](safe-aio-updates.md)
