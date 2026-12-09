# Android app: what to try by hand

Automated tests cover the app's logic, its screens and its talk with a real server. What they cannot
cover is a real phone in real use: sound at a track change, an hour with the screen off, a call, a car
kit. This list is for that. Go through it with a **release** build (the signed APK of a pre-release
tag, or one built as [the README](../../apps/android/README.md#the-signing-key) describes) before a
version is released, on the phone you use every day.

Tick what works. For anything that does not: note the step, what you saw, and the Android version.

## Before you start

- [ ] A Kima Hub server that has the phase 0 server changes, with some music you know well.
- [ ] The web app open on a computer, signed in.
- [ ] The phone on the same network as the server.

## Linking

- [ ] Install the APK. The app opens on "Connect to your Kima server", in your phone's language.
- [ ] In the web app: **Settings → Native Apps → Link a device**. Scan the QR code with the app.
      The app shows a four-digit number; the web page shows the same number and the phone's name.
- [ ] Press **Deny** in the web app. The app says the link was denied and stays on the first screen.
- [ ] Ask for a new code and link again, this time **typing** the address and the code. Approve.
      The library appears.
- [ ] In the web app's device list, the phone is there under the name you gave it.
- [ ] Type a wrong code once: the app says the server does not know the code, and nothing is linked.
- [ ] Sign out in the app (Settings → Sign out). The phone disappears from the web app's device list.
      Link again, this time with **"Sign in with a password instead"**. If your account uses
      two-factor, the app asks for the code.

## Addresses and certificates

- [ ] On Android 17, with the server's address on your home network: the app asks whether it may
      reach devices on the local network. Allow it: the library loads. (Refuse it once, on a second
      try: the app says why it cannot reach the server, and Settings offers the question again.)
- [ ] The server's `http://` address on your home network: the app explains that the connection is
      not encrypted and asks before using it.
- [ ] If you have one: the `https://` address with a certificate of your own. The app shows the
      certificate's fingerprint and asks before trusting it. Compare the fingerprint with your server's.
- [ ] An address that is not a Kima server (your router, for example): the app says so.

## Browsing

- [ ] Albums, artists, tracks and playlists all fill, and scrolling a long list stays smooth.
- [ ] Open an album, an artist, a playlist. Covers appear.
- [ ] Close the app, switch to aeroplane mode, open it again: the lists you saw are still there, with
      a note that the server could not be reached. Switch aeroplane mode off and pull down: the note
      goes.
- [ ] On a foldable: unfold while a list is open. The grid uses the room; nothing is cut off.
- [ ] Turn the phone sideways on the player and on an album.

## Playing

- [ ] **When something does not play:** Settings → About → Playback diagnosis → Copy (or Share), right
      after the press that did nothing, and keep the text with your notes. It names the phone and the
      app, never the server, your account or a track.
- [ ] Play an album from its first track. The mini player appears; tapping it opens the player.
- [ ] **Listen at a track change** of a live or continuous recording: no gap, no click.
- [ ] Pause, resume, next, previous, drag the seek bar, shuffle, repeat one, repeat all.
- [ ] The notification and the lock screen show the track with its cover, and their buttons work.
- [ ] Headset buttons and a Bluetooth device (speaker, car, earbuds): play, pause, next, previous.
      The track's name shows on the device if it has a display.
- [ ] Pull the headphones out, or switch the Bluetooth device off: the music pauses instead of
      playing through the phone's speaker.
- [ ] Take a phone call in the middle of a track: the music stops, and comes back after the call.
- [ ] Start a navigation app that speaks: the music ducks or pauses while it speaks, then recovers.
- [ ] **Lock the phone and let an album play for an hour.** It must not stop. If it does, open
      Settings → "Keep playing in the background" in the app, follow it, and try again; note the
      phone's brand.
- [ ] Walk out of Wi-Fi range mid-track (or switch Wi-Fi off) so the phone moves to mobile data:
      playback carries on, at most with a short pause. (Only when your server is reachable from outside.)
- [ ] Settings → Streaming quality → Low. Start a track: it plays. Go back to Original.
- [ ] Settings → Level volume between songs. Play a quiet and a loud track after each other.
- [ ] Swipe the app away from the recent-apps list while it plays, then open it again: the queue and
      the track are still there.
- [ ] Force-stop the app in Android's settings, open it again: the queue is back, paused, at the
      track you were on.
- [ ] After an evening of listening: your plays show in the web app's listening history, once each.

## A daily driver (phase 2)

For these the server must run this branch too: the app needs contract level 2 and says so when the
server is older.

Finding music

- [ ] The app opens on Home: Flow, Liked songs and Radio at the top, then your mixes, the moods, and
      the artists you played and added lately. The bar at the bottom has Home, Search and Library.
- [ ] Open an album in the Library, go to Search, come back to Library: the album is still open. Tap
      Library again: you are at its first page. "Back" from there leads to Home.
- [ ] Search for part of an artist's name: artists, albums and tracks appear while you type. Open one
      of each. With the keyboard up, the bars at the bottom make room.
- [ ] Open a mix and a mood from Home and play them.
- [ ] Radio: start "Shuffle All", a genre and a decade. From an artist's page: "Artist radio".

Likes

- [ ] Like a track from its menu (⋮, or press and hold the row) and from the player. A small heart
      shows in the lists; the track is in Liked songs.
- [ ] **Like in the app, see it in Symfonium** (starred). Star another in Symfonium: after pulling
      Liked songs down to refresh it is there. The web app shows both hearts.

Playlists

- [ ] Library → Playlists → New playlist. Add tracks to it from track menus ("Add to playlist").
      Adding the same track twice says it is already there.
- [ ] In the playlist: Edit, move tracks up and down, remove one, Done. Open the playlist in the web
      app: same order.
- [ ] Rename it and delete it from its ⋮ menu.
- [ ] **Edit one playlist on two devices**: change it in the web app while it is open on the phone,
      then pull down on the phone. Change it on the phone, reload the web app.
- [ ] A playlist somebody else shared with you can be played, but has no Edit.

Queue

- [ ] "Play next" and "Add to queue" from a track's menu, with shuffle off and with shuffle on: the
      first plays right after the current track, the second plays last. Neither restarts the music.
- [ ] In the player, open the queue: Edit, move a track, remove one, "Clear queue" (the playing track
      stays).

Flow, similar, lyrics, sleep

- [ ] (Only when your server has analysed the library; otherwise Flow and "Similar tracks" are not
      offered at all.) Start Flow from Home and from a track's menu. Let it play for more than twenty
      tracks with the screen off: it keeps going. "More like this" and "less like this" in the player.
- [ ] Change the queue by hand while Flow plays: Flow ends, the music goes on.
- [ ] "Similar tracks" from a track's menu.
- [ ] Lyrics button in the player, on a track with synced lyrics: the line being sung is lit, tapping
      a line jumps there. On a track without lyrics it says so.
- [ ] Sleep timer: 15 minutes (use a short album to wait it out), and "end of this track".

From one device to the other

- [ ] **Start an album on the computer, pause it there, open the app: the same album and track are
      there, paused, at the second the computer stopped.** Press play: it continues there. (Needs a
      server newer than v1.43.0; with v1.43.0 the track starts at its beginning.)
- [ ] **Play on the phone, pause, open or reload the web app:** same queue, same track, and the
      seek bar is at the phone's second. Press play there: it continues from that second. A web
      page that was already open follows within half a minute.
- [ ] Let the computer play for a minute without pausing, then open the app: it is within half a
      minute of where the computer is.
- [ ] With a second phone or tablet that has the app: pause on one, open the other. Same queue, same
      track, same second.
- [ ] While the phone plays, start other music on the computer: the phone stops and shows the
      computer's queue, paused. One account plays in one place at a time.
- [ ] Settings → "Continue on my other devices" off: the phone keeps its own queue and keeps playing
      whatever the computer does.

Settings

- [ ] Quality "On mobile data" set to Low, Wi-Fi left on Original. Start a track on Wi-Fi, switch
      Wi-Fi off, start the next one: it still plays (a converted stream).
- [ ] Language: choose another one. The app changes at once; reload the web app: it changed too.
      Choose "Same as this device".
- [ ] "Open Kima in the browser" opens your server.
- [ ] Change your password in the web app with "also unlink all apps and devices" ticked: the phone
      is back at the first screen.

A week

- [ ] Use the app as your only player for a week. Write down every time you reached for the web app
      or Symfonium, and what for.

## Offline (phase 4)

Needs a server of v1.45.0 or later. Use a playlist of twenty tracks or more and an album.

Downloading:

- [ ] Open an album and tap Download. A notification shows the progress; the tracks get a small mark
      as they finish. Downloads lists the album with its size.
- [ ] Download a playlist and a single track (from its menu).
- [ ] **Interrupt it:** while a large download runs, switch Wi-Fi off, wait, switch it on again. It
      goes on where it was and does not start again. Do the same by swiping the app away.
- [ ] Settings → Offline → "Download on Wi-Fi only" on: on mobile data the download waits and says
      so. Switch the setting off: it goes on over mobile data.
- [ ] Set the storage limit to the smallest value and download more than fits: it stops, says the
      limit is reached, and what was downloaded still plays. Raise the limit: it goes on.
- [ ] Choose a lower download quality, download another album, and compare its size.
- [ ] Remove one download, then "Remove all downloads". Android's own storage screen shows the
      space come back.

Without a connection:

- [ ] **Aeroplane mode for a day.** The app opens, says there is no connection, and plays everything
      downloaded: from Downloads, from the album's own page, from the playlist. Track changes have
      no gap. Tracks that are not downloaded are greyed and say why when tapped.
- [ ] While offline: like two tracks, take a like away, play a few tracks to the end, skip others
      after a few seconds, add a downloaded track to a playlist of your own.
- [ ] Reconnect. Within a minute the web app shows the likes, the listening history has the plays
      **once each and at the time you heard them**, and the playlist has the track.
- [ ] Lock the phone offline and let a downloaded album play for an hour.

Following the server:

- [ ] With the playlist downloaded: add a track to it in the web app and remove another. Open the
      app with a connection: the new track downloads, the removed one is gone from the phone.
- [ ] Delete a downloaded track's file on the server and rescan. The app says the track is no longer
      on the server and drops it.
- [ ] **Remove the permission:** in the web app, Settings → User Management, switch "Keep music
      offline" off for the test user. Open the app: the downloads are removed, the download buttons
      are gone, and it says why. Switch it on again: downloading works again.
- [ ] **Unlink the device** in the web app while it holds downloads: the app returns to the first
      screen and Android's storage screen shows the space come back.
- [ ] As an administrator, link the phone and look at Settings → Native Apps in the web app: the
      phone's key says "No administrator rights".

## Podcasts, audiobooks and the rest (phase 5)

Needs a server of v1.46.0 or later. For audiobooks the server must be connected to an Audiobookshelf
server with at least one book of several chapters. Everything in this section is shown only where
the server says it has it: on an older server the app looks and works as before.

Podcasts (Library → Podcasts):

- [ ] Find podcasts (the + at the top): the popular ones are listed. Open one: its description and
      latest episodes show, with "Subscribe". Subscribe: the podcast's own page opens.
- [ ] Subscribe to one by its feed address. Type an address that is not a feed: the app says the
      feed could not be read, next to the field, and nothing is added.
- [ ] A podcast's page: the episodes, newest first, with how far each was listened to ("12:00
      left", "Finished"). Switch to "Oldest". With more than 50 episodes, "Show more" reads the
      next ones.
- [ ] The big button resumes the episode listened to last; tapping an episode plays it from its place.
- [ ] Play an episode. The player has 10 s back and 30 s forward, and the speed. It has no shuffle,
      repeat, queue, like or lyrics. On the lock screen and a headset, next and previous skip 30 s
      forward and 10 s back.
- [ ] Change the speed of a podcast, then play a book: the book keeps its own speed. The voice keeps
      its pitch.
- [ ] **Half here, half there:** listen to half an episode on the phone, pause, and open the same
      episode in the web app: it continues where the phone stopped. Do it the other way round, then
      open the podcast's page in the app: the episode's place is the web app's.
- [ ] Listen to an episode to its end: it is marked as finished, in the app and in the web app.
- [ ] An episode's menu (⋮): "Mark as not listened" starts it over, in the web app too.
- [ ] The page's menu (⋮ at the top): "Check for new episodes" says whether new ones were found,
      and they show in the list.
- [ ] A long episode (an hour or more): seek to the middle and near the end; it plays from there.
- [ ] Download an episode from its menu. It shows in Downloads under the podcast's name, and in
      Library → Podcasts under "Downloaded episodes". Switch to aeroplane mode and play it from
      either place. Listen for a while, reconnect: the web app has the place you reached.
- [ ] With a user who may not keep music offline, the episode menu has no download.
- [ ] Remove a downloaded episode from Downloads: the question says the episode stays on the
      server.
- [ ] The page's menu → "Remove podcast": after the question the podcast is gone from the list, and its
      downloaded episodes from the phone.

Audiobooks (Library → Audiobooks):

- [ ] The books are listed: those being listened to first under "Continue Listening", then single
      books, then each series with its books in order ("Book 1", "Book 2").
- [ ] Open a book: the description, the narrator, how much is left, and the chapters. Tap a chapter
      in the middle: it plays from there.
- [ ] The player shows the chapter's title, the place in the whole book, and previous and next
      chapter. Sleep timer: "When this chapter ends" is offered, and stops there; next time it continues
      from there. For a book without chapters, and for an episode, it is not offered.
- [ ] **Half here, half there**, as for a podcast, and check that Audiobookshelf itself shows the
      same place.
- [ ] A book of several files plays from one file into the next without a stop.
- [ ] "Reset progress" on a book, after the question: the book is at its beginning, in the web
      app too.
- [ ] Books cannot be downloaded: there is no download button for them anywhere.
- [ ] After a book or an episode, start music again: the music queue is not mixed up with the book.
- [ ] With Audiobookshelf switched off on the server, Library → Audiobooks is not there.

Notifications:

- [ ] Home and Library have a bell. Request an album in the web app and wait for it: with the app
      open, the bell's number goes up without reloading anything.
- [ ] Open the list: the unread ones are marked. Tap one about an album: the album opens, and the
      notification is read, in the web app too. Mark one as read, dismiss one, then "Mark all as
      read" and "Clear all" (after a question): the web app shows the same.
- [ ] Settings → Notifications → "Check in the background" is off at first. Switch it on: Android 13
      and later ask whether the app may show notifications. Refuse: the switch stays off and the
      app says why. Allow: it is on.
- [ ] With it on, close the app, cause a notification on the server and wait up to an hour (the
      check runs about every half hour, only with a connection): Android shows one notification,
      in the app's own channel, "News from your server". Tap it: the app opens on the list.
- [ ] Notifications already seen in the app are not announced again.
- [ ] Unlink or sign out with the check on: no notification comes any more.

Search by sound, Song Path, Discover Weekly and Release Radar:

- [ ] Search → "Sound": "calm piano", "fast and loud" give a list of tracks that plays. With the
      analysis switched off on the server, that choice is not there.
- [ ] A track's menu → "Song Path from here": search for the track to end on and pick it. The path
      is listed and "Play all" plays it in order. Two tracks without a path between them say so.
- [ ] Home → Discover Weekly shows this week's tracks; "Play all" and a tap on a track play them.
      Tracks still on their way are counted under the list, not listed.
- [ ] Home → Release Radar shows what is coming and what came out. With a user who may request
      albums, request one: it says "Requested". With a user who may not, the button is not there.
- [ ] Without a connection: Library → Podcasts shows the downloaded episodes, and nothing offers to
      find or subscribe.
- [ ] With audiobooks, the analysis or the download manager switched off on the server, the
      matching parts of the app are not shown, and nothing else breaks.

## Unlinking

- [ ] While music plays, remove the phone in the web app's device list. Within a moment the music
      stops and the app is back at the first screen, saying the device was removed.

## Battery

- [ ] Over one evening, compare battery use with the player you use now (Symfonium), in Android's
      battery settings, for about the same listening time. Note both figures.

## What to send back

The ticks, and for each failure the step and what happened. If the app closed by itself, a bug
report from Android's developer options (or just the time it happened) helps.
