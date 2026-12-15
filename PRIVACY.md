# Privacy

Kima is software that runs on your machine. This page explains what the current OxygenGS fork stores locally, when optional integrations communicate externally, and what is not collected by the fork maintainer.

## Nothing is collected, by design

The fork does not include maintainer-operated telemetry, crash reporting, a sign-in service or a license checker. Your app installation does not send listening histories to the OxygenGS maintainer. Optional third-party integrations and public sharing are separate and must be evaluated by the operator.

Accounts in Kima are local to your instance. User records, password hashes, sessions and two-factor secrets are stored in your instance's persistent data, not in a maintainer-operated account service. There is no external OxygenGS sign-in, license activation or user registration endpoint.

The exceptions are the boring infrastructure kind: pulling the Docker image counts as a download from GitHub Container Registry (GHCR), and this repository counts GitHub traffic the way any project's does. That is all I get from your installation, and it's the same for every download of any open-source software.

## What your server talks to, and why

Kima reaches out to third-party services for features you use, the same way your current streaming apps do. These calls go out from your machine, so your IP address travels with them like it does with any website visit:

| Service | Why Kima calls it | What goes out |
|---|---|---|
| MusicBrainz, Wikidata, Wikipedia | Album/artist metadata, genres, biographies | Artist and album names, MBIDs, ISRCs |
| Cover Art Archive, Deezer image CDN | Album artwork | Album names, MBIDs |
| AcoustID | Identifying files with missing tags | An audio fingerprint of the file plus its claimed name |
| LRCLIB | Lyrics | Track, artist, album, duration |
| ListenBrainz | Similar artists and scrobbling | Only if you connect your account; then your plays, to your own account |
| iTunes | Podcast search | Your search text |
| Deezer, Spotify, YouTube | Playlist import and previews | Only the playlist links you paste, using credentials you supply |
| Lidarr, Soulseek, Audiobookshelf | Downloads and audiobooks | Your own servers, your own network |

Every one of these calls is a lookup: a name, a fingerprint, a playlist link. Your listening data can leave the installation through a service you deliberately connect, scrobbling you enable, or the optional bearer-protected public vibe feed. Play history and your library listing stay in your database everywhere else. Metadata enrichment can be paused per source in settings, and features you never touch (podcasts, imports, scrobbling) never make a call.

Your browser also fetches some album art directly from remote CDNs when the artwork shown came from Deezer or the Cover Art Archive. Same story: an image request from your browser to a public CDN, carrying the album it's for.

## What is stored, and where

Everything Kima knows lives in your database, on your machine: your library, play counts, playlists, sessions, and the service credentials you choose to store (encrypted at rest with a key that lives in your config, nowhere near me). The `/api/metrics` endpoint exists for monitoring tools you run yourself; it serves your machine and talks to nobody. Backups, retention, and who else sees any of it are entirely yours.

One consequence of Kima being software you run: if you host it for family, friends, or the public, you are the data controller for that instance. Access, retention, and deletion are yours to administer, and this policy binds them to nobody else.

## Optional public sharing

An administrator can explicitly enable the **public vibe feed** (`KIMA_PUBLIC_VIBE`) with a bearer token and a selected account. If enabled, requests bearing that token can access the configured user's library-map and live-listening data. This feature is off by default. Only enable it for a recipient and network you trust, and keep its token private.

## The apps

Kima Hub has an Android app and a desktop app ([guides](docs/apps/README.md)). Both are clients of your own server. Neither contains analytics, crash reporting, advertising, an advertising id, Google Play Services, Firebase or a push service, and neither sends anything to me. Both are test versions; this section describes Android app 0.7.5-beta.1 and desktop app 0.5.2-beta.1.

### The Android app

**What it stores on the phone**, all of it in the app's own storage, which other apps cannot read:

- The server's address, your user name and the device's name.
- A key of its own for your server. It is saved encrypted, with a key that lives in the Android Keystore and cannot be read out. Your password is never stored: with the password sign-in it is used once to obtain that key.
- The fingerprint of a certificate you accepted, if your server uses one of its own.
- A cache of the library's lists and covers, the queue, your settings, and the listening positions in episodes and books until the server has them.
- What you downloaded for offline listening: the audio files and their covers.
- What waits to be sent while there is no connection: likes, plays and playlist changes.
- Small copies of covers for a car's screen.
- For the look for updates: whether it is on, when it last asked, which newer version it found and which notice about one you closed. A downloaded update waits in the app's cache until Android has installed it, and is deleted when the app next starts.

Android's cloud backup and device-to-device transfer are switched off for all of it. The playback diagnosis under Settings is kept in memory only, names no server, account, key or track, and goes nowhere unless you copy or share it yourself.

**What it sends, and to whom:**

