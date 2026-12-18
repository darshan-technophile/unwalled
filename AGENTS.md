# Unwalled Web Music Player

## Tech Stack
- React 19 + Vite + TypeScript
- Express server (`server.ts` for local dev) + Vercel serverless functions (`api/`)
- Tailwind CSS v4, Zustand, TanStack Query, Sonner, Lucide React
- YouTube search: `yt-search`; YouTube audio: `youtubei.js`, itag 140 m4a preferred. From Vercel's datacenter IPs every client returns LOGIN_REQUIRED/no formats, so the resolver first mints a BotGuard PO token (`bgutils-js` + `jsdom`, fresh mint per resolve with jsdom globals continuously applied through the Innertube call, restored after; a cached minter with restore/re-apply cycles produced LOGIN_REQUIRED tokens live) and tries VISIONOS + po_token + visitor_data (probe-verified live from Vercel iad1 2026-12-17), then falls back to the plain client chain (VISIONOS, ANDROID_VR, ANDROID, IOS, TV_EMBEDDED, WEB_EMBEDDED, TV, MWEB, WEB_CREATOR, WEB) which works from residential IPs. Every candidate URL is probed with a ranged read past 1 MiB before acceptance (some clients are preview-limited). Traps: dynamic `import()` only for jsdom/bgutils (static imports hit ERR_REQUIRE_ESM in Vercel's loader), jsdom pinned `^26.1.0`, BotGuard interpreter must run with jsdom globals on Node `globalThis` via `new Function` (inside the jsdom window it fails APF:Failed). Relative imports in `api/*.ts` need the `.js` extension or the Vercel ESM runtime cannot find `api/lib/youtube`.
- Lyrics: LRCLIB (free, no key, proper User-Agent)
- Design: Hallmark Ultraviolet (see the stamp at the top of `src/index.css`); keep sloplint at 0 FAIL / 0 REFLEX

## Project Structure
```
api/                  # Vercel serverless functions
  lib/youtube.ts      # Shared resolve/proxy/search/lyrics helpers (also used by server.ts)
  search.ts           # /api/search - YouTube search and pasted links
  top-tracks.ts       # /api/top-tracks - Trending from YouTube
  stream.ts           # /api/stream - Proxied audio, Range passthrough, streamed not buffered
  download.ts         # /api/download - Attachment download, honest .m4a filename
  lyrics.ts           # /api/lyrics - LRCLIB, cleaned title/artist, duration-aware pick
src/
  components/         # React components and views, MobileTabBar for phones
  services/           # audioEngine.ts (one HTML5 element, EQ, analyser), downloadStore.ts (IndexedDB)
  store/              # usePlayerStore, useLibraryStore (persisted, versioned migration)
  types/              # nuclear.ts; AudioSource is 'youtube' | 'local' only
server.ts             # Local dev Express server (same /api routes + Vite middleware)
vercel.json           # Vercel build config (static build + node functions)
vite.config.ts        # Vite config
```

## Local Development
```bash
npm install
npm run dev          # tsx server.ts on port 3000, API included
npm run build        # Vite production build
npm run lint         # tsc --noEmit
```

## Deployment (Vercel)
- Frontend: `@vercel/static-build` to `dist/`
- API: `@vercel/node` for `api/*.ts`
- Routes map `/api/search`, `/api/top-tracks`, `/api/stream`, `/api/download`, `/api/lyrics`

## Key Design Decisions
- YouTube is the only streaming source. One playback path: the HTML5
  audio engine plays same-origin `/api/stream` audio (or an IndexedDB
  blob for downloads), so the 5-band EQ and the visualizer analyser
  apply to every track. No iframe player, no synthetic visualizer data.
- The stream proxy pipes upstream bytes to the Node response with Range
  passthrough. Never return a web `Response` from a Node handler, and
  never buffer a whole track in memory.
- Downloads are real: streamed fetch with progress, file saved to the
  device as `.m4a`, blob kept in IndexedDB for offline in-app playback,
  removed with the download item. No simulated progress, no mislabelled
  extensions.
