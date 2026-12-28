# Kima Hub for Android

The Android app for a Kima Hub server you already run. It links to the server as a device, shows
your library and plays it: in the background, on the lock screen, through a headset or Bluetooth.
It searches, likes, edits playlists and the queue, plays stations, mixes and Flow, shows lyrics, and
shares its queue with the account's other devices.
It also keeps music on the device: an album, a playlist or a single track is downloaded in the
background and plays without a connection, and what is done meanwhile (likes, plays, tracks put in
or taken out of a playlist) is sent when the connection is back.
With a server of contract level 4 it also plays podcasts and audiobooks (each with its own speed,
skipping back and forward, and its place kept on the server), shows the server's notifications,
searches by how a track sounds, makes a Song Path between two tracks, and shows Discover Weekly and
Release Radar.
It shows the library in a car through Android Auto, has a widget for the home screen, a tile for the
quick settings and shortcuts on its icon, and, with a server of contract level 5, plays on a Google
Cast speaker or TV: the server plays there, the app is the remote.
The plan and the reasons behind it are in [docs/apps/ARCHITECTURE.md](../../docs/apps/ARCHITECTURE.md);
what to try by hand before a release is in
[docs/apps/android-hand-checklist.md](../../docs/apps/android-hand-checklist.md).

- Application id `io.github.oxygengs.kimahub`, link scheme `kimahub://`.
- Android 8.0 (API 26) and later. Phones, tablets and foldables.
- Needs a server of contract level 2 (`apiLevel` in `GET /api/client/info`); an older one is told apart and named as too old.
- Offline listening is complete with a server of contract level 3: that is where an administrator can
  forbid an account to keep music on a device, and where a play reported late is recorded at the time
  it was heard. With a level 2 server everything still works: downloads are allowed, and a late play
  is recorded at the time it is sent.
- Podcasts, audiobooks, notifications, the search by sound and the Song Path, Discover Weekly and
  Release Radar need a server of contract level 4, and each is only shown when the server says it
  has it (`capabilities` in `GET /api/client/bootstrap`). On an older server the app is as before.
- Playing on a speaker or TV needs a server of contract level 5 that names `cast` among its
  capabilities; on an older server the button is not there. With a server of contract level 6
  (v1.48.8) the speaker follows shuffle, repeat and changes to the queue while it plays; on a level 5
  server those two buttons are not shown while casting. The app itself speaks contract level 6 and
  still works with a server from level 2 on.
- Kotlin, Jetpack Compose, Media3. No Google Play Services, no analytics, no advertising.
- Released as an APK on GitHub Releases, under tags that start with `android-v`.

## What is where

| Module | Holds |
| --- | --- |
| `core` | The server contract (models, API), address and certificate rules, linking and sign-in, the Keystore-sealed key, the cached library, likes, playlist changes, the server's event stream, the Kima colours; for offline listening: what is saved and its files and covers, the downloader, the outbox of what waits to be sent, the comparison with the server, and whether there is a connection |
| `player` | The playback service (Media3), the queue, its editing and its restoring, the queue shared across devices, Flow, the sleep timer, quality choice, volume levelling, play reports; plays a downloaded track from its file, goes on with what is downloaded when the connection is gone, and keeps a play report it could not send; the library as a tree for a car (Android Auto), with search by voice, and the provider a car gets its covers from |
| `app` | The screens: first start, home, search (by name and by sound), library, album, artist and playlist pages, stations and mixes, player with queue and lyrics and its form for speech, settings, downloads, podcasts, audiobooks, notifications, Song Path, Discover Weekly and Release Radar; the background work (WorkManager) that downloads, sends what waits, and, when switched on in the settings, checks for new notifications; the widget, the quick-settings tile and the shortcuts of the icon; the remote for a speaker the server casts to |

Two kinds of files are generated and must not be edited by hand. Change the source, then run the tool:

```sh
# strings.xml in five languages, from apps/shared/i18n (which reuses the web app's translations)
node apps/shared/i18n/android-strings.mjs apps/android/app/src/main/res
# KimaTokens.kt, from apps/shared/design/tokens.json (which follows the web stylesheet)
node apps/shared/design/compose-theme.mjs apps/android/core/src/main/kotlin/io/github/oxygengs/kimahub/core/theme/KimaTokens.kt
```

## Build and test

You need JDK 21 and the Android SDK (Android Studio brings both). From `apps/android`:

```sh
./gradlew :app:assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
./gradlew lintDebug              # warnings count as errors; what is ignored on purpose is in lint.xml
./gradlew testDebugUnitTest      # every unit test, and a picture of every screen
```

The screen tests draw each screen against a stand-in server and save a picture of it in
`app/build/outputs/screenshots/`, on a phone and on an unfolded foldable, in several languages. They
are a record to look at, not a pixel comparison.

