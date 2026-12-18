# Unwalled — Linux GUI around Shellbeats

## Tech Stack
- React 19 + Vite + TypeScript front end, Tauri 2 native shell (Rust)
- Engine: Shellbeats daemon (yt-dlp + mpv), see below
- Tailwind CSS v4, Zustand, TanStack Query, Sonner, Lucide React
- Lyrics: LRCLIB (free, no key, proper User-Agent)
- Design: Hallmark Ultraviolet (stamp at top of `src/index.css`);
  keep sloplint at 0 FAIL / 0 REFLEX

## Project Structure
```
src/                  # React GUI: components, views, stores
  services/           # platform.ts (Tauri commands), audioEngine.ts (daemon playback)
src-tauri/src/        # commands.rs, shellbeats.rs (daemon client),
                      # lyrics.rs (LRCLIB), state.rs (types/AppState)
shellbeats/           # upstream Shellbeats + daemon.patch (GPL-3.0)
landing/              # unwalled.vercel.app download page (static)
docs/screenshots/     # README screenshots
.github/workflows/    # release.yml (DS-paste only, see below)
```

## Local Development
```bash
npm install
make -C shellbeats   # build the engine binary
npm run tauri dev    # run the app
npm run build        # Vite production build
npm run lint         # tsc --noEmit
```

## Deployment
- App: GitHub Releases (Linux x86_64 + Pi arm64 .deb/AppImage) via
  the Release workflow; workflow file changes are DS-paste only.
- Landing: Vercel serves `landing/index.html` only (vercel.json).

## Key Design Decisions
- Shellbeats does search, playback and downloads; Unwalled never
  reimplements them. Downloads are real mp3 files in
  ~/Music/shellbeats/, shared with the Shellbeats TUI.
- Lyrics failures and no-matches are shown honestly. No mock lyrics.
- No pre-added playlists or favorites; clean state on first load.
- Persisted state migrates on load: non-YouTube/local tracks are
  filtered from favorites, playlists, downloads and history.
- Pi lessons (2026-12-17/18): custom URI schemes and localhost
  stream servers were fragile in WebKitGTK and the custom resolver
  kept regressing on real hardware; that whole path is deleted.
  Smoke-test on the actual target before scaling a build.

## Shellbeats engine (Linux/Pi, 2026-12-18)
- DS pivot: Unwalled is a GUI around Shellbeats (lalo-space/shellbeats
  v0.8.0, GPL-3.0) used as-is, not a reimplementation. DS confirmed
  Pi plays/downloads 2026-12-18 and dropped Windows/Android:
  Linux-only (x86_64 + Pi arm64) for now, since Shellbeats is
  Linux/macOS only. Release workflow, README and landing are
  Linux-only; old Windows release assets are not updated. Legacy
  web/custom-engine code was deleted 2026-12-18 (api/, server.ts,
  youtube.rs, protocol.rs, downloadStore, .hallmark).
- `shellbeats/` in repo = upstream source + `daemon.patch` (only
  shellbeats.c differs): `--daemon [--socket PATH]` headless mode,
  newline-JSON Unix socket (ping/search/play/play_local/pause/resume/
  stop/seek/volume/mute/set_eq/queue_download/downloads/playlists/
  playlist_songs/playlist_create/playlist_add/status/subscribe/
  shutdown; events track-ended/downloads/status). Surikata version
  check + startup sync are gated off in daemon mode. State/formats
  unchanged: ~/.shellbeats JSON, ~/Music/shellbeats/[Playlist/]
  Title_[videoid].mp3, local-file-preferred playback, playlist_add
  auto-queues download (upstream behaviour).
- Smoke gate passed 2026-12-18 (VM + debian:bookworm container):
  build clean; search/play/seek/pause/resume via mpv IPC; queued
  download via real TUI -> mp3; local playback. Daemon socket test
  passed same list + EQ/volume/playlist/subscribe/shutdown.
- Rust: src-tauri/src/shellbeats.rs spawns/connects daemon
  (UNWALLED_SHELLBEATS_BIN, exe dir, resource dir, PATH; socket
  UNWALLED_SHELLBEATS_SOCKET / XDG_RUNTIME_DIR), reader thread routes
  responses by id and re-emits events as `shellbeats-event`.
  commands.rs routes search/trending (daemon search "trending music hits"; DS confirmed it works on Pi 2026-12-18, do not change)/download (queue + poll,
  indeterminate progress)/list (recursive)/delete/downloads_dir to
  Shellbeats; sb_* commands forward playback. Frontend:
  audioEngine is daemon-only, polls sb_status 500ms, track-ended
  event advances queue; EQ = mpv af lavfi equalizer chain;
  visualizer has no analyser and is labelled unavailable (no fake
  data). Lyrics: src-tauri/src/lyrics.rs (LRCLIB); shared types and
  AppState in state.rs.
- Pi runtime deps: mpv ffmpeg curl libncursesw6 libcurl4 libcjson1
  (deb Depends declares them; build deps libncurses-dev
  libcurl4-openssl-dev libcjson-dev). Shellbeats self-manages yt-dlp
  in ~/.shellbeats/bin. CI must build shellbeats/ and bundle the
  binary next to the app / as resource — workflow file change is
  DS-paste only (Muse GitHub App has no workflows permission).
