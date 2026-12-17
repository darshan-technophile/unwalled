# Unwalled Web Music Player

A free, open web music player that streams from YouTube. No subscriptions, no paywalls. Made by Darshan.S.

## What works

- Search YouTube, or paste a YouTube link, and play full tracks
- Trending tracks on the dashboard
- A real 5-band equalizer and visualizer: audio plays through one HTML5
  element fed by a same-origin stream proxy, so Web Audio can process it
- Synced lyrics from LRCLIB, tap a line to jump to it
- Downloads that save the actual audio file (`.m4a`) to your device and
  keep an offline copy in the browser (IndexedDB) for in-app playback
- Playlists, favorites, queue, history, light and dark themes
- Mobile layout with a bottom tab bar and compact player

## Tech Stack

- React 19 + Vite + TypeScript
- Express server (`server.ts` for local dev) + Vercel serverless functions (`api/`)
- Tailwind CSS v4, Zustand, TanStack Query, Sonner, Lucide React
- YouTube search: `yt-search`; YouTube audio: `youtubei.js` (VISIONOS client, itag 140 m4a preferred; other clients' audio URLs are preview-limited to the first megabyte without a PO token, VISIONOS URLs serve full ranged reads)
- Lyrics: LRCLIB (free, no key)
- Design: Hallmark Ultraviolet theme (lavender light, violet-black night, Outfit over Onest)

## Project Structure

```
api/                  # Vercel serverless functions
  lib/youtube.ts      # Shared resolve/proxy/search/lyrics helpers
  search.ts           # /api/search - YouTube search and pasted links
  top-tracks.ts       # /api/top-tracks - Trending from YouTube
  stream.ts           # /api/stream - Proxied audio with Range support
  download.ts         # /api/download - Same audio as an attachment (.m4a)
  lyrics.ts           # /api/lyrics - LRCLIB synced and plain lyrics
src/
  components/         # React components and views
  services/           # audioEngine.ts (HTML5 + EQ + analyser), downloadStore.ts (IndexedDB)
  store/              # usePlayerStore, useLibraryStore (Zustand, persisted)
  types/              # nuclear.ts (TypeScript types)
server.ts             # Local dev Express server (same /api routes + Vite middleware)
vercel.json           # Vercel build config (static build + node functions)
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

- One playback path: every track plays through the HTML5 audio engine.
  Streamed tracks come from `/api/stream`, which resolves the YouTube
  audio format server-side and proxies the bytes same-origin with Range
  passthrough (seeking works, nothing is buffered whole in memory).
  That is what makes the equalizer and visualizer real.
- Downloads use the same proxy with an attachment disposition and an
  honest `.m4a` filename. The client streams the response for real
  progress, saves the file to the device, and stores the blob in
  IndexedDB so the track plays offline in-app.
- Lyrics are cleaned before searching LRCLIB (official-video clutter,
  featuring credits and channel suffixes stripped), preferring a synced
  match near the track duration. No match is reported honestly.
- Persisted libraries from older versions are migrated on load: tracks
  from removed sources are filtered out, and old fake downloads are
  marked for a fresh download.
- No pre-added playlists or favorites; clean state on first load.
