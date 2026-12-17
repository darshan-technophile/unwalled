# Unwalled Web Music Player

## Tech Stack
- React 19 + Vite + TypeScript
- Express server (`server.ts` for local dev) + Vercel serverless functions (`api/`)
- Tailwind CSS v4, Zustand, TanStack Query, Sonner, Lucide React
- YouTube search: `yt-search`; YouTube audio: `youtubei.js` client fallback chain (VISIONOS, ANDROID_VR, IOS, TV, MWEB, WEB; itag 140 m4a preferred). Which client works depends on egress IP: VISIONOS serves full ranged reads residentially but returns no playable formats from Vercel datacenter IPs, and some clients' URLs are preview-limited past 1 MiB without a PO token, so every candidate URL is probed with a ranged read past 1 MiB before acceptance. Relative imports in `api/*.ts` need the `.js` extension or the Vercel ESM runtime cannot find `api/lib/youtube`.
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