### Against a real server

The tests named `RealServer…` run the app's own linking, browsing, streaming and playback code
against a real Kima, and put two linked devices on one account to see them share a queue. They are skipped unless a server is named, and that server must be the throwaway
one of [apps/testing](../testing/README.md): the tests sign in with its public test accounts.

```sh
node apps/testing/library.mjs apps/testing/.library
docker compose -f apps/testing/compose.yml up -d --wait
node apps/testing/seed.mjs
cd apps/android && ./gradlew :core:testDebugUnitTest :player:testDebugUnitTest --tests "*RealServer*" -PkimaTestServer=http://127.0.0.1:3140
```

One of them waits for a link nobody approves, so the run takes about two minutes.

### On a device or emulator

```sh
./gradlew :app:connectedDebugAndroidTest
```

This tries what only a device can: the key sealed by the real Android Keystore, and the playback
service playing three tracks back to back while the app's screen is destroyed.

## In a car (Android Auto)

The playback service shows the library to Android Auto: Home, Playlists, Albums, Artists, Podcasts,
Audiobooks and Downloads (the last three when the server and the account have them; without a
connection only what is on the phone). Search by voice goes through the same service. Only Android
Auto, the Google app that listens for it, Wear OS and the system itself may browse; every other app
gets the play buttons and nothing of the library. Covers reach the car through the app's own content
provider, under names that say nothing about the server.

Android Auto only shows apps from Google Play unless told otherwise. For an APK from GitHub Releases
or a local build, once per phone:

1. Open Android Auto's settings on the phone (Settings → Connected devices → Connection preferences
   → Android Auto, or search the settings for "Android Auto").
2. Scroll to **Version** at the bottom and tap it about ten times, until it asks whether to turn on
   developer settings. Confirm.
3. Open the menu (three dots, top right) → **Developer settings** → switch on **Unknown sources**.

Kima Hub then appears among the media apps in the car. It asks for no other permission.

Without a car, the Desktop Head Unit shows the same on a computer:

```sh
# Once: Android Studio → SDK Manager → SDK Tools → "Android Auto Desktop Head Unit Emulator".
# On the phone: Android Auto's settings → menu → "Start head unit server" (developer settings as above).
adb forward tcp:5277 tcp:5277
"$ANDROID_HOME/extras/google/auto/desktop-head-unit"
```

The phone must be linked to a server and unlocked. In the head unit's window, `day` and `night` typed
into its console switch the theme, and `mic play` plays a recorded voice command when no microphone
is at hand.

## The signing key

Android only installs an update over an app when both are signed with the same key. **If this key
is lost, nobody who installed the app can ever update it; they would have to uninstall and link
again.** If it leaks, someone else can publish an "update" that phones accept. So: make it once,
keep it out of the repository, keep two offline copies.

1. Make the key, on your own computer (`keytool` comes with the JDK). Choose a long password and
   store it in your password manager first:

   ```sh
   keytool -genkeypair -v -keystore kimahub-release.jks -storetype PKCS12 \
     -alias kimahub -keyalg RSA -keysize 4096 -validity 10000 \
     -dname "CN=Kima Hub (OxygenGS)"
   ```

   With `PKCS12` the key's password is the same as the keystore's.

2. Note the certificate's fingerprint; it is public and identifies your releases:

   ```sh
   keytool -list -v -keystore kimahub-release.jks -alias kimahub | grep SHA256
   ```

3. Back it up: the `.jks` file and its password, in two places that are not this computer and not
   GitHub (for example your password manager and an encrypted USB stick).

4. Give it to the release workflow. In the repository: **Settings → Secrets and variables → Actions**.

   | Kind | Name | Value |
   | --- | --- | --- |
   | Secret | `ANDROID_KEYSTORE_BASE64` | The output of `base64 -w0 kimahub-release.jks` (on macOS: `base64 -i kimahub-release.jks`) |
   | Secret | `ANDROID_KEYSTORE_PASSWORD` | The password |
   | Secret | `ANDROID_KEY_ALIAS` | `kimahub` |
   | Secret | `ANDROID_KEY_PASSWORD` | The same password |
   | Variable | `ANDROID_SIGNING_CERT_SHA256` | The fingerprint from step 2. With it set, a release signed with any other key is refused |

On Windows, in PowerShell: the JDK installs with `winget install EclipseAdoptium.Temurin.21.JDK`
(open a new window afterwards), the `keytool` command of step 1 goes on one line without the `\`,
step 2 ends in `| Select-String SHA256` instead of `| grep SHA256`, and the keystore is copied to
the clipboard as base64 with its full path, because .NET does not look in the folder PowerShell
is in:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Get-Item .\kimahub-release.jks).FullName)) | Set-Clipboard
```

