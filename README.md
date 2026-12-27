# unwalled

**music without paywalls.**

Unwalled is a free music player for **Linux and Raspberry Pi**. Search
anything on YouTube and play it in full, with a real 5-band equalizer,
lyrics that follow the song, and downloads that land on your device as
actual files. No subscription, no ads, no account.

Unwalled is a GUI around
[Shellbeats](https://github.com/lalo-space/shellbeats) by lalo-space
(GPL-3.0, source in [`shellbeats/`](shellbeats/README.md)): Shellbeats
drives yt-dlp and mpv, Unwalled drives Shellbeats. Same library files
as the Shellbeats terminal UI (`~/.shellbeats/`, `~/Music/shellbeats/`).

Landing page with download buttons: https://unwalled.vercel.app

## screenshots

![Unwalled on desktop: trending tracks, sidebar and player bar](https://github.com/user-attachments/assets/aacc510f-96e8-4915-816c-6175c434ec74)

| synced lyrics | equalizer |
| --- | --- |
| ![Synced lyrics with the current line highlighted](https://github.com/user-attachments/assets/3f6610f3-f559-49e6-a48a-6e134bbb3688) | ![5-band equalizer panel](https://github.com/user-attachments/assets/2967b38c-593f-4d55-b352-cfe990e0d3d7) |

| downloads | mobile |
| --- | --- |
| ![Downloads view with saved tracks](https://github.com/user-attachments/assets/4c0fbf8d-8816-4113-85a0-eec680a9e588) | <img src="https://github.com/user-attachments/assets/f48e17bb-a2ee-4781-b96b-24c76cff4e85" alt="Unwalled on a phone: track list, compact player, bottom tab bar" width="280"> |

## features

- **search and stream** — search YouTube or paste a YouTube link, play full
  tracks, browse trending plus style/language/artist chips on the home
  screen. all-videos / songs / music-videos filter, load-more results,
  recent searches and autocomplete that remember what you typed
- **queue extras** — play next, shuffle, repeat, sleep timer, and autoplay
  related songs when the queue runs out (toggle in settings)
- **folder + playlist import** — point it at a folder of your own files
  (mp3/m4a/flac/…, subfolders included) and it becomes a playlist that
  actually plays; or paste a public Spotify / Apple Music / YouTube
  playlist link, or import a JSON/CSV/M3U file — tracks are matched on
  YouTube with progress shown, and anything unmatched is named, not hidden
- **mini player + sponsorblock** — optional in-app YouTube embed player
  (auto-offered when YouTube walls the stream; downloads/EQ pause in that
  mode), a compact always-on-top mini window, and optional SponsorBlock
  skipping of sponsor/intro/outro segments
- **a real 5-band equalizer** — the EQ is mpv audio filters in the
  Shellbeats engine (the visualizer has no analyser feed from mpv and
  is labelled unavailable, never faked)
- **synced lyrics** — from [LRCLIB](https://lrclib.net), scrolling with the
  song; tap a line to jump to it. No match is reported honestly, never faked
- **downloads are real files** — Shellbeats saves `.mp3` files to
  `~/Music/shellbeats/` (`Title_[videoid].mp3`, shared with the
  Shellbeats TUI). Offline playback in the app; the file is yours to
  play anywhere. drop your own audio files in there too — plain
  `Artist - Title.mp3` with no video id in the name plays fine, and the
  downloads view has a rescan button
- **playlists, favorites, queue, history** — your library lives on your
  device, not in somebody else's cloud
- **shows up like youtube does** — proper mpris media controls, so the
  song, artwork and play/pause/next buttons appear in the gnome/kde
  media widget and notification shade, and keyboard media keys and
  playerctl just work
- **no ads, no account** — open the app, search, press play
- **light and dark** — lavender by day, violet-black by night, 7 accent
  colours in settings (ultraviolet is the house colour); sidebar on
  desktop, bottom tab bar and compact player on your phone

## download

Latest release, **v0.1.0**. Direct links, one tap per platform:

| platform | file | link |
| --- | --- | --- |
| Linux (any distro) | `Unwalled-linux-x86_64.AppImage` | [download .AppImage](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-x86_64.AppImage) |
| Linux (Debian/Ubuntu) | `Unwalled-linux-amd64.deb` | [download .deb](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-amd64.deb) |
| Raspberry Pi (Pi OS 64-bit) | `Unwalled-linux-arm64.AppImage` | [download .AppImage](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-arm64.AppImage) |
| Raspberry Pi (Pi OS 64-bit, .deb) | `Unwalled-linux-arm64.deb` | [download .deb](https://github.com/darshan-technophile/unwalled/releases/latest/download/Unwalled-linux-arm64.deb) |

All releases: https://github.com/darshan-technophile/unwalled/releases

### install notes

Windows and Android builds of this app were dropped on 2026-12-18:
Shellbeats is Linux/macOS only, so Unwalled is Linux-only for now. Old
Windows assets may still sit on the release; they are not updated and
not supported.

**Android?** There's [Unwalled-mobile](https://github.com/darshan-technophile/Unwalled-mobile).
To be clear, the mobile builds are separate from Unwalled — different
codebase, different project. The only things they have in common are
the vision and the features: music without paywalls.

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

**Engine:** playback, search and downloads run
through Shellbeats + mpv + yt-dlp. The `.deb` declares the runtime
packages (`mpv ffmpeg curl libncursesw6 libcurl4 libcjson1`) and apt
pulls them in; Shellbeats manages its own yt-dlp copy in
`~/.shellbeats/bin/` (standalone binary, no system Python needed).
For the AppImage, install them once:

```bash
sudo apt install mpv ffmpeg curl libncursesw6 libcurl4 libcjson1
```

If playback fails, the banner shows the daemon's error and
`~/.shellbeats/shellbeats.log` has the detail.

A `Disabled hardware acceleration because GTK failed to initialize GL`
warning on the Pi is harmless: rendering falls back to software.

## how it works

Unwalled is a [Tauri 2](https://tauri.app) app: a React front end in a
native shell, Linux x86_64 and Raspberry Pi arm64.

The important part is where the audio comes from. Earlier versions streamed
through a server, and YouTube blocks datacenter IPs, so playback from the
cloud kept breaking. Audio is now resolved **on your own device**, the way
your browser would: no server in the middle, no server bill, nothing to
charge you for.

The engine is
[Shellbeats](https://github.com/lalo-space/shellbeats) by lalo-space
(GPL-3.0): Unwalled spawns `shellbeats --daemon` (a small headless
control-socket mode added in `shellbeats/daemon.patch`, offered
upstream) and drives search, mpv playback, the yt-dlp download queue
and playlists over it. State and files are Shellbeats' own
(`~/.shellbeats/`, `~/Music/shellbeats/*.mp3`), shared with its
terminal UI. The 5-band EQ maps to mpv `af` filters; the visualizer
has no analyser feed from mpv and is labelled unavailable. Lyrics come from LRCLIB
with the title cleaned up first (official-video clutter, featuring credits
and channel suffixes stripped), preferring a synced match near the track
duration.

Design: Hallmark Ultraviolet theme (lavender light, violet-black night,
Outfit over Onest), kept at 0 FAIL / 0 REFLEX by sloplint.

## build from source

Prerequisites:

- Node.js 20+ and npm
- Rust (stable) via [rustup](https://rustup.rs)
- Tauri's Linux system dependencies:
  https://tauri.app/start/prerequisites/ (`libwebkit2gtk-4.1-dev` and friends)
- Shellbeats build deps: `libncurses-dev libcurl4-openssl-dev libcjson-dev`
- Runtime: `mpv ffmpeg curl`

Build the bundled Shellbeats engine first (see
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
npm run tauri build      # AppImage + .deb
```

Useful checks:

```bash
npm run build   # Vite production build of the front end
npm run lint    # tsc --noEmit
```

The landing page under `landing/` is what unwalled.vercel.app
serves; the app itself does not need it.

## credit

Made by **Darshan** — Instagram [@darsh.ml](https://www.instagram.com/darsh.ml/),
GitHub [darshan-technophile](https://github.com/darshan-technophile).

Engine: [Shellbeats](https://github.com/lalo-space/shellbeats)
by lalo-space, used as-is as a separate process (see
[`shellbeats/README.md`](shellbeats/README.md)).

## license

Unwalled is free software: you can redistribute it and/or modify it
under the terms of the GNU General Public License v3.0 — see
[`LICENSE`](LICENSE). Copyright (C) 2026 Darshan Saravanan.
The bundled Shellbeats engine in `shellbeats/` is GPL-3.0; its complete
corresponding source (including `daemon.patch`) is in that directory,
which is the source offer for the bundled binary.
