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
- [ ] From `0.5.0-beta.1`: the installer speaks your Windows language, shows the GPL-3.0 licence,
      suggests `C:\Program Files\Kima Hub` and lets you change it. Windows asks for administrator
      rights once. Kima Hub starts at the end and is on the desktop and in the Start menu.
- [ ] Installed over an earlier version (which installed itself in AppData), your servers and
      sign-in are kept, and Settings > Apps lists Kima Hub once.
- [ ] An update by itself asks for administrator rights once, then restarts as the newer version.
- [ ] From `0.5.1-beta.1`: once an update is downloaded, a notification says it is ready. Clicking it
      restarts the app as the newer version.
- [ ] From `0.5.2-beta.1`: **Look for updates now** in the tray menu answers with a notification: the
      newest version, a newer one being downloaded, or that GitHub did not answer.
- [ ] Kima Hub is in the Start menu, with the Kima icon.

## Choosing the server

- [ ] The first window is "Connect to your Kima server", in your Windows language, in Kima's dark look.
- [ ] Type nonsense (`my server`): the app says it is not a server address.
- [ ] Type the address of something that is not Kima (your router): the app says it is not a Kima Hub server.
- [ ] Type your server's address **without** `http://` or `https://`. With an `https` server it opens
      at once. With an `http` server on your home network the app explains that the connection is
      not encrypted and asks before continuing.
- [ ] If you have one: an `https` address with a certificate of your own. The app shows the
      fingerprint and asks. Compare it with your server's, then trust it.
