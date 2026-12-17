# Unwalled Web Music Player

A free, open web music player that streams from YouTube and SoundCloud. No subscriptions, no paywalls.

## Tech Stack
- React 19 + Vite + TypeScript
- Express server (`server.ts` for local dev) + Vercel serverless functions (`api/`)
- Tailwind CSS v4, Zustand, TanStack Query, Sonner, Lucide React
- YouTube search: `yt-search`; YouTube audio: `youtubei.js` (ANDROID_VR client)
- SoundCloud: `play-dl` + `api-v2.soundcloud.com`

## Project Structure
```
api/                  # Vercel serverless functions
  search.ts           # /api/search - YouTube + SoundCloud search
  top-tracks.ts       # /api/top-tracks - Trending from YT + SC
  stream.ts           # /api/stream - Resolves stream URLs, redirects to audio
src/
  components/         # React components
  services/           # audioEngine.ts (HTML5 audio + visualizer), youtubePlayer.ts (YT IFrame)
  store/              # usePlayerStore, useLibraryStore (Zustand)
  types/              # nuclear.ts (TypeScript types)
  utils/              # audioMath.ts
server.ts             # Local dev Express server (API + Vite middleware)
vercel.json           # Vercel build config (static build + node functions)
vite.config.ts        # Vite config
```

## Local Development
```bash
npm install
npm run dev          # Starts tsx server.ts on port 3000
npm run build        # Vite production build
npm run lint         # tsc --noEmit
```

## Deployment (Vercel)
- Frontend: `@vercel/static-build` → `dist/`
- API: `@vercel/node` → `api/*.ts`
- Routes map `/api/search`, `/api/top-tracks`, `/api/stream` to functions

## Key Design Decisions
- YouTube audio uses `youtubei.js` with `ANDROID_VR` client to get working stream URLs (redirects to `googlevideo.com`)
- SoundCloud audio resolved via `play-dl` + SoundCloud API transcodings, proxied through serverless function to bypass CORS
- Visualizer uses synthetic FFT for YouTube tracks (iframe audio not CORS-accessible), real FFT for SoundCloud
- Deezer removed entirely
- No pre-added playlists/favorites; clean state on first load