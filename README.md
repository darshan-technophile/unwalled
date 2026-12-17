# unwalled

**music without paywalls.**

Unwalled is a free music player for **Android, Windows, Linux and
Raspberry Pi**. Search
anything on YouTube and play it in full, with a real 5-band equalizer,
lyrics that follow the song, and downloads that land on your device as
actual `.m4a` files. No subscription, no ads, no account.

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
- **a real 5-band equalizer** — every track plays through one audio engine,
  so the EQ and the visualizer process the actual sound, streamed or
  downloaded
- **synced lyrics** — from [LRCLIB](https://lrclib.net), scrolling with the
  song; tap a line to jump to it. No match is reported honestly, never faked
- **downloads are real files** — save any track as an honest `.m4a` file to
  `~/Music/Unwalled` on desktop or app storage on Android, with real
  progress and offline playback in the app. The file is yours to play
  anywhere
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

**No sound on Linux / Raspberry Pi?** Audio playback in the Linux app
runs through GStreamer (WebKitGTK has no audio stack of its own). The
`.deb` declares the plugin packages and apt pulls them in. Current
AppImages bundle them. If an older AppImage prints `GStreamer element
appsrc not found` / `autoaudiosink not found` and stays silent, either
re-download the AppImage or switch to the `.deb` after installing:

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-libav
```

A `Disabled hardware acceleration because GTK failed to initialize GL`
warning on the Pi is harmless: rendering falls back to software.

## how it works

Unwalled is a [Tauri 2](https://tauri.app) app: a React front end in a
native shell, one codebase for Android, Windows and Linux.

The important part is where the audio comes from. Earlier versions streamed
through a server, and YouTube blocks datacenter IPs, so playback from the
cloud kept breaking. The app now resolves audio **on your own device**,
straight from YouTube with
[youtubei.js](https://github.com/LuanRT/YouTube.js), the way your browser
would. No server in the middle means no server bill, nothing to charge you
for, and playback that works from a normal home or mobile connection.

Every track, streamed or downloaded, plays through one HTML5 audio engine.
That single path is what makes the 5-band equalizer and the visualizer
real instead of decorative. Downloads stream the same audio to a real
`.m4a` file on disk (`~/Music/Unwalled` on desktop, app storage on
Android) and play back from that file offline. Lyrics come from LRCLIB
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

## license

No license file yet, so default copyright applies: all rights reserved by
Darshan. Ask before reusing the code.
