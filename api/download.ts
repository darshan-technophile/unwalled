import { extractYouTubeVideoId, proxyYouTubeAudio, safeFilenameBase } from './lib/youtube.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Disposition');
  if (req.method === 'OPTIONS') return res.sendStatus(204);

  const raw = String(req.query.sourceId || req.query.id || '').replace(/^yt_/, '');
  const videoId = extractYouTubeVideoId(raw);
  if (!videoId) {
    return res.status(400).json({ error: 'missing or invalid youtube video id' });
  }
  try {
    await proxyYouTubeAudio(req, res, videoId, {
      download: true,
      filenameBase: `${safeFilenameBase(String(req.query.artist || ''), String(req.query.title || 'track'))} [${videoId}]`,
    });
  } catch (err: any) {
    console.error('download failed:', videoId, err);
    if (!res.headersSent) {
      return res.status(502).json({ error: 'download failed', detail: String(err?.message || err) });
    }
    if (!res.writableEnded) res.end();
  }
}
