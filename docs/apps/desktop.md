# Kima Hub for desktop

A guide for someone who runs an OxygenGS Kima Hub server and wants it in a window of its own on a computer. For the phone app see [android.md](android.md); for what the app stores and sends see [the privacy page](../../PRIVACY.md#the-apps).

## What it is

The desktop app is a shell around the web interface **as your own server serves it**. It holds no music and no copy of the interface, so it always matches the server it talks to, and everything the web app can do on a computer works in it: Sound Lab, crossfade, the vibe map and the administrator pages included.

What it adds to a browser tab: a server chooser that checks the address, one window that is always Kima, a tray icon with play and skip, music that goes on when the window is closed, media keys, starting with the computer, and updates by themselves on Windows and Linux.

> [!NOTE]
> **This is a pre-release test version.** The Windows build has been installed and has played music on one real computer; the rest of its checklist is still open. The macOS and Linux builds are previews: they are built and started once by the project's automated checks, and nobody has used them by hand.

It needs a server that runs **Kima Hub v1.43.0 or newer**.

## Downloading and installing

The files are on [the releases page](https://github.com/OxygenGS/kima-hub/releases), in the newest release whose name starts with `desktop-v`. App releases are marked as pre-releases and are never the "latest" release, so they sit between the server's releases.

| System | File | State |
| --- | --- | --- |
| Windows 10 and 11, 64-bit | `kima-hub-desktop-<version>-windows-x64.exe` | Tried by hand, in part |
| Linux, x86-64 | `kima-hub-desktop-<version>-linux-x86_64.AppImage` | Preview |
| macOS, Apple silicon | `kima-hub-desktop-<version>-macos-arm64.dmg` | Preview |
| macOS, Intel | `kima-hub-desktop-<version>-macos-x64.dmg`, when the release has one | Preview |

The first pre-release, `desktop-v0.1.0-beta.1`, carries no Intel file for macOS.

**None of the builds is signed with a publisher's certificate**, and the macOS build is not notarised by Apple. Your system will say so:

- **Windows.** SmartScreen shows "Windows protected your PC". Choose **More info**, then **Run anyway**. Since `0.5.0-beta.1` the installer, in your Windows language, shows the licence (GPL-3.0) and lets you choose the folder; it suggests `C:\Program Files\Kima Hub`. It installs for everyone on the computer, so Windows asks for administrator rights. It puts Kima Hub in the Start menu and on the desktop and starts it when it is done. Nothing else is installed: no service and nothing that runs in the background besides the app itself. An earlier version in your user folder (AppData) is removed, and your servers and sign-in are kept. Updates install over it in the same place; because it is in Program Files, Windows asks for administrator rights at each update.
- **macOS.** Open the `.dmg` and drag Kima Hub to Applications. macOS refuses the first start; allow it under **System Settings > Privacy & Security**, then start it again.
- **Linux.** Make the file executable (`chmod +x kima-hub-desktop-<version>-linux-x86_64.AppImage`) and start it. There is no `.deb` or other package.

Because the builds are unsigned, compare the file with the release's `SHA256SUMS.txt` if you want to be sure of what you got:

```bash
# Linux
sha256sum kima-hub-desktop-<version>-linux-x86_64.AppImage
# macOS
shasum -a 256 kima-hub-desktop-<version>-macos-arm64.dmg
```

```powershell
# Windows
Get-FileHash .\kima-hub-desktop-<version>-windows-x64.exe -Algorithm SHA256
```

## First start

1. The first window is *Connect to your Kima server*. Type your server's address, for example `music.example.com` or `192.0.2.10:3030`, and choose **Connect**. Without `http://` or `https://` in front, the app tries `https` first and then `http`.
2. The app checks that a Kima Hub answers there before it shows anything. When none does, it says what is wrong: *This is not a server address*, *This is not a Kima Hub server*, *The server could not be reached*, or that the server is too old and needs Kima Hub 1.43 or newer.
3. Your server's own sign-in page opens. Sign in as you do in a browser, with your two-factor code if you use one.

The app remembers the server and opens on it next time, signed in. The interface of the chooser follows your system's language (English, Dutch, German, French or Spanish). Kima itself looks as it does in your browser.

### `http` and certificates of your own

- **`https`** with a certificate the computer trusts is used as it is.
- **`http`.** The app says *This connection is not encrypted* and asks before it goes on. For an address on your home network it explains that others on that network could listen in; for an address on the internet, that anyone along the way could. Use `https` when the server is reachable from outside.
- **A certificate of your own.** When the certificate was not issued by an authority the computer knows, the app asks *Do you trust this server?* and shows its SHA-256 fingerprint, the names it was issued for and its end date. Compare the fingerprint with your server's, then choose **Trust this certificate**. That one certificate is then accepted for that one server, and nothing else is. When the server later shows another certificate, the app asks again. There is no setting that accepts every certificate.

### More than one server

**Other server** in the tray menu opens the chooser, with the servers you used under *Your servers*. **Remove** takes a server off the list and removes what its pages kept on this computer, the sign-in included; after adding it again you sign in again.

## Everyday use

### The window

Inside the window is your server's web app; [Using Kima](../using-kima.md) describes it. Only your server loads there. A link to another site opens in your normal browser.

The browser's shortcuts work: reload, zoom in and out, full screen, back and forward. The window opens where and as large as you left it.

### Tray

The Kima icon in the tray (on Windows possibly behind the ^ arrow) has a menu:

- **Show Kima Hub**
- **Play / Pause**, **Next**, **Previous**, while a server is open
- **Other server**
- **Keep playing when the window is closed** (on at first)
- **Start when this computer starts** (off at first)
- **Look for updates automatically** (Windows and the AppImage; on at first)
- the version, and **Quit**

With *Keep playing when the window is closed* on, closing the window leaves the music playing and the app in the tray; the first time, a notice says so. **Quit** stops it. With the switch off, closing the window quits the app.

On Linux the tray icon needs a desktop that shows such icons. Without one, turn *Keep playing when the window is closed* off, or start the app a second time to bring a hidden window back.

### Media keys

The keyboard's play/pause, next and previous keys work, also while the window is closed to the tray. The system's own media controls show the title, the artist and the cover. This is the same mechanism a browser uses; on Windows it is on the checklist that is still open, and on macOS and Linux nobody has tried it.

### Starting with the computer

With **Start when this computer starts** on, Kima Hub starts in the tray, without a window, when you sign in to the computer.

Starting the app a second time brings the window forward instead of starting a second copy.

## Updates

**Windows (the installer) and Linux (the AppImage)** update themselves. Half a minute after it starts and every six hours after that, the app asks GitHub for this project's list of releases. When there is a newer `desktop-v…` release it downloads it, checks it against the release's own metadata and installs it the next time you quit. Since `0.5.1-beta.1` a notification then says the update is ready; click it to restart and update at once. The tray menu also offers **Restart to update to …**.

- A pre-release follows pre-releases and final versions; a final version follows only final versions.
- **Look for updates automatically** in the tray menu turns this off. The app then contacts nobody but your server, and you update by installing a newer file yourself.
- Since `0.5.2-beta.1`, **Look for updates now** in the tray menu asks at once, whatever the setting above says, and a notification tells you what came of it: the newer version is being downloaded, this is the newest version, or GitHub did not answer.
- **macOS** builds cannot update themselves while they are unsigned. Download the newer `.dmg` and replace the app. **Look for updates now** tells you when there is a newer one; click the notification to open its download page.

On Windows, the update from `0.4.0-beta.1` to `0.5.0-beta.1` has been seen to work on a real computer, including the move to Program Files. If an update does not arrive, install the newer file from the releases page over the old one; your servers and sign-in are kept.

## New in 0.5.2-beta.1

**Look for updates when you want.** The tray menu has **Look for updates now**. Until now the app only looked by itself, half a minute after it started and every six hours, and said nothing when there was nothing newer. The new item asks GitHub at once and always answers with a notification.

## New in 0.5.1-beta.1

**The app says when an update is ready.** Once an update has been downloaded, a notification says so. Click it to restart and update now; otherwise it installs when you quit, as before. Earlier versions only added an item to the tray menu, which was easy to miss.

## New in 0.5.0-beta.1

**Installed in Program Files.** The installer now puts Kima Hub in `C:\Program Files\Kima Hub`, for everyone on the computer, instead of in your user folder. Windows asks for administrator rights when installing and at each update. Installing 0.5.0 over an earlier version removes the copy in your user folder; your servers and sign-in stay, as they are kept per user.

## New in 0.4.0-beta.1

**The Windows installer asks before it installs.** It shows the licence, asks whether to install for you only or for everyone on the computer, and lets you choose the folder. Earlier versions installed at once, for you only. An update installs over it without asking again. macOS (drag the app to Applications) and Linux (the AppImage runs as it is) have no installer and are unchanged.

## New in 0.3.0-beta.1

**A linked computer can be given administrator rights.** Until now a linked computer was never an administrator, also when your account is one, and the administrator settings failed in its window. From server v1.48.0 or later, an administrator who approves the link of a desktop app sees a switch under the pairing number: **Give this computer administrator rights**. It is off unless you switch it on.

- Switched on, the administrator settings work in that computer's window. **Anyone who can use the Kima Hub app on that computer can then manage the server**: users, settings, the library. Use it for a computer only you use.
- The choice is made in the web interface, by you, at the moment of approving. The app cannot ask for it, and the switch is not shown for a phone or to an account that is no administrator.
- Settings → Native Apps and the link page mark such a computer with **Administrator rights**. Removing it there ends its access at once. When your account stops being an administrator, the computer stops being one too.
- A computer that is already linked keeps the key it has. To give it the rights, sign out in the tray menu and link it again.

Nothing else changed in the app.

## New in 0.2.0-beta.1

*Nobody has used a linked window with a real server yet, so treat linking as a test feature. Signing in in the window works as in 0.1.0.*

### Linking this computer

When you add a server, the app asks how to sign in:

- **Link this computer.** In the web interface, open Settings → Native Apps → Link a device and type the code it shows into the app. Give the computer a name, check that the four-digit number is the same on both sides, and approve it in the web interface. The app then holds a key of its own for this computer. The key is kept by your system's keychain (Windows: DPAPI, macOS: Keychain, Linux: the Secret Service, for example GNOME Keyring); your password is not stored.
- **Sign in in the window.** The web interface's own sign-in, as in 0.1.0.

What to know about linking:

- A linked computer shows in Settings → Native Apps on the server and can be removed there. The app then returns to the question how to sign in, with nothing kept.
- **Sign out** in the tray menu, or the web interface's own log-out, removes the key on the server and on the computer. If the server cannot be reached at that moment, the app keeps trying.
- **Administrators:** a linked computer has no administrator rights, and administrator settings fail in a linked window, unless an administrator switched **Give this computer administrator rights** on when approving the link in the web interface (app 0.3.0-beta.1 and server v1.48.0 or later, see above). Without it, use "Sign in in the window" or a browser for those.
- **Linux without a keyring:** the app says that it cannot keep a key safely and offers only the sign-in in the window.
- Servers you added with 0.1.0 keep working as they did. The tray menu offers **Link this computer**.

### Mini player

A small window that stays on top of other windows, with the cover, title and artist of what plays and buttons for previous, play or pause, and next. Switch it on in the tray menu, or with Ctrl+Shift+M (Cmd+Shift+M on macOS) while a Kima window has the focus. A click on the cover brings the main window forward. On Wayland, whether the window stays on top and where it appears is up to the desktop.

## Uninstalling

First turn **Start when this computer starts** off in the tray menu, and choose **Quit**.

- **Windows:** Windows' **Settings > Apps > Kima Hub > Uninstall**.
- **macOS:** move Kima Hub from Applications to the Trash.
- **Linux:** delete the AppImage file.

Uninstalling leaves the app's profile folder behind: your list of servers, the settings and what your server's pages kept (the sign-in). To remove that as well, either use **Remove** on each server in the chooser before you uninstall, or delete the folder afterwards:

| System | Profile folder |
| --- | --- |
| Windows | `%APPDATA%\Kima Hub` |
| macOS | `~/Library/Application Support/Kima Hub` |
| Linux | `~/.config/Kima Hub` |

Nothing on your server changes when you uninstall.

## Known limits

- **Unsigned builds**, with the warnings described above, and no updates by themselves on macOS.
- **macOS and Linux are previews.** Only Windows was tried by hand, and not all of it yet.
- **No offline listening.** The app needs the server. When the server does not answer, the app shows its own page with the address, **Try again** and **Other server**. The web app's "offline" page is not used in the app.
- **A server behind a separate sign-in portal** (Authelia, Authentik, Cloudflare Access and the like) is not recognised: the portal answers instead of Kima.
- **Text fields have no right-click menu.** The keyboard shortcuts for copy and paste work.
- **Permissions for pages.** Your server's pages may go full screen and copy to the clipboard. The camera, the microphone, notifications from pages, location and everything else are refused without a question.
- **Linking as a device** from the web app's **Link a device** page is for the Android app; the desktop app signs in through the server's pages.

To report a problem, see [contributing](../../CONTRIBUTING.md). Leave server addresses and credentials out of public reports.
