import { Innertube, UniversalCache } from 'youtubei.js';
import play from 'play-dl';

function extractYouTubeVideoId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{10,12}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      return url.searchParams.get('v') || null;
    }
    if (host === 'youtu.be') {
      return url.pathname.replace(/^\//, '') || null;
    }
  } catch {}
  return null;
}

let ytInstance: any = null;
async function getYouTubeInstance() {
  if (!ytInstance) {
    ytInstance = await Innertube.create({
      cache: new UniversalCache(true),
      client_type: 'ANDROID_VR' as any,
    });
  }
  return ytInstance;
}

async function resolveYouTubeStream(videoId: string): Promise<string | null> {
  try {
    const yt = await getYouTubeInstance();
    const info = await yt.getBasicInfo(videoId);
    const sd = info.streaming_data;
    const formats = [...(sd?.formats || []), ...(sd?.adaptive_formats || [])];
    const audio =
      formats.find((f: any) => f.has_audio && !f.has_video && f.itag === 140) ||
      formats.find((f: any) => f.has_audio && !f.has_video) ||
      formats[0];
    return audio?.url || null;
  } catch (e) {
    console.warn('YouTube stream resolve failed:', videoId, e);
    return null;
  }
}

// Hardcoded fallback SoundCloud client ID (in case dynamic fetch fails on Vercel)
const FALLBACK_SC_CLIENT_ID = 'cg9ZrSUP4Gz5Y6p9jPnhI8z2lu2FqAvA';

async function getScClientId(): Promise<string> {
  try {
    const cid = await play.getFreeClientID();
    if (cid) return cid;
  } catch {}
  return FALLBACK_SC_CLIENT_ID;
}

export default async function handler(req: any, res: any) {
  const { id, source, sourceId, title, artist } = req.query;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }

  const cleanId = String(sourceId || id || '').replace(/^(yt_|sc_|aud_|dz_)/, '');

  // YouTube: resolve via youtubei.js (ANDROID_VR) and redirect to googlevideo
  const ytVideoId = extractYouTubeVideoId(cleanId || sourceId || id || '');
  const isYouTube = source === 'youtube' || String(id).startsWith('yt_') || !!ytVideoId;
  if (isYouTube) {
    const videoId = ytVideoId || cleanId;
    try {
      const streamUrl = await resolveYouTubeStream(videoId);
      if (streamUrl) {
        return res.redirect(streamUrl);
      }
    } catch (e) {
      console.warn('YouTube stream failed:', e);
    }
  }

  // SoundCloud: proxy audio through serverless function (fixes CORS for HTML5 Audio)
  if (source === 'soundcloud' || String(id).startsWith('sc_')) {
    try {
      const cid = await getScClientId();
      const trackResp = await fetch(
        `https://api-v2.soundcloud.com/tracks/${encodeURIComponent(cleanId)}?client_id=${cid}`
      );
      if (trackResp.ok) {
        const trackData = await trackResp.json();
        const transcodings = trackData.media?.transcodings || [];
        const prog = transcodings.find((m: any) => m.format?.protocol === 'progressive');
        if (prog) {
          const progResp = await fetch(`${prog.url}?client_id=${cid}`);
          if (progResp.ok) {
            const progData = await progResp.json();
            if (progData?.url) {
              // Proxy audio through serverless function to bypass CORS
              const audioResp = await fetch(progData.url, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (compatible; UnwalledMusic/1.0)',
                  'Accept': '*/*',
                  ...(req.headers.range ? { 'Range': req.headers.range } : {}),
                },
              });

              const headers: Record<string, string> = {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
                'Access-Control-Allow-Headers': '*',
                'Accept-Ranges': 'bytes',
              };
              if (audioResp.headers.get('content-type')) headers['Content-Type'] = audioResp.headers.get('content-type')!;
              if (audioResp.headers.get('content-length')) headers['Content-Length'] = audioResp.headers.get('content-length')!;
              if (audioResp.headers.get('content-range')) headers['Content-Range'] = audioResp.headers.get('content-range')!;

              return new Response(audioResp.body, {
                status: audioResp.status,
                headers,
              });
            }
          }
        }
      }
    } catch (e) {
      console.warn('SoundCloud stream failed:', e);
    }
  }

  return res.status(404).json({ error: 'Stream not found' });
}