| To | What |
|---|---|
| Your server | What any client sends: requests for lists, covers and audio, which track you listened to and for how long, likes and playlist changes, the place in an episode or a book, and the device's name as you typed it. Each request also names the app and its version, which the server shows in your list of linked devices |
| Your server, for speakers | When you open the list of speakers: the phone's own address on the Wi-Fi (only an address of a home network, and nothing on mobile data or through a VPN), so the server looks for speakers on that network. When you pick one: the address the phone reaches the server at |
| The speaker or TV | Nothing from the phone. The server plays to the speaker, and the speaker fetches the audio from the server |
| A car, a watch and the system | What plays (title, artist, cover), as for any media app. The library as a list to browse goes only to Android Auto, the Google app, Wear OS and the system, each checked by the certificate it is signed with. Covers for them are handed out by the app under names made on the phone; the server's address and the key never leave the app that way |
| The home screen | The widget and the quick-settings tile show the title, the artist and the cover of what is queued, to whoever can see the screen |
| Publishers of pictures | Some covers of podcasts and of Release Radar are addresses at their publisher, not on your server. The phone fetches those pictures there directly, as your browser does in the web app. Such a request carries your IP address and the app's name and version, never the key. It only happens when you open those pages |
| GitHub, for updates | While *Look for updates* is on under Settings (it is on at first), the app asks GitHub for this repository's public list of releases, at most once a day, when you open the app and there is a connection. The request names the app and its version and nothing else: no key, no account, no cookie, and nothing about you or your server. GitHub sees your IP address, as with any visit. The app only reads the answer and tells you when a newer version exists. Only when you tap *Update* does it download that release's APK and its checksum from GitHub, again with nothing about you or your server, and hand it to Android, which asks you to confirm. *View on GitHub* opens the release's page in your browser, which is then a visit of your own. Turn the switch off and the app does not contact GitHub, except when you tap *Look now*, which makes the same request once |
| Anyone else | Nothing. The app does not contact me |

Notifications come without a push service: the app asks your server while it is open, and about every half hour in the background if you switch that on.

**The permissions it requests**, as the published app declares them:

| Permission | Why |
|---|---|
| `INTERNET` | To talk to your server |
| `ACCESS_NETWORK_STATE` | To know whether there is a network, and whether it is paid by use |
| `ACCESS_LOCAL_NETWORK` | From Android 17 on, to reach a server on your home network. Asked only when the server's address is one there |
| `CAMERA` | Only to scan the QR code when linking. Asked when you choose to scan; pictures are read on the phone and kept nowhere. Typing the code works without it |
| `POST_NOTIFICATIONS` | On Android 13 and later, for the playback controls, the progress of a download and news from your server. Asked once; playing and downloading work without it |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | To keep playing while the app is not on screen |
| `FOREGROUND_SERVICE_DATA_SYNC` | To keep downloading while the app is not on screen |
| `WAKE_LOCK` | To keep the phone awake enough to play and to finish background work |
| `REQUEST_INSTALL_PACKAGES` | To update the app when you tap *Update*. Android asks you once to allow it, and shows every update in its own window before installing it. The app installs nothing else |
| `RECEIVE_BOOT_COMPLETED` | Added by the background-work library, so that downloads and what waits to be sent go on after a restart of the phone |
| `io.github.oxygengs.kimahub.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | An internal marker a system library adds. Only the app itself can hold it, and it gives access to nothing |

The app also declares that it may see whether four Google apps are installed (Android Auto, Wear OS, the Google app and the car assistant), to check their signature before one may browse the library. It asks for no location, contacts, microphone, Bluetooth or shared-storage permission.

**Removing everything.** Settings > Sign out removes the key from your account on the server and deletes the key, the caches, the queue and the downloads from the phone; only the address of the server stays, to fill in the first screen. If the server cannot be reached at that moment, the key is kept, still encrypted, until the app has been able to remove it on the server. Revoking the device in the web app (Settings > Native Apps) has the same effect on the phone at its next request. Uninstalling the app, or clearing its storage in Android's settings, removes everything from the phone, but not the key on the server: sign out first, or revoke the device afterwards.

### The desktop app

From 0.2.0-beta.1 the desktop app can be linked to your server as a device. It then stores one key per server, sealed by the operating system's keychain, in a file in the app's own profile folder; your password is not stored. The name of the computer that you confirm when linking is sent to your own server and nowhere else. The key is sent only to that server's API. Signing out or removing the server removes the key on the server and on the computer. The mini player loads nothing from a network itself: the app fetches the cover and hands it over.

The desktop app shows your server's web interface in its own window, so what this page says about your browser holds for it as well, the album art from public CDNs included.

**What it stores on the computer**, in its own profile folder:

- A settings file: the servers you used (address, the name the server gave itself and, if you accepted one, the fingerprint of its certificate), which server to open, three switches and the window's size and place. No password, session or key is in it.
- What your server's pages keep, exactly as in a browser: the sign-in and the web app's own data and cache. You sign in in the server's own pages; the app never sees or stores your password.

**What it sends, and to whom:**

- **Your server:** what the web app sends from a browser.
- **GitHub, for updates:** on Windows and for the Linux AppImage, while *Look for updates automatically* is on (it is on at first), the app asks GitHub for this repository's list of releases shortly after it starts and every six hours, and downloads a newer build from there. Nothing about you or your server is in that request; GitHub sees your IP address, as with any download. Turn the switch off and the app does not contact GitHub by itself. *Look for updates now* in the tray menu makes the same request once, when you click it, on every platform; the macOS build only then looks for updates, and offers the release's page instead of a download.
- **Anyone else:** nothing from the app itself. A link to another site opens in your normal browser.

Your server's pages get no access to the computer: they may go full screen and copy to the clipboard, and are refused the camera, the microphone, location and everything else without a question.

**Removing everything.** *Remove* on a server in the chooser takes it off the list and deletes what its pages kept, the sign-in included. Uninstalling the app leaves the profile folder behind; delete it to remove the rest ([where it is](docs/apps/desktop.md#uninstalling)).

## Scope

This policy describes the current OxygenGS fork, not speculative future features. The fork has no maintainer-operated music-account service or built-in telemetry collection. Users of a self-hosted instance control its backups, integrations, account access, network exposure and optional data sharing. For security concerns use [SECURITY.md](SECURITY.md); GitHub Issues may be disabled.
