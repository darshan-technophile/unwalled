# unwalled

**music without paywalls.**

Unwalled is a free music player for **Android, Windows, Linux and
Raspberry Pi**. Search
anything on YouTube and play it in full, with a real 5-band equalizer,
lyrics that follow the song, and downloads that land on your device as
actual files. No subscription, no ads, no account.

On **Linux and Raspberry Pi**, Unwalled is a GUI around
[Shellbeats](https://github.com/lalo-space/shellbeats) by lalo-space
(GPL-3.0, source in [`shellbeats/`](shellbeats/README.md)): Shellbeats
drives yt-dlp and mpv, Unwalled drives Shellbeats. Same library files
as the Shellbeats terminal UI (`~/.shellbeats/`, `~/Music/shellbeats/`).

Landing page with download buttons: https://unwalled.vercel.app

## screenshots

| desktop | mobile |
| --- | --- |
| ![Unwalled on desktop, dark theme, trending track list with sidebar and player bar](docs/screenshots/desktop.png) | ![Unwalled on a phone, dark theme, track list with compact player and bottom tab bar](docs/screenshots/mobile.png) |

| synced lyrics | equalizer | downloads |
| --- | --- | --- |
| ![Synced lyrics view with the current line highlighted](docs/screenshots/lyrics.png) | ![5-band equalizer panel](docs/screenshots/equalizer.png) | ![Downloads view with saved tracks](docs/screenshots/downloads.png) |

## features

- **search and stream** — search YouTube or paste a YouTube link, play full
  tracks, browse trending on the home screen
- **a real 5-band equalizer** — on Linux/Pi the EQ is mpv audio filters
  in the Shellbeats engine (the visualizer has no analyser feed there
  and says so); elsewhere every track plays through one HTML5 audio
  engine, so EQ and visualizer process the actual sound
- **synced lyrics** — from [LRCLIB](https://lrclib.net), scrolling with the
  song; tap a line to jump to it. No match is reported honestly, never faked
- **downloads are real files** — on Linux/Pi, Shellbeats saves `.mp3`
  files to `~/Music/shellbeats/` (`Title_[videoid].mp3`, shared with the
  Shellbeats TUI); on Windows `.m4a` to `~/Music/Unwalled`, on Android
  app storage. Offline playback in the app either way; the file is
  yours to play anywhere
- **playlists, favorites, queue, history** — your library lives on your
  device, not in somebody else's cloud
- **no ads, no account** — open the app, search, press play
- **light and dark** — lavender by day, violet-black by night; sidebar on
  desktop, bottom tab bar and compact player on your phone

## download

Latest release, **v0.1.0**. Direct links, one tap per platform:

| platform | file | link |
| --- | --- | --- |
| Android (arm64, Android 7+) | `Unwalled-android.apk` | [download .apk](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-android.apk) |
| Windows 10/11 (64-bit) | `Unwalled-windows-x64-setup.exe` | [download .exe](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-windows-x64-setup.exe) |
| Windows 10/11 (64-bit, .msi) | `Unwalled-windows-x64.msi` | [download .msi](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-windows-x64.msi) |
| Linux (any distro) | `Unwalled-linux-x86_64.AppImage` | [download .AppImage](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-x86_64.AppImage) |
| Linux (Debian/Ubuntu) | `Unwalled-linux-amd64.deb` | [download .deb](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-amd64.deb) |
| Raspberry Pi (Pi OS 64-bit) | `Unwalled-linux-arm64.AppImage` | [download .AppImage](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-arm64.AppImage) |
| Raspberry Pi (Pi OS 64-bit, .deb) | `Unwalled-linux-arm64.deb` | [download .deb](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-arm64.deb) |

All releases: https://github.com/darshan-technophile/unwalled/releases

### install notes (read this, the builds are unsigned)

Code-signing certificates and store listings cost money, and Unwalled is a
free side project. So the builds ship unsigned for now and your system will
double-check with you. Unsigned is not the same as unsafe, and the source
is right here if you want to check.

**Android** — the APK is debug-signed and built for arm64. When you open
it, Android will ask you to allow installs from your browser: tap
**Settings** in the prompt, allow it, go back and install. Play Protect may
also warn; choose **Install anyway**.

**Windows** — SmartScreen will say **"Windows protected your PC"**. Click
**More info**, then **Run anyway**. The `.exe` is the normal installer; the
`.msi` is there if you prefer it.


**Linux** — AppImage: make it executable and run it.

```bash
chmod +x Unwalled-linux-x86_64.AppImage
./Unwalled-linux-x86_64.AppImage
```

Debian/Ubuntu package:

```bash
sudo apt install ./Unwalled-linux-amd64.deb
```

**Raspberry Pi** — needs the **64-bit** Raspberry Pi OS (Bookworm or
newer); the 32-bit OS is not supported. A Pi 4 or Pi 5 is recommended
for smooth playback. AppImage:

```bash
chmod +x Unwalled-linux-arm64.AppImage
./Unwalled-linux-arm64.AppImage
```

Or the Debian package:

```bash
sudo apt install ./Unwalled-linux-arm64.deb
```

**Linux / Raspberry Pi engine:** playback, search and downloads run
through Shellbeats + mpv + yt-dlp. The `.deb` declares the runtime
packages (`mpv ffmpeg curl libncursesw6 libcurl4 libcjson1`) and apt
pulls them in; Shellbeats manages its own yt-dlp copy in
`~/.shellbeats/bin/`. For the AppImage, install them once:

```bash
sudo apt install mpv ffmpeg curl libncursesw6 libcurl4 libcjson1
```

If playback fails, the banner shows the daemon's error and
`~/.shellbeats/shellbeats.log` has the detail.

A `Disabled hardware acceleration because GTK failed to initialize GL`
warning on the Pi is harmless: rendering falls back to software.

## how it works

Unwalled is a [Tauri 2](https://tauri.app) app: a React front end in a
native shell, one codebase for Android, Windows and Linux.

The important part is where the audio comes from. Earlier versions streamed
through a server, and YouTube blocks datacenter IPs, so playback from the
cloud kept breaking. Audio is now resolved **on your own device**, the way
your browser would: no server in the middle, no server bill, nothing to
charge you for.

On Linux and Raspberry Pi the engine is
[Shellbeats](https://github.com/lalo-space/shellbeats) by lalo-space
(GPL-3.0): Unwalled spawns `shellbeats --daemon` (a small headless
control-socket mode added in `shellbeats/daemon.patch`, offered
upstream) and drives search, mpv playback, the yt-dlp download queue
and playlists over it. State and files are Shellbeats' own
(`~/.shellbeats/`, `~/Music/shellbeats/*.mp3`), shared with its
terminal UI. The 5-band EQ maps to mpv `af` filters; the visualizer
has no analyser feed from mpv and is labelled unavailable there.
Windows keeps the previous native resolver + HTML5 audio engine
(Shellbeats is Linux/macOS only; Windows' fate is still open), and
Android is planned around youtubedl-android + libmpv with the same
state formats. Lyrics come from LRCLIB
with the title cleaned up first (official-video clutter, featuring credits
and channel suffixes stripped), preferring a synced match near the track
duration.

Design: Hallmark Ultraviolet theme (lavender light, violet-black night,
Outfit over Onest), kept at 0 FAIL / 0 REFLEX by sloplint.

## build from source

Prerequisites:

- Node.js 20+ and npm
- Rust (stable) via [rustup](https://rustup.rs)
- Tauri's system dependencies for your OS:
  https://tauri.app/start/prerequisites/
  (on Linux that includes `libwebkit2gtk-4.1-dev` and friends; on Windows,
  the Microsoft C++ build tools and WebView2)
- For Android additionally: Android Studio or the Android SDK + NDK, and
  the Rust Android targets (`rustup target add aarch64-linux-android` and
  friends). See https://tauri.app/start/prerequisites/#android

On Linux, build the bundled Shellbeats engine first (see
[`shellbeats/README.md`](shellbeats/README.md) for dependencies and
license/source offer):

```bash
make -C shellbeats
export UNWALLED_SHELLBEATS_BIN="$PWD/shellbeats/shellbeats"
```

```bash
git clone https://github.com/darshan-technophile/unwalled.git
cd unwalled
npm install

npm run tauri dev        # desktop app, hot reload
npm run tauri build      # desktop installers for your OS
```

Android:

```bash
npm run tauri android init   # first time only
npm run tauri android dev    # run on a connected device or emulator
npm run tauri android build  # release APK/AAB
```

Useful checks:

```bash
npm run build   # Vite production build of the front end
npm run lint    # tsc --noEmit
```

The repo also still contains the old web version's serverless API under
`api/` and the landing page under `landing/` (what unwalled.vercel.app
serves now). The app itself does not need either.

## credit

Made by **Darshan** — Instagram [@darsh.ml](https://www.instagram.com/darsh.ml/),
GitHub [darshan-technophile](https://github.com/darshan-technophile).

Linux/Raspberry Pi engine: [Shellbeats](https://github.com/lalo-space/shellbeats)
by lalo-space, used as-is as a separate process (see
[`shellbeats/README.md`](shellbeats/README.md)).

## license

No license file yet for the Unwalled GUI code, so default copyright
applies: all rights reserved by Darshan. Ask before reusing the code.
The bundled Shellbeats engine in `shellbeats/` is GPL-3.0; its complete
corresponding source (including `daemon.patch`) is in that directory,
which is the source offer for the bundled binary.