To build a signed release on your own computer instead, put a file `keystore.properties` in
`apps/android` (git ignores it, together with every `.jks` and `.keystore` file):

```properties
storeFile=/absolute/path/to/kimahub-release.jks
storePassword=…
keyAlias=kimahub
keyPassword=…
```

and run `./gradlew :app:assembleRelease -PkimaVersionName=0.1.0`. Without that file the release
variant still builds, unsigned: good for checking that it builds, not for installing.

## Releasing

1. Go through the [hand checklist](../../docs/apps/android-hand-checklist.md) with a release build.
2. Tag the commit `android-v<version>`, for example `android-v0.1.0`, or `android-v0.2.0-beta.1`
   for a pre-release, and push the tag.
   Without git: on the repository's website, **Releases → Draft a new release**, type the tag under
   "Choose a tag" and create it on `main`, tick "Set as a pre-release" for a pre-release, and
   publish. The workflow adds the signed file to that release.
   Or start the "Android App Release" workflow by hand from `main` (Actions → Android App Release →
   Run workflow) with the version, for example `0.2.0-beta.2`: it makes the tag and the release.
3. The "Android App Release" workflow checks the app again, signs it, and publishes
   `kima-hub-android-<version>.apk` with its SHA-256 on a GitHub Release. It never marks that release
   as the repository's latest, and it never touches the server image.

The version in the tag becomes the app's version. Android compares releases by a number derived from
the first three parts (`major × 1,000,000 + minor × 1,000 + patch`), so each release needs a higher
version than the one before; two pre-releases of the same version count as equal.

## What the app keeps and sends

- **On the phone:** the server's address, a device key of its own (sealed with a key in the Android
  Keystore that cannot be read out), your user name, a cache of the library's lists and covers, the
  queue, your playback choices (the speed of podcasts and of books among them), the places reached
  in episodes and books until the server has them, the moment up to which you were told about
  notifications, and for the look for updates: whether it is on, when it last asked, which newer
  version it found and which notice you put away. Never your password. Signing out removes the key from the phone
  and from the server, and clears the caches. Android's backup is switched off for all of it.
- **To your server:** what any client sends (requests for lists, covers and audio), which track was
  listened to and for how long, and the device's name as you typed it. When you open the list of
  speakers: the phone's own address on the Wi-Fi (only an address of a home network, and nothing on
  mobile data or through a VPN), so that the server looks for speakers on that network; and when you
  pick one, the address the phone reaches the server at, which the speaker fetches the music from.
- **To a car, a watch and the system:** what plays (title, artist, cover) as for any media app. The
  library as a list to browse goes only to Android Auto, the Google app, Wear OS and the system,
  each checked by the certificate it is signed with. Covers for them are small copies in the app's
  cache, handed out by the app under names made on the phone; the server's address and the device
  key never leave the app that way. Unlinking removes the copies.
- **On the home screen:** the widget and the tile show the title, the artist and the cover of what
  is queued, to whoever can see the screen. Unlinked, they show nothing of it.
- **To anyone else:** nothing, with two exceptions. A cover of a podcast, an episode or a Release
  Radar entry that the server gives as an address at its publisher is fetched from that address, as
  a browser showing the web app does; the device key is never sent there. And while **Settings >
  Updates > Look for updates** is on (it is on at first), the app asks GitHub for this repository's
  public list of releases (`api.github.com`), at most once a day, when the app is opened and there
  is a connection. That request has its own HTTP client (`ReleaseFeed` in `:core`), which shares
  nothing with the server's connection: it carries the app's name and version (`User-Agent`) and
  nothing else of the app's, so no device key, no `X-Kima-Client`, no cookie, no account and no
  server address. GitHub sees the phone's IP address, as with any request. A newer version is said
  in the settings and once on Home. Nothing is downloaded until you press **Update** there: the app
  then fetches that version's file and its checksum from this repository's release on GitHub
  (`github.com` and GitHub's download hosts `objects.githubusercontent.com` and
  `release-assets.githubusercontent.com`), again with nothing of the server or the account in the
  request, checks the checksum, the app's name, its signing key and that the version is not older,
  and hands the file to Android, which asks you to confirm the installation. That is what the
  permission to install apps (`REQUEST_INSTALL_PACKAGES`) is for. The addresses are made by the
  app from the version, not taken from the answer. With the switch off no request is made. The app
  contacts no other host.
- **The camera** is used only while you scan the link code; pictures are read on the phone and kept
  nowhere.
- **Notifications of the system:** on Android 13 and later the app asks for the permission once,
  the first time something plays or is downloaded, for the player's and the download's own
  notification, and again when you switch on the background check in the settings. Notifications
  about new things on the server are only shown with that check on. Switching it off, unlinking or
  signing out stops the check.
