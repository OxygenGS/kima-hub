# Desktop app: what to try by hand

Automated tests start the real application, let it find a server, sign in, play, and try to leave the
server. What they cannot cover is a real computer in real use: the installer, the tray, the keyboard's
media keys, sleep and wake, an update. This list is for that. Go through it on **Windows** with the
installer of a pre-release (`desktop-v…`) before a version is released. The macOS and Linux builds
are previews until someone goes through the same list there.

Tick what works. For anything that does not: note the step, what you saw, and the Windows version.

## Before you start

- [ ] A Kima Hub server on version 1.43 or newer, with some music you know well.
- [ ] If your account has two-factor sign-in: the authenticator at hand.

## Installing

- [ ] Download `kima-hub-desktop-<version>-windows-x64.exe`. Windows warns that it does not know the
      publisher (the builds are not signed): **More info → Run anyway**.
- [ ] The installer finishes without asking for administrator rights, and Kima Hub starts.
- [ ] Kima Hub is in the Start menu, with the Kima icon.

## Choosing the server

- [ ] The first window is "Connect to your Kima server", in your Windows language, in Kima's dark look.
- [ ] Type nonsense (`my server`): the app says it is not a server address.
- [ ] Type the address of something that is not Kima (your router): the app says it is not a Kima Hub server.
- [ ] Type your server's address **without** `http://` or `https://`. With an `https` server it opens
      at once. With an `http` server on your home network the app explains that the connection is
      not encrypted and asks before continuing.
- [ ] If you have one: an `https` address with a certificate of your own. The app shows the
      fingerprint and asks. Compare it with your server's, then trust it. Kima opens.
- [ ] Switch the server off, start the app: a page says the server could not be reached, with **Try
      again**. Switch the server on, press Try again: Kima opens.

## Signing in and playing

- [ ] Sign in, with your two-factor code if you use one. Close the app completely (tray → Quit) and
      start it again: you are still signed in.
- [ ] Play an album. Sound, cover and progress are as in the browser.
- [ ] Sound Lab (the equaliser) and crossfade work as in the browser.
- [ ] Click a link that leaves Kima (an artist's external link, or the project link in Settings):
      it opens in your normal browser; the Kima window stays on Kima.

## Tray, media keys, window

- [ ] Close the window with the X while music plays: the music continues, and once a notice says
      Kima Hub keeps running. The Kima icon is in the tray (possibly behind the ^ arrow).
- [ ] Right-click the tray icon: **Play / Pause**, **Next** and **Previous** do what they say.
- [ ] Click the tray icon: the window returns, where and as large as you left it.
- [ ] The keyboard's media keys (play/pause, next, previous) work with the window closed.
- [ ] Windows' own media overlay (press a volume key) shows the title, the artist and the cover.
- [ ] Turn **Keep playing when the window is closed** off in the tray menu: the X now quits the app.
      Turn it on again.
- [ ] Start Kima Hub a second time from the Start menu: no second copy starts; the window comes forward.
- [ ] Press Win+R, type `kimahub://open`, Enter: the Kima window comes forward.
- [ ] Ctrl and + / − / 0 zoom; F5 reloads; F11 goes full screen and back.

## The computer

- [ ] Turn **Start when this computer starts** on in the tray menu. Restart Windows and sign in: the
      Kima icon is in the tray without a window; a click opens it, signed in.
- [ ] Play music, let the computer sleep, wake it: Kima is still there, and Play continues.
- [ ] Unplug the network for a minute while playing, plug it in again: playing continues or resumes
      with Play; the app does not end up on an error page it cannot leave.

## Another server, and removing one

- [ ] Tray → **Other server**: the chooser opens with your server in the list. Its **Remove** button
      removes it; after adding it again you have to sign in again.

## Updating

- [ ] With an older pre-release installed and a newer one published: within a few minutes of
      starting, the tray menu offers **Restart to update to …**. Choosing it restarts into the new version
      (see the version at the bottom of the tray menu). Your server and sign-in are kept.
- [ ] Turn **Look for updates automatically** off: after a restart no update is offered.

## Uninstalling

- [ ] Turn **Start when this computer starts** off. Then Windows Settings → Apps → Kima Hub →
      Uninstall removes the app.
