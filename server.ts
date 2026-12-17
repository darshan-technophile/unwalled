/**
 * Local dev server for Unwalled.
 *
 * Serves the same /api routes as the Vercel functions in api/, using the
 * shared helpers in api/lib/youtube.ts, then Vite middleware (dev) or the
 * built dist/ (production). YouTube is the only source; audio is proxied
 * same-origin with Range support, lyrics come from LRCLIB, downloads are
 * real attachment responses.
 */
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  extractYouTubeVideoId,
  fetchLyrics,
  proxyYouTubeAudio,
  safeFilenameBase,
  searchYouTube,
  trendingYouTube,
  youtubeTrackMeta,
} from './api/lib/youtube.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json());

app.get('/api/search', async (req: Request, res: Response) => {
  const query = String(req.query.q || '').trim();
  const limit = Math.min(parseInt(String(req.query.limit || '25'), 10) || 25, 50);
  if (!query) {
    return res.json({ tracks: [], albums: [], artists: [], provider: 'youtube' });
  }
  try {
    const videoId = extractYouTubeVideoId(query);
    if (videoId && /youtube\.com|youtu\.be/.test(query)) {
      const track = await youtubeTrackMeta(videoId);
      return res.json({ tracks: [track], albums: [], artists: [], provider: 'youtube' });
    }
    const tracks = await searchYouTube(query, limit);
    return res.json({ tracks, albums: [], artists: [], provider: 'youtube' });
  } catch (err: any) {
    console.error('search failed:', err);
    return res.status(502).json({
      error: 'search failed',
      detail: String(err?.message || err),
      tracks: [],
      albums: [],
      artists: [],
      provider: 'youtube',
    });
  }
});

app.get('/api/top-tracks', async (req: Request, res: Response) => {
  const limit = Math.min(parseInt(String(req.query.limit || '24'), 10) || 24, 50);
  try {
    const tracks = await trendingYouTube(limit);
    return res.json({ tracks });
  } catch (err: any) {
    console.error('top tracks failed:', err);
    return res.status(502).json({ error: 'trending failed', detail: String(err?.message || err), tracks: [] });
  }
});

async function handleAudio(req: Request, res: Response, download: boolean) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition');
  if (req.method === 'OPTIONS') return res.sendStatus(204);

  const raw = String(req.query.sourceId || req.query.id || '').replace(/^yt_/, '');
  const videoId = extractYouTubeVideoId(raw);
  if (!videoId) {
    return res.status(400).json({ error: 'missing or invalid youtube video id' });
  }
  try {
    await proxyYouTubeAudio(req, res, videoId, {
      download,
      filenameBase: download
        ? `${safeFilenameBase(String(req.query.artist || ''), String(req.query.title || 'track'))} [${videoId}]`
        : undefined,
    });
  } catch (err: any) {
    console.error(download ? 'download failed:' : 'stream failed:', videoId, err);
    if (!res.headersSent) {
      return res.status(502).json({
        error: download ? 'download failed' : 'stream failed',
        detail: String(err?.message || err),
      });
    }
    if (!res.writableEnded) res.end();
  }
}

app.all('/api/stream', (req, res) => handleAudio(req, res, false));
app.all('/api/download', (req, res) => handleAudio(req, res, true));

app.get('/api/lyrics', async (req: Request, res: Response) => {
  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  const durationRaw = parseFloat(String(req.query.duration || ''));
  const duration = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null;
  if (!title) {
    return res.status(400).json({ error: 'missing title', plainLyrics: null, syncedLyrics: null });
  }
  try {
    const lyrics = await fetchLyrics(title, artist, duration);
    if (!lyrics) {
      return res.json({ plainLyrics: null, syncedLyrics: null, trackName: title, artistName: artist, found: false });
    }
    return res.json({ ...lyrics, found: true });
  } catch (err: any) {
    console.error('lyrics failed:', err);
    return res.status(502).json({
      error: 'lyrics failed',
      detail: String(err?.message || err),
      plainLyrics: null,
      syncedLyrics: null,
      found: false,
    });
  }
});

async function startServer() {
  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Unwalled running on port ${PORT} [mode: ${isProduction ? 'prod' : 'dev'}]`);
  });
}

startServer().catch((err) => {
  console.error('failed to start server:', err);
  process.exit(1);
});
