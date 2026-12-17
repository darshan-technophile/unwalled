import { trendingYouTube } from './lib/youtube.js';

export default async function handler(req: any, res: any) {
  const limit = Math.min(parseInt(String(req.query.limit || '24'), 10) || 24, 50);
  try {
    const tracks = await trendingYouTube(limit);
    return res.json({ tracks });
  } catch (err: any) {
    console.error('top tracks failed:', err);
    return res.status(502).json({ error: 'trending failed', detail: String(err?.message || err), tracks: [] });
  }
}
