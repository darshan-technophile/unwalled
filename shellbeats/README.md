# Shellbeats (bundled engine)

Unwalled's Linux/Raspberry Pi playback, search and download engine is
[Shellbeats](https://github.com/lalo-space/shellbeats) by **lalo-space**,
used as-is as a separate process. Unwalled is the GUI around it: the app
spawns `shellbeats --daemon` and drives it over a Unix control socket
(newline-delimited JSON). Shellbeats in turn drives yt-dlp (search,
downloads) and mpv (playback). State lives in `~/.shellbeats/`, downloads
in `~/Music/shellbeats/` as `Title_[videoid].mp3` — the same files the
Shellbeats terminal UI uses, so both frontends share one library.

## License and source offer

Shellbeats is licensed under the **GNU General Public License v3.0**
(see `LICENSE` in this directory). This directory contains the complete
corresponding source of the bundled Shellbeats binary, including the one
modification Unwalled carries:

- `daemon.patch` — adds the headless `--daemon` control-socket mode
  (search/play/pause/seek/volume/EQ/download-queue/playlist/status
  commands) and gates the Surikata version check/startup sync in daemon
  mode. It is offered upstream; everything else is upstream v0.8.0
  unchanged.

Build it the upstream way:

```bash
# Debian/Raspberry Pi OS:
sudo apt install gcc make libncurses-dev libcurl4-openssl-dev libcjson-dev mpv ffmpeg curl
make
./shellbeats --daemon --socket /tmp/shellbeats_daemon.sock
```

Runtime dependencies: `mpv`, `ffmpeg`/`ffprobe` (downloads), `curl`
(yt-dlp self-update; Shellbeats manages its own yt-dlp copy in
`~/.shellbeats/bin/`). mpv and ffmpeg are under their own (L)GPL terms;
yt-dlp is Unlicense.

Credit: Shellbeats © lalo-space and contributors. Unwalled GUI by
Darshan (@darsh.ml, github.com/darshan-technophile).
