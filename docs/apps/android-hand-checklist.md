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

## The car, the speaker, the home screen (phase 6)

In a car, or with the Desktop Head Unit (how to let Android Auto show an app that is not from Google
Play, and how to start the head unit, is in
[the README](../../apps/android/README.md#in-a-car-android-auto)):

- [ ] Kima Hub is among the media apps. Opening it shows Home, Playlists, Albums and Artists, and
      Podcasts, Audiobooks and Downloads when the server and the account have them. In a car that
      shows only four tabs: Home, Library (with the others inside) and Downloads.
- [ ] Home has "Continue" with what was queued last, the recently played artists and the mixes made
      for you; with audiobooks also "Continue listening".
- [ ] Playlists starts with the liked songs. A playlist, an album and an artist's album open and
      list their tracks; a tap plays from that track, and next and previous stay within that list.
- [ ] Albums and artists show their covers. A long list of albums scrolls to its end.
- [ ] A podcast lists its episodes and plays one from where it was left; a book goes on at its
      place. While one plays, the two buttons skip thirty seconds forward and ten back, as on the
      phone.
- [ ] "Play <an artist or an album> on Kima Hub" by voice plays it. "Play music on Kima Hub" plays
      something sensible: what was queued, otherwise something of the library.
- [ ] The search in the car's screen finds artists, albums and tracks, and each plays.
- [ ] Switch the phone to aeroplane mode: the same places are there, each with only what is on the
      phone (the downloaded albums, playlists and episodes; Artists and Audiobooks are empty), and a
      downloaded album plays. Back online, the rest returns.
- [ ] On a phone that is not linked the car shows one line saying so, and nothing else.
- [ ] With the car connected, the phone's own lock-screen player and a headset's buttons work as
      before.

The widget, the tile and the shortcuts:

- [ ] Add the "Kima Hub" widget to the home screen. With nothing queued it says "Nothing playing"
      and has no buttons; a tap opens the app.
- [ ] Play an album: the widget shows the cover, the title and the artist, and follows each track.
      Previous, play/pause and next work from the widget, also with the app swiped away.
- [ ] Play an episode or a book: the outer buttons become ten seconds back and thirty forward.
- [ ] Swipe the app away and wait a few minutes (or restart the phone): the widget still shows what
      was queued, with a play button, and that button starts it again.
- [ ] Add the "Kima Hub" tile to the quick settings. It carries the title of what plays, is lit
      while it plays, and a tap plays or pauses. With nothing queued a tap opens the app.
- [ ] Long-press the app's icon: "Resume playback", "Search" and "Downloads". Each does what it
      says, also when the app was closed. On a phone that is not linked each opens the page to link
      it, and nothing is remembered for later.
- [ ] Unlink: the widget and the tile go back to "Nothing playing".

Playing on a speaker or TV (a server of contract level 5, and a Google Cast speaker on its network):

- [ ] The player of a song has a button "Play on a speaker or TV". It is not there for an episode or
      a book, not without a connection, and not on a server from before level 5.
- [ ] The button opens "Speakers and TVs". While the server looks it says so; then the speakers are
      listed. With none it says where to look; the arrows at the top look again.
- [ ] Pick a speaker: within half a minute the music goes on there from the same place, the phone is
      silent, and the player says "Playing on <speaker>". Shuffle and repeat are not offered
      meanwhile.
- [ ] Play/pause, next, previous and the seek bar in the player steer the speaker; so does the
      small player at the bottom. The position moves on between the moments the server is asked.
- [ ] The speaker's volume is set in the sheet.
- [ ] A headset's play button, or the one on the lock screen, pauses and resumes the speaker; the
      phone stays silent.
- [ ] Pick another album in the app while the speaker plays: it plays on the speaker, not on the phone.
- [ ] "Play on this device" in the sheet: the speaker stops and the phone goes on at the same place.
- [ ] "Stop casting": the speaker stops; the phone is paused at the speaker's track and place.
- [ ] While the speaker plays, the lock screen and the widget name the track the speaker is on
      (paused), also after the speaker went on to the next one with the app in front.
- [ ] Start a cast from the web app while the phone is silent: the phone shows it when the app comes
      to the front, and can steer and stop it. Stop it from the web app: the phone says casting has
      ended.
- [ ] Start a cast from the web app while the phone plays something itself: the phone plays on and
      shows nothing of the cast.
- [ ] Stop the music on the speaker itself (its own button, or the Google Home app): the phone says
      it was stopped on the speaker.
- [ ] While the speaker plays, switch the phone to aeroplane mode: the speaker plays on, the phone
      says the server cannot be reached. Back online it shows where the speaker is now.
- [ ] Restart the server while a speaker plays: the phone says casting has ended and nothing hangs.
      (The speaker may play on what it was given; its own controls stop it.)
- [ ] Start an episode on the phone while the speaker plays music: the speaker stops and the
      episode plays on the phone.
- [ ] The songs the speaker played while the app was in front are in the listening history. (What
      plays while the app is in the background is not counted: the server keeps no count for a
      speaker.)
- [ ] With a server reached over an address the speaker cannot fetch from (a certificate it does not
      trust, a name only the phone resolves), picking a speaker says so in plain words.

## Updates

These need a release of the app that is newer than the build on the phone. The simplest way: install
the build before the newest pre-release, or wait for the next one.

- [ ] **Settings > Updates** has the switch **Look for updates**, on, with one sentence under it that
      reads well in your language.
- [ ] With a newer release published, open the app with a connection and wait a minute. Home shows a
      calm bar that names the newer version; **Settings > Updates** says *Version … is available*.
      No Android notification appears, and nothing is downloaded.
- [ ] **View on GitHub** under Settings > Updates opens the browser on the page of exactly that
      release (`…/releases/tag/android-v<version>`).
- [ ] From `0.7.0-beta.1` on: **Update** in the bar on Home opens Settings > Updates. The first time it
      asks for Android's permission; **Allow in Android settings** opens the page for Kima Hub, and
      after turning on *Allow from this source* and going back the download starts by itself.
- [ ] The download shows a percentage and a progress bar, and **Cancel** stops it. Started again, it
      finishes, *Checking the download…* passes, and Android's own window names Kima Hub and asks
      to update. Confirm: the app closes, comes back as the newer version (Settings > About), and is
      still linked, with the queue and downloads as they were.
- [ ] Say *Cancel* in Android's window instead: the app shows **Update** again, nothing is broken.
- [ ] With music playing, updating stops it for a moment; after the update it can be played again.
- [ ] Turn on aeroplane mode halfway through the download: the settings say that the download did
      not finish, and **Try again** works once there is a connection.
- [ ] Close the bar with its cross instead: it stays away after the app is closed and opened again.
- [ ] Turn the switch off: the line about the newer version goes. Turn it on: it is back, at once.
- [ ] With the switch off from a fresh install (or after clearing the app's storage and turning it
      off before a minute has passed), a day of use shows no request to `api.github.com`, if you
      have a way to see the phone's traffic (a DNS log such as Pi-hole or AdGuard Home will do).
- [ ] With the switch on, that log shows `api.github.com` at most once a day, however often the app
      is opened.
- [ ] In aeroplane mode the app opens as always and says nothing about updates; the check comes by
      itself once there is a connection again.
- [ ] After installing the newer version, nothing about a newer version is said any more.
- [ ] Before linking (a fresh install on the first screen) nothing looks different, and the app does
      not misbehave; after linking, the bar is there if a newer release exists.

## Unlinking

- [ ] While music plays, remove the phone in the web app's device list. Within a moment the music
      stops and the app is back at the first screen, saying the device was removed.

## Battery

- [ ] Over one evening, compare battery use with the player you use now (Symfonium), in Android's
      battery settings, for about the same listening time. Note both figures.

## What to send back

The ticks, and for each failure the step and what happened. If the app closed by itself, a bug
report from Android's developer options (or just the time it happened) helps.
