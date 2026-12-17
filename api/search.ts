import { extractYouTubeVideoId, searchYouTube, youtubeTrackMeta } from './lib/youtube.js';

export default async function handler(req: any, res: any) {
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
    return res.status(502).json({ error: 'search failed', detail: String(err?.message || err), tracks: [], albums: [], artists: [], provider: 'youtube' });
  }
}
