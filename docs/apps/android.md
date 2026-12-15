# Kima Hub for Android

A guide for someone who runs an OxygenGS Kima Hub server and wants its music on an Android phone or tablet. For the desktop app see [desktop.md](desktop.md); for what the app stores and sends see [the privacy page](../../PRIVACY.md#the-apps).

## What it is

The app is a second way into a Kima Hub server you already run. It links to the server as a device, shows your library and plays it: in the background, on the lock screen, through a headset or Bluetooth, and without a connection for what you downloaded. No server runs inside the app, and it holds no music of its own.

It is for listening. Scans, enrichment, users, integrations and the other administrator pages stay in the web app; **Settings > About > Open Kima in the browser** takes you there.

> [!NOTE]
> **This is a pre-release test version.** Linking, browsing and playing music have been used on one real phone. Offline listening, podcasts, audiobooks, notifications, Android Auto, the widget and playing on a speaker pass the project's automated tests, but nobody has tried them on a phone, in a car or next to a speaker yet. Expect rough edges, and keep the web app or your current player at hand.

## What you need

- **Android 8.0 or later**, on a phone, a tablet or a foldable.
- **An OxygenGS Kima Hub server, v1.43.0 or newer.** The app says so when the server is older. It does not work with upstream Kima.
- A browser where you are signed in to that server, to approve the link. Without one, [signing in with your password](#signing-in-with-a-password-instead) works too.

The app shows a feature only when the server has it, so an older server simply shows less:

| Server | What the app can do with it |
| --- | --- |
| v1.43.0 | Link, browse, search, play, likes, playlists, the queue, radio and mixes, Flow and similar tracks (when the server has analysed the library), lyrics, sleep timer, the queue shared between devices. Downloads work too. Android Auto, the widget, the tile and the shortcuts need nothing more than this |
| v1.44.0 | The web app also continues at the second the phone stopped, and the other way round |
| v1.45.0 | Offline listening is complete: an administrator can forbid an account to keep music on a device, and a play heard without a connection is recorded at the time it was heard |
| v1.46.0 | Podcasts, audiobooks, notifications, search by sound, Song Path, Discover Weekly and Release Radar |
| v1.47.0 | Playing on a Google Cast speaker or TV |

## Installing

The app is not on Google Play or F-Droid. It is a file (an APK) on this project's GitHub Releases.

1. On the phone, open [the releases page](https://github.com/OxygenGS/kima-hub/releases) and find the newest release whose name starts with `android-v`. App releases are marked as pre-releases and are never the "latest" release, so they sit between the server's releases; scroll until you see one.
2. Download `kima-hub-android-<version>.apk`.
3. Open the downloaded file. Android asks whether your browser or file manager may install apps from outside the Play Store; allow it for this once and continue. Some phones also show a warning that the app is unknown to their scanner; that is what happens with any app from outside the store.

### Checking the file

Each release also carries `kima-hub-android-<version>.apk.sha256`, the SHA-256 checksum of the APK. To be sure the file arrived as it was published, download both to a computer and compare:

```bash
# Linux
sha256sum -c kima-hub-android-<version>.apk.sha256
# macOS
shasum -a 256 kima-hub-android-<version>.apk
```

```powershell
# Windows
Get-FileHash .\kima-hub-android-<version>.apk -Algorithm SHA256
```

The value must be the one in the `.sha256` file.

### Updating

Since `0.7.0-beta.1` the app updates itself when you ask it to. Once a day at most, when you open it and there is a connection, it asks GitHub for this repository's list of releases. When there is a newer release of the Android app, **Settings > Updates** says *Version … is available*, and Home says it once, in a bar that you can close. A test version (one with `-beta` in its number) is told about newer test versions and final versions; a final version only about final versions.

**Update** (in the bar on Home, or under Settings > Updates) does the rest:

1. The first time, Android asks whether Kima Hub may install apps. **Allow in Android settings** opens that page; turn on *Allow from this source* and go back. The update then goes on by itself.
2. The app downloads the APK of that release and its `.sha256` file from GitHub, with a progress bar and a **Cancel** button. The download comes only from this repository's releases page on GitHub, over https.
3. It checks the file before Android sees it: the SHA-256 must be the one the release names, the package must be this app, the version may not be older, and it must be signed with the same key as the app you have. A file that fails a check is deleted and not installed, and the settings say why.
4. Android shows its own window with what will be installed. Confirm, and Android replaces the app; your music stops for a moment. The app's data stays, so the phone stays linked.

Nothing is ever downloaded or installed without that tap and Android's own confirmation. **View on GitHub** still opens the release's page in your browser, and installing a downloaded APK by hand still works, as does a tool such as Obtainium. A version before `0.7.0-beta.1` cannot update itself yet: install `0.7.0-beta.1` once by hand, and later versions can.

The check says which app and version asks, and nothing about you or your server: no key, no account, no address of your server. The same goes for the download. GitHub sees the phone's IP address, as with any visit. **Settings > Updates > Look for updates** is on at first; turn it off and the app does not contact GitHub by itself. Since `0.7.5-beta.1`, **Look now** under it asks at once, whenever you tap it and whatever the switch says, and tells you what it found: a newer version, *This is the newest version*, or that GitHub did not answer. A check that fails says nothing and is tried again the next day. See also [PRIVACY.md](../../PRIVACY.md#the-android-app).

Every release is signed with the same key, so Android installs it over the one you have. Android refuses an APK that is signed with another key, and it refuses to put an older version over a newer one, whether the app or you hand it the file.

## Linking the phone

The app never needs your password. It asks the server for a key of its own, and you approve that request in the web app, where you are already signed in (with two-factor, if you use it).

### With the QR code

1. In the web app on a computer: **Settings > Native Apps > Link a device**. A six-character code and a QR code appear. The code is good for five minutes.
2. In the app, on *Connect to your Kima server*, choose **Scan QR code**. The app asks for the camera; it is used only for this, and nothing is recorded.
3. The app finds the server, and shows a four-digit number under *Waiting for your approval in Kima*.
4. The web page shows the phone's name and the same number. **Approve** only when the numbers match; **Deny** when they do not, or when you did not ask for this.

The library appears. The app waits about 45 seconds for the approval; after that it says *Nobody approved the request in time*, and you can try again.

### By typing

1. Type your server's address in the app, for example `music.example.com` or `192.0.2.10:3030`, and choose **Continue**. Without `http://` or `https://` in front, the app tries `https` first and then `http`.
2. On *Link a device*, type the code from the web app's **Link a device** page. You can change the device name here; it is the name the web app lists the phone under.
3. Choose **Link this device** and approve in the web app as above.

### On the phone alone

When you open the web app's **Link a device** page in the phone's own browser, it offers **Open in the app**. That opens the app with the address and the code filled in (a `kimahub://link` link). The app shows the server's address first and waits for you to choose **Link this device**: any web page can offer such a link, so check that the address is your server's. Then approve in the browser.

### Signing in with a password instead

For when no signed-in browser is at hand. On *Link a device*, choose **Sign in with a password instead** and enter your username and password. When your account uses two-factor, the app then asks for the verification code; a recovery code works in the same field.

The password is used once, to create a key for this device, and is not stored.

### A server on your home network

- **`http`.** When the server is reached over `http`, the app says *This connection is not encrypted* and asks before it goes on. For an address on a home network it explains that others on the same network could listen in; for an address on the internet it warns that anyone along the way can read along and take over the device's access. Use `https` when the server is reachable from outside.
- **`https` with a certificate of your own.** When the certificate was not issued by an authority the phone knows, the app asks *Do you trust this server?* and shows the certificate's SHA-256 fingerprint, the names it was issued for and its end date. Compare the fingerprint with your server's, then choose **Trust this certificate**. The app then accepts that one certificate for that one server and nothing else. When the server later shows a different certificate, the app stops and asks again. There is no setting that accepts every certificate.
- **A certificate authority of your own** that you installed on the phone (Android's settings, under user certificates) is accepted without a question.
- **Android 17.** Android asks whether the app may reach devices on the local network when the server's address is one at home. Allow it; without it the server cannot be reached over Wi-Fi at home. If you refused, **Settings** in the app shows a *Home network* section that offers the question again. A server on the internet or behind a VPN needs nothing. This part has not been tried on a real phone.

**Settings > Account** shows the server's address and how the connection is protected: *Encrypted connection*, *Encrypted, with the certificate you accepted* or *Not encrypted (http)*.

A server that sits behind a separate sign-in portal (Authelia, Authentik, Cloudflare Access and the like) cannot be linked: the portal answers instead of Kima, and the app says *This is not a Kima Hub server*.

## Everyday use

The bar at the bottom has **Home**, **Search** and **Library**. Settings are behind the gear at the top of Home and Library. The app is in English, Dutch, German, French or Spanish; a language chosen under **Settings > Language** is saved to your account, so the web app follows it.

### Library and Home

Home opens on Flow, liked songs and radio, then your mixes, the moods and what you played and added lately. Library has albums, artists, tracks and playlists. The lists are saved on the phone, so they open at once, and when the server cannot be reached the app shows what it saved earlier with a note.

Every track has a menu (the three dots, or press and hold the row): like, play next, add to queue, add to playlist, go to the album or the artist, similar tracks, start Flow from here. Likes are the same as stars in a Subsonic client and hearts in the web app.

Playlists can be made, renamed, deleted and filled from track menus. **Edit** on a playlist moves tracks up and down and removes them. A playlist somebody else shared with you plays but cannot be changed.

### Search

Search answers while you type, with artists, albums and tracks. With a v1.46.0 server that has analysed the library, a second choice, **Sound**, finds tracks by a description such as "slow piano at night", and a track's menu offers **Song Path from here**: a list of tracks that leads from one track to another.

### The player and the queue

The player has the usual controls, shuffle and repeat, lyrics (the sung line is lit when the lyrics are synced), a sleep timer (15, 30, 45 or 60 minutes, or the end of the track) and the queue. In the queue, **Edit** moves and removes tracks while the music goes on.

The queue, the track and the second inside it follow your account: pause on one device and go on with another. One account plays in one place at a time, so starting music elsewhere pauses the phone. **Settings > Playback > Continue on my other devices** turns this off.

Also under **Settings > Playback**: the streaming quality on Wi-Fi and on mobile data (Original, or MP3 at 320, 192 or 128 kbps) and **Level volume between songs**. The first play of a converted track can take a moment, because the server converts the whole track first.

### Offline downloads

**Download** on an album, a playlist or a track's menu keeps it on the phone. Downloads continue while the app is closed, with a notification that shows the progress, and go on where they stopped after an interruption. A downloaded track plays from the phone, with no request to the server.

**Settings > Offline** has:

- **Downloads**: what is kept, with sizes, why something waits (Wi-Fi, the storage limit, the server) and what failed, with *Try again*. Removing something here removes it from the phone only.
- **Download on Wi-Fi only**: on at first.
- **Storage limit**: 1, 5, 10, 25 or 50 GB, or no limit. 10 GB at first.
- **Download quality**: applies to new downloads.
- **Remove all downloads.**

Without a connection a bar says so. Downloaded music plays; what is not downloaded is dimmed. Likes, plays, and tracks added to or removed from a playlist are kept and sent when the server answers again. Stations, Flow, and renaming, reordering, creating or deleting a playlist need a connection.

When online, the app follows the server: a downloaded playlist gets its new tracks and loses the ones that were removed.

An administrator can switch **Keep music offline** off for an account under **Settings > User Management** in the web app. The app then shows no download buttons and removes what it had downloaded.

### Podcasts and audiobooks

With a v1.46.0 server, Library has **Podcasts**, and **Audiobooks** when the server is connected to Audiobookshelf.

- **Podcasts:** the shows you follow, finding and following new ones (also by feed address), and per episode play, *Mark as not listened* and download. Episodes can be downloaded like music.
- **Audiobooks:** books you are listening to first, then single books and series. A book's page lists its chapters. Books cannot be downloaded.

While an episode or a book plays, the player has 10 seconds back and 30 seconds forward instead of previous and next, and a speed from 0.5× to 3× that is kept apart for podcasts and for books. A book also has previous and next chapter and a sleep timer choice *When this chapter ends*. Your place is saved on the server, so you can go on in the web app. Starting an episode or a book replaces the music queue; it is not brought back afterwards.

### Notifications

With a v1.46.0 server, Home and Library have a bell with the number of unread notifications from your server (an album that arrived, for example). While the app is open, the list follows the server.

**Settings > Notifications > Check in the background** is off at first. With it on, the app asks the server about every half hour, with a connection, and shows one Android notification when there is news. There is no push service: nothing arrives faster than that check.

Android 13 and later ask once whether the app may show notifications, the first time something plays or downloads; if you said no, the background check asks again when you switch it on, and stays off when you refuse. Playing and downloading work whatever you answer.

### In a car (Android Auto)

The app shows your library in Android Auto: Home, Playlists, Albums, Artists, and Podcasts, Audiobooks and Downloads when you have them. Search by voice works through Android Auto. Without a connection the same places show only what is on the phone.

Android Auto hides apps that did not come from Google Play until you tell it otherwise. Once per phone:

1. Open Android Auto's settings on the phone (**Settings > Connected devices > Connection preferences > Android Auto**, or search the settings for "Android Auto").
2. Scroll to **Version** at the bottom and tap it about ten times, until it asks whether to turn on developer settings. Confirm.
3. Open the menu (three dots, top right), choose **Developer settings** and switch on **Unknown sources**.

Kima Hub then appears among the media apps in the car. There is no like button in the car. Android Auto shows every cover as a square; since `0.6.1-beta.1` the app hands it the square middle of a cover of another shape, as its own screens do, instead of letting the car stretch it.

### Widget, tile and shortcuts

- **Widget:** add "Kima Hub" from your home screen's widget list. It shows the cover, the title and the artist with previous, play or pause, and next.
- **Quick-settings tile:** add the "Kima Hub" tile to the quick settings; a tap plays or pauses.
- **Shortcuts:** press and hold the app's icon for *Resume playback*, *Search* and *Downloads*.

The widget and the tile show what is queued to whoever can see the screen. On a phone that is not linked they show nothing.

### Playing on a speaker or TV

With a v1.47.0 server, the player of a song has **Play on a speaker or TV**. It lists the Google Cast speakers and TVs the server finds on its network; finding them can take up to about twenty seconds. Pick one, and within half a minute the music goes on there from the same place.

The server plays to the speaker and the speaker fetches the music from the server; the phone is the remote. So the music goes on when the phone sleeps or leaves. While casting you have play and pause, next, previous, seeking and the speaker's volume in the sheet, **Play on this device** (the phone goes on at the speaker's place) and **Stop casting**. What you start on the phone can be seen and stopped in the web app, and the other way round.

The limits:

- Music only. Podcasts and audiobooks cannot be cast, and starting one stops the cast.
- At most 1,000 tracks are handed over, from the current track on.
- Shuffle, repeat and queue edits reach the speaker only with a server of `v1.48.8` or newer; with an older server the two buttons are not offered while casting. The sleep timer does not reach the speaker.
- The phone's volume keys set the speaker's volume, also outside the app. Since `0.7.5-beta.1` a level you set goes on counting for a few seconds while the speaker still reports the old one, so the volume panel does not jump back and a key pressed again goes on from there.
- The app follows the speaker only while it is on screen. Tracks that finish while the app is in the background are not counted as played.
- The speaker must be able to reach the server by itself, at the address the phone uses, and it accepts only a certificate from a public authority. With a certificate of your own, or a name only your phone can look up, the app says *The speaker could not fetch the music from your server*. The server's administrator can set another address for speakers; see [casting to speakers and TVs](../install.md#casting-to-speakers-and-tvs).
- After a restart of the server the speaker may play on what it was given, with no remote. Its own controls stop it.

This part has not been tried with a real speaker yet.

## Removing a device

- **In the app:** **Settings > Sign out**. The device's key is removed from your account, and what was saved on the phone is deleted: the key, the cached library, the queue and the downloads. Only the server's address stays, so the first screen has it filled in when you link again.
- **In the web app:** **Settings > Native Apps** lists every linked device with its name and last use. **Revoke** there (or **Unlink** on the **Link a device** page) ends that device's access at once. At its next request the app goes back to its first screen, says *This device was removed from your account*, and removes what it had saved, downloads included.
- **After losing a phone:** revoke it as above. When you change your password in the web app, the box **also unlink all apps and devices** removes every key at once; it also disconnects your Subsonic clients.
- **Uninstalling** the app removes everything it stored on the phone, but not its key on the server. Sign out first, or revoke the device in the web app afterwards.

A key the app obtained never has administrator rights, also when the account is an administrator's (from server v1.45.0 on). A lost phone can play and edit that account's music; it cannot manage users, settings or the library.

## Troubleshooting

| What you see | What it means |
| --- | --- |
| *This server is too old for the app. It needs Kima Hub 1.43 or newer.* | Update the server, or check that the address is the OxygenGS Kima Hub server and not another Kima |
| *This server needs a newer version of the app.* | Install the newest APK from the releases page |
| *This is not a Kima Hub server.* | Something else answers at that address: a router, another service, or a sign-in portal in front of Kima |
| *The server could not be reached.* | Check the address and the port, that the server runs, and that the phone is on the right network or VPN |
| *Android keeps this app away from your home network.* | Android 17: allow access to devices on the local network (the permission "Nearby devices"), in the question the app shows or in Android's settings for the app |
| *The server does not know this code.* | A typing mistake. Check the code on the **Link a device** page |
| *This code has expired or was already used.* / *Another device is already waiting with this code.* | Create a new code in the web app |
| *The request was denied in Kima.* / *Nobody approved the request in time.* | Create a new code and approve it on the **Link a device** page |
| *This network shows a certificate for your server that is not trusted.* | The app does not connect over this network. It can be a Wi-Fi portal or something in between; try another network |
| A bar that asks you to review the certificate | The server shows another certificate than the one you accepted. Continue only if you replaced it yourself |
| *The server could not be reached. This is what was saved earlier.* | The lists come from the phone; pull down to try again |
| *No connection. You can play what you downloaded.* | The phone has no network, or the server did not answer twice in a row. One answer ends it |
| *This device was removed from your account.* | Its key was revoked on the server. Link it again |
| *The file of this track is missing on the server.* / *This track could not be played.* | A matter for the server: look at the track in the web app |
| A download that says *Waiting for Wi-Fi*, *The storage limit for downloads is reached* or *This device is almost full* | Change the setting under **Settings > Offline**, or make room |
| *No speakers found.* / *The speaker could not be reached.* | The speaker must be on and on the same network as the server |
| A newer version exists and the app does not say so | Tap **Settings > Updates > Look now**. By itself the app asks only while **Look for updates** is on, at most once a day, when it is opened with a connection, so it can take a day; a network that blocks `api.github.com` keeps it from asking. A final version is not told about test versions. The releases page always has the newest |
| *Update* stops with a message | *The download did not finish*: try again with a better connection. *Cannot be downloaded yet*: the release is still being published; try again later. *Did not match its release* or *not signed with the same key*: the file was not the real release and was deleted; report it. *Android did not install the update*: check that there is free space, or install the APK by hand from the release's page |
| Android's window to confirm the update does not appear | Allow Kima Hub to install apps (Android settings > Apps > Kima Hub > *Install unknown apps*), then tap *Update* again |
| *View on GitHub* does nothing | The phone has no browser that opens web pages. Open the releases page on another device |

**The music stops when the screen is off.** Some phones stop apps to save battery. **Settings > Keep playing in the background** says whether the phone restricts the app and opens Android's page where you can allow it to run without battery restrictions.

**A press on play does nothing.** Open **Settings > About > Playback diagnosis** right after it and copy or share the text when you report the problem. It holds no server address, no key, no account and no titles.

To report a problem, see [contributing](../../CONTRIBUTING.md). Leave server addresses and credentials out of public reports.

## What is not there yet

- Crossfade, Auto DJ and the equaliser (Sound Lab), the 3D vibe map, DJ Studio and party mode. They stay in the web app.
- Administrator pages, Soulseek and imports.
- Downloads of audiobooks.
- Renaming, reordering, creating and deleting playlists without a connection.
- Liking in Discover Weekly and generating a new one; that stays on the web.
- Push notifications.
- Dragging to reorder: playlists and the queue are rearranged with buttons in an edit mode.
- A "play all" on an artist's page; it offers a station and the albums.
- Servers behind a separate sign-in portal.
- A release on Google Play or F-Droid.