- [ ] A server the app has not seen before then asks **Sign in on this computer**. For this part of
      the list choose **Sign in in the window**: Kima opens on its sign-in page. (Linking is the
      section [Phase 7](#phase-7-a-linked-computer-and-the-mini-player) below.)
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

- [ ] Tray → **Other server**: the chooser opens with your server in the list (a linked one says
      **Linked**). Its **Remove** button removes it; after adding it again you have to sign in again.

## Updating

- [ ] With an older pre-release installed and a newer one published: within a few minutes of
      starting, the tray menu offers **Restart to update to …**. Choosing it restarts into the new version
      (see the version at the bottom of the tray menu). Your server and sign-in are kept.
- [ ] Turn **Look for updates automatically** off: after a restart no update is offered.

## Phase 7: a linked computer and the mini player

New in `0.2.0`. Go through this on **every system you have**: the keychain is a different one on
Windows (DPAPI), macOS (Keychain) and Linux (GNOME Keyring or KWallet), and no automated test uses a
real macOS Keychain or a real Linux keyring. Note the system and its version with every answer.

Before you start: your server open in a normal browser, signed in, on **Settings → Native Apps →
Link a device**. If your server is reached over plain `http` on your home network, or over `https`
with a certificate of your own, do the whole section with that server: linking must behave there
exactly as the rest of the app does.

### Upgrading from 0.1.0

- [ ] With 0.1.0 installed and signed in, install 0.2.0 over it: Kima opens as before, still signed
      in, without any question. The tray menu now offers **Link this computer** and **Mini player**.

### Linking

- [ ] Remove your server in the chooser (tray → Other server → Remove) and add it again: after the
      address the app asks **Sign in on this computer**, with **Link this computer** and **Sign in
      in the window**.
- [ ] Choose **Link this computer**. Type a wrong code (`ZZZ999`): the app says the server does not
      know this code.
- [ ] Type the code from the browser, in lower case and with a space in it; give the computer a name.
      The app shows a four-digit number and waits. The browser shows the same name **and the same
      number**. Press **Deny** there: the app says the request was denied.
- [ ] Make a new code, link again, press **Approve**: Kima opens, signed in as you, without a
      password having been typed in the app. macOS only: note whether the system asked for
      permission to use the keychain, and what the question said.
- [ ] The browser's device list now shows this computer under the name you gave. Note what it says
      about the kind of app and its version.
- [ ] Play an album: sound, covers, the queue and the notifications (the bell) work as in the browser.
      Sound Lab and crossfade work.
- [ ] Tray menu: it says **Linked as** your user name, and offers **Sign out**.
- [ ] Quit the app (tray → Quit) and start it again: signed in at once. Restart the computer and
      start it: signed in at once.
- [ ] Look at the app's folder (Windows: `%APPDATA%\Kima Hub`; macOS: `~/Library/Application
      Support/Kima Hub`; Linux: `~/.config/Kima Hub`): `keys.json` holds your server's address and
      one long unreadable text, and `settings.json` holds no key. Linux: `keys.json` is readable by
      you only (`ls -l` shows `-rw-------`).
- [ ] If your account is an administrator: open Settings in the linked window. The administrator
      sections fail to load or to save (this is intended: a computer linked without the switch
      below is no administrator). Note how the pages show it, and whether that is clear enough.

### Administrator rights for a linked computer

New in `0.3.0`, and it needs server v1.48.0 or later. Do this with an administrator's account
and, for the fourth item, with a standard account as well.

- [ ] The question **Sign in on this computer** says that an administrator can give the rights while
      approving in Kima on the web, in the language of the app.
- [ ] Link as an administrator. While the app waits, the browser shows, under the number, a switch
      **Give this computer administrator rights** with one sentence about what it means. It is
      **off**. Approve without touching it: in the linked window the administrator sections fail as
      before, and the device list says **No administrator rights** for this computer.
- [ ] Sign out in the tray menu and link again. Switch it **on**, then approve: the administrator
      sections in the linked window load and save (change a harmless setting and change it back).
      The device list in the browser, and the list on the link page, mark this computer with
      **Administrator rights**.
- [ ] Link the same computer with a standard account: the browser shows no switch.
- [ ] Link a phone with the administrator's account: the browser shows no switch.
- [ ] With the switch on, wait with approving until the app has asked again (about 45 seconds; the
      prompt in the browser disappears and comes back): the switch is still as you set it for the
      same computer. Note what you see.
- [ ] In the browser, remove the computer that has the rights from the device list: the app returns
      to **Sign in on this computer**, as for any removed device.
- [ ] If you have a second administrator: let that one take the administrator role away from your
      account while the computer is linked with the rights. The administrator sections in the linked
      window fail at the next click, and the music goes on.

### Removed on the server, and signing out

- [ ] In the browser, remove this computer from the device list. Within half a minute, or at the
      next click in the app, the Kima window closes and the app asks **Sign in on this computer**
      with the notice that the device was removed from your account. `keys.json` holds no key.
- [ ] Link again. Tray → **Sign out**: the app asks first. Cancel: nothing changes. Sign out: the
      window closes, the app asks how to sign in, and the browser's device list no longer shows this
      computer (reload the page).
- [ ] Link again. In the Kima window itself choose **Log out**: the same happens as with the tray's
      Sign out, and the computer is gone from the device list.
- [ ] Link again. Stop the server (or unplug the network), then tray → Sign out: the app signs out at
      once. Start the server again and wait up to ten minutes, or restart the app: the computer
      disappears from the browser's device list by itself.
- [ ] Link again, then tray → Other server → **Remove** your server: the computer disappears from the
      device list.
- [ ] Choose **Sign in in the window** instead, sign in with your password (and two-factor code):
      everything is as in 0.1.0. Then tray → **Link this computer** and link: Kima reloads signed in
      with the key, and Sign out afterwards leaves you signed out (the earlier password sign-in does
      not come back).

### A computer without a keychain (Linux)

- [ ] On a desktop **with** GNOME Keyring or KWallet (GNOME, KDE Plasma, Cinnamon, XFCE): linking is
      offered and works as above, also after logging out of the desktop and in again.
- [ ] Start the app with no keyring running (a bare window manager, or the AppImage started from a
      terminal with `--password-store=basic` behind its name): for a new server the app says calmly that this computer has no
      keychain it can use, and offers only **Sign in in the window**. No `keys.json` is written.
- [ ] Link on a desktop with a keyring, then start the app once with `--password-store=basic`: the
      app says the key could not be read and asks; `keys.json` is unchanged. Start it normally
      again: signed in at once.

### The mini player

- [ ] Play something. Tray → **Mini player**: a small dark window appears in the bottom right corner,
      on top of other windows, with the cover, the title and the artist. It does not take the
      keyboard away from the program you were typing in.
- [ ] Its previous / play-pause / next buttons do what they say, and the Kima window follows. Pause in
      the Kima window (or with a media key): the mini player's button changes within a second.
- [ ] The next track's title and cover appear within a second or two of the change. Do this once
      **linked** and once **signed in in the window**: the cover shows in both.
- [ ] Close the Kima window to the tray: the mini player stays and keeps working. A click on its
      cover brings the Kima window back.
- [ ] Drag the mini player elsewhere (also onto a second screen), close it with its X, open it again:
      it opens where you left it. Unplug the second screen and open it: it is back on the first.
- [ ] With the Kima window in front, Ctrl+Shift+M (macOS: Cmd+Shift+M) opens and closes it. A plain M
      still mutes.
- [ ] Open a full-screen video or game in another program: note whether the mini player stays on top
      (it should on Windows and macOS for ordinary windows; over real full screen it may not).
- [ ] Linux under Wayland: note whether it stays on top and whether it opens where you left it; some
      desktops decide both themselves.
- [ ] Stop playing and clear the queue: the mini player says **Nothing playing** and its buttons
      are greyed out. Quit the app: the mini player goes with it.
- [ ] Windows: the mini player has no button in the taskbar. In your Windows language, the tooltips of
      its buttons and the tray entry are translated.

## Uninstalling

- [ ] Turn **Start when this computer starts** off. On a linked computer, **Sign out** first, so its
      key leaves your account. Then Windows Settings → Apps → Kima Hub → Uninstall removes the app.
