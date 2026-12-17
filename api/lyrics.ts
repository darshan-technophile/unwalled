import { fetchLyrics } from './lib/youtube.js';

export default async function handler(req: any, res: any) {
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
    return res.status(502).json({ error: 'lyrics failed', detail: String(err?.message || err), plainLyrics: null, syncedLyrics: null, found: false });
  }
}