- Lyrics failures and no-matches are shown honestly. No mock lyrics.
- Stream failures surface a visible error with retry/skip in the player
  bar. No silent fallback to a different track's audio.
- Persisted state migrates on load: non-YouTube/local tracks are
  filtered from favorites, playlists, downloads and history.
- No pre-added playlists or favorites; clean state on first load.
## Tauri app streaming (Pi hardware lesson, 2026-12-17)
- Playback transport is a localhost HTTP server (`src-tauri/src/protocol.rs`,
  tiny_http, 127.0.0.1 random port + token path, Range + CORS), NOT the
  `unwalled://` custom URI scheme. Custom schemes are fragile for HTML5
  media in WebKitGTK: on a real Raspberry Pi the AppImage web process died
  on play and the .deb showed a generic stream error. Custom protocol stays
  registered as fallback only. Frontend gets the base via `stream_base_url`
  command (`tauriStreamUrl()` in platform.ts).
- Resolver/stream diagnostics go to stderr (`[unwalled resolve]`,
  `[unwalled stream]`); the UI banner probes the stream URL and surfaces
  the real status/detail. Keep both.
- Linux .deb depends include gstreamer1.0-plugins-base/-good/-libav;
  AppImage sets bundleMediaFramework. CI build machines must have the
  plugin packages installed for bundling (workflow apt lines).
- Pi hardware round 2 (2026-12-18): music played but seek did nothing
  and downloads failed "error decoding response body". Seek: tiny_http
  from_data sets Content-Length itself; adding our own duplicated the
  header and WebKitGTK treated the stream as non-seekable (no Range
  request ever arrived). respond() now skips the duplicate (HEAD
  excepted) and Cache-Control is private/max-age, not no-store.
  Downloads: fetch_chunk sends Accept-Encoding: identity (never gzip
  media bytes) and retries each chunk 3x; download_track retries once
  with a fresh resolve and verifies exact final size.

## Shellbeats engine (Linux/Pi, 2026-12-18)
- DS pivot: Unwalled is a GUI around Shellbeats (lalo-space/shellbeats
  v0.8.0, GPL-3.0) used as-is, not a reimplementation. Custom Rust
  Innertube resolver/localhost stream/download path is NOT used on
  Linux (protocol.rs cfg'd out there), except trending metadata
  (below). DS confirmed Pi plays/downloads 2026-12-18 and dropped
  Windows/Android: Linux-only (x86_64 + Pi arm64) for now, since
  Shellbeats is Linux/macOS only. Release workflow, README and
  landing are Linux-only; old Windows release assets are not updated.
  Non-Linux code paths remain in tree, harmless and unshipped.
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
  commands.rs routes Linux search/download (queue + poll,
  indeterminate progress)/list (recursive)/delete/downloads_dir to
  Shellbeats; sb_* commands forward playback. Frontend:
  isShellbeatsPlatform() in platform.ts; audioEngine daemon mode polls
  sb_status 500ms, track-ended event advances queue; EQ = mpv af
  lavfi equalizer chain; visualizer has no analyser on Linux and is
  labelled unavailable (no fake data).
- Trending on Linux (2026-12-18, DS: "get the trending from how you
  did previously"): metadata only via the previous Innertube method
  (youtube::trending_tracks, WEB search "trending music" — real
  artist channel/duration/thumbnail/views); playback/downloads
  still Shellbeats by video id. On Innertube error/empty it falls
  back to daemon search "trending music hits", logged to stderr
  (`[unwalled trending]`). A real charts feed was probed first:
  WEB browse FEtrending/FEmusic_charts = 400; WEB_REMIX
  FEmusic_charts returns albums/artists/podcasts shelves with zero
  playable tracks, so no charts feed is used.
- Pi runtime deps: mpv ffmpeg curl libncursesw6 libcurl4 libcjson1
  (deb Depends declares them; build deps libncurses-dev
  libcurl4-openssl-dev libcjson-dev). Shellbeats self-manages yt-dlp
  in ~/.shellbeats/bin. CI must build shellbeats/ and bundle the
  binary next to the app / as resource — workflow file change is
  DS-paste only (Muse GitHub App has no workflows permission).
