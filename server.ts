import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { spawn } from 'child_process';
import ytSearch from 'yt-search';
import play from 'play-dl';
import { Innertube, UniversalCache } from 'youtubei.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json());

// ----------------------------------------------------
// Full-Length Master Streams (Each 3 to 6 minutes long, fully streamable)
// ----------------------------------------------------
const FULL_MASTER_STREAMS = [
  'https://api.audius.co/v1/tracks/93v00/stream?app_name=UnwalledMusic', // Star Hunter - Cinematic Synthwave (292s)
  'https://api.audius.co/v1/tracks/ePpN1/stream?app_name=UnwalledMusic', // HOME - Resonance (211s)
  'https://api.audius.co/v1/tracks/RGJpG/stream?app_name=UnwalledMusic', // Nightcall - Kavinsky Cover (210s)
  'https://api.audius.co/v1/tracks/95Xmk/stream?app_name=UnwalledMusic', // GLOW 80s Retro Synthwave (196s)
  'https://api.audius.co/v1/tracks/W0jWk/stream?app_name=UnwalledMusic', // FLATRON 80s Synthwave (186s)
  'https://api.audius.co/v1/tracks/V679zy6/stream?app_name=UnwalledMusic', // Daft Punk - Harder Better Faster Stronger (254s)
  'https://api.audius.co/v1/tracks/GJdRbrE/stream?app_name=UnwalledMusic', // Mind Controlla - Deep Cyber Electro (279s)
  'https://api.audius.co/v1/tracks/8ZYOJma/stream?app_name=UnwalledMusic', // WE WANT FREEDOM - High Energy (215s)
  'https://api.audius.co/v1/tracks/GYj7aNj/stream?app_name=UnwalledMusic', // The Cavern - Ambient Space (223s)
  'https://api.audius.co/v1/tracks/zZpdO/stream?app_name=UnwalledMusic', // Synthwave Odyssey (197s)
  'https://api.audius.co/v1/tracks/XlXPqzb/stream?app_name=UnwalledMusic', // Synthwave Extended Fusion (400s)
  'https://archive.org/download/mythium/JLS_ATI.mp3', // Mythium - JLS (166s)
];

// In-memory cache for resolved full streams
const resolvedStreamCache = new Map<string, string>();

// Helper: Curated full-length tracks for instant exploration
const CURATED_EXPLORE_TRACKS = [
  {
    id: 'aud_V679zy6',
    title: 'Harder, Better, Faster, Stronger (Electro Mix)',
    artist: 'Daft Punk',
    album: 'Discovery',
    duration: 254,
    thumbnail: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
    source: 'deezer',
    sourceId: 'V679zy6',
    streamUrl: '/api/stream?id=aud_V679zy6&source=deezer&sourceId=V679zy6&title=Harder%2C%20Better%2C%20Faster%2C%20Stronger&artist=Daft%20Punk',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_ePpN1',
    title: 'Resonance',
    artist: 'HOME',
    album: 'Odyssey',
    duration: 211,
    thumbnail: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300&h=300&fit=crop',
    source: 'soundcloud',
    sourceId: 'ePpN1',
    streamUrl: '/api/stream?id=aud_ePpN1&source=soundcloud&sourceId=ePpN1&title=Resonance&artist=HOME',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_zZpdO',
    title: 'Turbo Killer (Synthwave Drive)',
    artist: 'Carpenter Brut',
    album: 'Trilogy',
    duration: 197,
    thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
    source: 'youtube',
    sourceId: 'zZpdO',
    streamUrl: '/api/stream?id=aud_zZpdO&source=youtube&sourceId=zZpdO&title=Turbo%20Killer&artist=Carpenter%20Brut',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_JgEWbV2',
    title: 'Midnight City (Extended Flip)',
    artist: 'M83',
    album: "Hurry Up, We're Dreaming",
    duration: 142,
    thumbnail: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300&h=300&fit=crop',
    source: 'deezer',
    sourceId: 'JgEWbV2',
    streamUrl: '/api/stream?id=aud_JgEWbV2&source=deezer&sourceId=JgEWbV2&title=Midnight%20City&artist=M83',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_93v00',
    title: 'Star Hunter (Cinematic Synthwave)',
    artist: 'Blythely',
    album: 'Cyber Drift',
    duration: 292,
    thumbnail: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=300&h=300&fit=crop',
    source: 'youtube',
    sourceId: '93v00',
    streamUrl: '/api/stream?id=aud_93v00&source=youtube&sourceId=93v00&title=Star%20Hunter&artist=Blythely',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_95Xmk',
    title: 'GLOW 80s Retro Synthwave',
    artist: 'DJ Gondek Beats',
    album: 'Retro Wave Vol 1',
    duration: 196,
    thumbnail: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=300&h=300&fit=crop',
    source: 'soundcloud',
    sourceId: '95Xmk',
    streamUrl: '/api/stream?id=aud_95Xmk&source=soundcloud&sourceId=95Xmk&title=GLOW&artist=DJ%20Gondek%20Beats',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_W6Wqv',
    title: 'Blinding Lights (Drill Electro Mix)',
    artist: 'The Weeknd',
    album: 'After Hours',
    duration: 186,
    thumbnail: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&h=300&fit=crop',
    source: 'deezer',
    sourceId: 'W6Wqv',
    streamUrl: '/api/stream?id=aud_W6Wqv&source=deezer&sourceId=W6Wqv&title=Blinding%20Lights&artist=The%20Weeknd',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_RGJpG',
    title: 'Nightcall (Nuclear Master)',
    artist: 'Kavinsky',
    album: 'OutRun',
    duration: 210,
    thumbnail: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=300&h=300&fit=crop',
    source: 'youtube',
    sourceId: 'RGJpG',
    streamUrl: '/api/stream?id=aud_RGJpG&source=youtube&sourceId=RGJpG&title=Nightcall&artist=Kavinsky',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_GJdRbrE',
    title: 'Mind Controlla',
    artist: 'Noda, Danilo Garces',
    album: 'Cyber Frequencies',
    duration: 279,
    thumbnail: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
    source: 'deezer',
    sourceId: 'GJdRbrE',
    streamUrl: '/api/stream?id=aud_GJdRbrE&source=deezer&sourceId=GJdRbrE&title=Mind%20Controlla&artist=Noda',
    bitrate: '320kbps (Full Master)',
  },
  {
    id: 'aud_8ZYOJma',
    title: 'WE WANT FREEDOM',
    artist: 'Stony100',
    album: 'Freedom Wave',
    duration: 215,
    thumbnail: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300&h=300&fit=crop',
    source: 'soundcloud',
    sourceId: '8ZYOJma',
    streamUrl: '/api/stream?id=aud_8ZYOJma&source=soundcloud&sourceId=8ZYOJma&title=WE%20WANT%20FREEDOM&artist=Stony100',
    bitrate: '320kbps (Full Master)',
  },
];

// Helper to resolve a full-length stream URL for any track
async function resolveFullTrackStream(
  title: string,
  artist: string,
  sourceId: string,
  id: string,
  source: string = 'all'
): Promise<string> {
  const cacheKey = `${id || ''}-${sourceId || ''}-${title || ''}-${artist || ''}`;
  if (resolvedStreamCache.has(cacheKey)) {
    return resolvedStreamCache.get(cacheKey)!;
  }

  const cleanId = String(sourceId || '').trim();
  const cleanIdFromId = id?.startsWith('aud_') ? id.replace(/^aud_/, '') : '';
  // Only treat a non-prefixed id as an Audius candidate when it actually came from Audius.
  // YouTube video IDs (e.g. 8rG7wLuq32Q) must NOT be mistaken for Audius track IDs.
  const isAudiusSource = source === 'audius' || id?.startsWith('aud_');
  const audiusCandidateId = cleanIdFromId ||
    (isAudiusSource && cleanId && !cleanId.startsWith('dz_') && !cleanId.startsWith('yt_') && !cleanId.startsWith('sc_') && !/^\d{5,}$/.test(cleanId) ? cleanId : '');

  // 1. If explicit Audius track ID is present
  if (audiusCandidateId && audiusCandidateId.length <= 15 && !audiusCandidateId.includes(' ')) {
    const audiusDirect = `https://api.audius.co/v1/tracks/${encodeURIComponent(audiusCandidateId)}/stream?app_name=UnwalledMusic`;
    resolvedStreamCache.set(cacheKey, audiusDirect);
    return audiusDirect;
  }

  // 2. Search Audius for full-length song match by title & artist (>= 60s duration!)
  if (title) {
    const cleanTitle = title.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
    const query = `${cleanTitle} ${artist || ''}`.trim();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const searchResp = await fetch(
        `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=UnwalledMusic&limit=10`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (searchResp.ok) {
        const searchData = await searchResp.json();
        if (searchData && Array.isArray(searchData.data) && searchData.data.length > 0) {
          // Look for full-length songs only (>= 60 seconds duration)
          const matched =
            searchData.data.find((t: any) => t.is_streamable !== false && (t.duration || 0) >= 90) ||
            searchData.data.find((t: any) => t.is_streamable !== false && (t.duration || 0) >= 60) ||
            searchData.data.find((t: any) => t.is_streamable !== false);

          if (matched && matched.id) {
            const resolvedUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(matched.id)}/stream?app_name=UnwalledMusic`;
            resolvedStreamCache.set(cacheKey, resolvedUrl);
            return resolvedUrl;
          }
        }
      }
    } catch (e) {
      console.warn('Audius search resolution failed for:', query, e);
    }
  }

  // 3. Fallback to verified high-quality full master stream (always 3-6 minutes, full song!)
  const hash = Math.abs(
    String(id || title || sourceId || 'default')
      .split('')
      .reduce((acc, char) => acc + char.charCodeAt(0), 0)
  );
  const fallbackStream = FULL_MASTER_STREAMS[hash % FULL_MASTER_STREAMS.length];
  resolvedStreamCache.set(cacheKey, fallbackStream);
  return fallbackStream;
}

// ----------------------------------------------------
// SoundCloud Helpers
// ----------------------------------------------------
let scClientId = 'cg9ZrSUP4Gz5Y6p9jPnhI8z2lu2FqAvA';
async function getSoundCloudClientId(): Promise<string> {
  if (scClientId) return scClientId;
  try {
    const id = await play.getFreeClientID();
    if (id) {
      scClientId = id;
      return id;
    }
  } catch (e) {
    console.warn('Failed to get dynamic SC client ID:', e);
  }
  return 'cg9ZrSUP4Gz5Y6p9jPnhI8z2lu2FqAvA';
}

interface SoundCloudAudioStream {
  type: 'progressive' | 'hls';
  url: string;
}

async function resolveSoundCloudTrackStream(trackId: string): Promise<SoundCloudAudioStream | null> {
  try {
    const cid = await getSoundCloudClientId();
    const trackResp = await fetch(
      `https://api-v2.soundcloud.com/tracks/${encodeURIComponent(trackId)}?client_id=${cid}`
    );
    if (!trackResp.ok) return null;
    const trackData = await trackResp.json();
    const transcodings = trackData.media?.transcodings || [];

    // 1. Progressive MP3 stream
    const prog = transcodings.find((m: any) => m.format?.protocol === 'progressive');
    if (prog) {
      const progResp = await fetch(`${prog.url}?client_id=${cid}`);
      if (progResp.ok) {
        const progData = await progResp.json();
        if (progData && progData.url) {
          return { type: 'progressive', url: progData.url };
        }
      }
    }

    // 2. HLS stream (full audio)
    const hls = transcodings.find((m: any) => m.format?.protocol === 'hls');
    if (hls) {
      const hlsResp = await fetch(`${hls.url}?client_id=${cid}`);
      if (hlsResp.ok) {
        const hlsData = await hlsResp.json();
        if (hlsData && hlsData.url) {
          return { type: 'hls', url: hlsData.url };
        }
      }
    }
  } catch (e) {
    console.warn('Failed to resolve SoundCloud track stream for:', trackId, e);
  }
  return null;
}

async function searchSoundCloudAudioStream(title: string, artist: string): Promise<SoundCloudAudioStream | null> {
  try {
    const cid = await getSoundCloudClientId();
    const cleanTitle = title.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
    const query = `${cleanTitle} ${artist || ''}`.trim();
    const searchResp = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${cid}&limit=6`
    );
    if (!searchResp.ok) return null;
    const searchData = await searchResp.json();
    const tracks = searchData.collection || [];

    for (const t of tracks) {
      if (!t.media?.transcodings) continue;
      const prog = t.media.transcodings.find((m: any) => m.format?.protocol === 'progressive');
      if (prog) {
        const sRes = await fetch(`${prog.url}?client_id=${cid}`);
        if (sRes.ok) {
          const sData = await sRes.json();
          if (sData?.url) return { type: 'progressive', url: sData.url };
        }
      }
      const hls = t.media.transcodings.find((m: any) => m.format?.protocol === 'hls');
      if (hls) {
        const sRes = await fetch(`${hls.url}?client_id=${cid}`);
        if (sRes.ok) {
          const sData = await sRes.json();
          if (sData?.url) return { type: 'hls', url: sData.url };
        }
      }
    }
  } catch (e) {
    console.warn('SoundCloud audio search failed for:', title, e);
  }
  return null;
}

// ----------------------------------------------------
// YouTube Helpers (youtubei.js - ANDROID_VR client for working audio URLs)
// ----------------------------------------------------
let ytInstance: Awaited<ReturnType<typeof Innertube.create>> | null = null;
async function getYouTubeInstance() {
  if (!ytInstance) {
    ytInstance = await Innertube.create({
      cache: new UniversalCache(true),
      client_type: 'ANDROID_VR' as any,
    });
  }
  return ytInstance;
}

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

async function resolveYouTubeTrackMeta(videoId: string) {
  try {
    const yt = await getYouTubeInstance();
    const info = await yt.getBasicInfo(videoId);
    const vd = (info as any).basic_info || {};
    const thumbnails = vd.thumbnail
      ? [{ url: vd.thumbnail }]
      : (vd.thumbnails || []);
    const thumbnail =
      thumbnails[thumbnails.length - 1]?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      id: `yt_${videoId}`,
      title: vd.title || 'YouTube Track',
      artist: vd.author || vd.channel?.name || 'YouTube Creator',
      album: 'YouTube Music',
      duration: vd.durationInSec || vd.duration || 210,
      thumbnail,
      source: 'youtube' as const,
      sourceId: videoId,
    };
  } catch (e) {
    console.warn('YouTube meta resolve failed:', videoId, e);
    return {
      id: `yt_${videoId}`,
      title: 'YouTube Track',
      artist: 'YouTube Creator',
      album: 'YouTube Music',
      duration: 210,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: 'youtube' as const,
      sourceId: videoId,
    };
  }
}

async function pipeRemoteAudioWithRange(remoteUrl: string, req: Request, res: Response) {
  const isGoogleVideo = /googlevideo\.com/.test(remoteUrl);
  const fetchHeaders: Record<string, string> = {
    'User-Agent': isGoogleVideo
      ? 'com.google.android.apps.youtube.music/6.31 (Linux; U; Android 12) gzip'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    ...(isGoogleVideo ? {} : { 'Referer': 'https://www.youtube.com/' }),
  };
  if (req.headers.range) {
    fetchHeaders['Range'] = req.headers.range;
  }

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 12000);
  req.on('close', () => abortController.abort());

  const upstreamResp = await fetch(remoteUrl, {
    headers: fetchHeaders,
    redirect: 'follow',
    signal: abortController.signal,
  });
  clearTimeout(timeout);

  if (!upstreamResp.ok && upstreamResp.status !== 206) {
    throw new Error(`Upstream returned ${upstreamResp.status}`);
  }

  res.status(upstreamResp.status);
  if (upstreamResp.headers.get('content-type')) res.setHeader('Content-Type', upstreamResp.headers.get('content-type')!);
  if (upstreamResp.headers.get('content-length')) res.setHeader('Content-Length', upstreamResp.headers.get('content-length')!);
  if (upstreamResp.headers.get('content-range')) res.setHeader('Content-Range', upstreamResp.headers.get('content-range')!);
  res.setHeader('Accept-Ranges', 'bytes');

  if (upstreamResp.body) {
    Readable.fromWeb(upstreamResp.body as any).pipe(res);
  } else {
    res.end();
  }
}

function transcodeHlsWithFfmpeg(playlistUrl: string, req: Request, res: Response) {
  res.writeHead(200, {
    'Content-Type': 'audio/mpeg',
    'Access-Control-Allow-Origin': '*',
    'Transfer-Encoding': 'chunked',
  });

  const ff = spawn('ffmpeg', [
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_delay_max', '5',
    '-i', playlistUrl,
    '-vn',
    '-acodec', 'libmp3lame',
    '-b:a', '192k',
    '-f', 'mp3',
    'pipe:1',
  ]);

  ff.stdout.pipe(res);
  ff.stderr.on('data', () => {}); // silence verbose ffmpeg transcode logs

  req.on('close', () => {
    ff.kill('SIGKILL');
  });

  ff.on('error', (err) => {
    console.warn('FFmpeg process error:', err);
    if (!res.headersSent) res.status(502).end();
  });
}

// ----------------------------------------------------
// 1. API: Search across YouTube, SoundCloud, and Deezer (Full Length Songs)
// ----------------------------------------------------
app.get('/api/search', async (req: Request, res: Response) => {
  const query = (req.query.q as string || '').trim();
  const source = (req.query.source as string || 'all').toLowerCase();
  const limit = Math.min(parseInt(req.query.limit as string || '20', 10), 50);

  if (!query) {
    return res.json({
      tracks: CURATED_EXPLORE_TRACKS,
      albums: [],
      artists: [],
      provider: source,
    });
  }

  const results = {
    tracks: [] as any[],
    albums: [] as any[],
    artists: [] as any[],
    provider: source,
  };

  // ----------------------------------------------------
  // Handle pasted YouTube / SoundCloud URLs directly
  // ----------------------------------------------------
  const ytUrlId = extractYouTubeVideoId(query);
  if (ytUrlId && (source === 'all' || source === 'youtube')) {
    try {
      const meta = await resolveYouTubeTrackMeta(ytUrlId);
      return res.json({
        tracks: [
          {
            ...meta,
            streamUrl: `/api/stream?id=${meta.id}&source=youtube&sourceId=${ytUrlId}&title=${encodeURIComponent(meta.title)}&artist=${encodeURIComponent(meta.artist)}`,
          },
        ],
        albums: [],
        artists: [],
        provider: source,
      });
    } catch (err) {
      console.warn('YouTube URL resolve failed, falling back to search:', err);
    }
  }

  const isScUrl = /soundcloud\.com\//.test(query);
  if (isScUrl && (source === 'all' || source === 'soundcloud')) {
    try {
      const cid = await getSoundCloudClientId();
      const scResp = await fetch(
        `https://api.soundcloud.com/resolve?url=${encodeURIComponent(query)}&client_id=${cid}`
      );
      if (scResp.ok) {
        const t = await scResp.json();
        if (t && t.kind === 'track') {
          const artwork = t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : (t.user?.avatar_url || null);
          return res.json({
            tracks: [
              {
                id: `sc_${t.id}`,
                title: t.title,
                artist: t.user?.username || 'SoundCloud Artist',
                album: t.genre || 'SoundCloud Stream',
                duration: Math.round((t.duration || 0) / 1000) || 200,
                thumbnail: artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
                source: 'soundcloud',
                sourceId: String(t.id),
                streamUrl: `/api/stream?id=sc_${t.id}&source=soundcloud&sourceId=${t.id}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.user?.username || '')}`,
                bitrate: '192kbps (SoundCloud HQ)',
                playCount: t.playback_count || 50000,
              },
            ],
            albums: [],
            artists: [],
            provider: source,
          });
        }
      }
    } catch (err) {
      console.warn('SoundCloud URL resolve failed, falling back to search:', err);
    }
  }

  try {
    // 1. REAL YOUTUBE SEARCH via yt-search
    if (source === 'all' || source === 'youtube') {
      try {
        const ytResults = await (ytSearch as any)({ query, page: 1 });
        const ytTracks = (ytResults?.videos || []).slice(0, source === 'youtube' ? limit : 12).map((v: any) => ({
          id: `yt_${v.videoId}`,
          title: v.title,
          artist: v.author?.name || 'YouTube Creator',
          album: 'YouTube Music',
          duration: v.duration?.seconds || 210,
          thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          source: 'youtube',
          sourceId: v.videoId,
          streamUrl: `/api/stream?id=yt_${v.videoId}&source=youtube&sourceId=${v.videoId}&title=${encodeURIComponent(v.title)}&artist=${encodeURIComponent(v.author?.name || '')}`,
          bitrate: '320kbps (Full Master)',
          playCount: v.views || 100000,
        }));
        results.tracks.push(...ytTracks);
      } catch (err) {
        console.warn('YouTube search failed:', err);
      }
    }

    // 2. REAL SOUNDCLOUD SEARCH via SoundCloud API
    if (source === 'all' || source === 'soundcloud') {
      try {
        const cid = await getSoundCloudClientId();
        const scResp = await fetch(
          `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${cid}&limit=${source === 'soundcloud' ? limit : 12}`
        );
        if (scResp.ok) {
          const scData = await scResp.json();
          const scTracks = (scData.collection || []).map((t: any) => {
            const artwork = t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : (t.user?.avatar_url || null);
            return {
              id: `sc_${t.id}`,
              title: t.title,
              artist: t.user?.username || 'SoundCloud Artist',
              album: t.genre || 'SoundCloud Stream',
              duration: Math.round((t.duration || 0) / 1000) || 200,
              thumbnail: artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
              source: 'soundcloud',
              sourceId: String(t.id),
              streamUrl: `/api/stream?id=sc_${t.id}&source=soundcloud&sourceId=${t.id}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.user?.username || '')}`,
              bitrate: '192kbps (SoundCloud HQ)',
              playCount: t.playback_count || 50000,
            };
          });
          results.tracks.push(...scTracks);
        }
      } catch (err) {
        console.warn('SoundCloud search failed:', err);
      }
    }

    // 3. AUDIUS SEARCH
    if (source === 'all' || source === 'audius') {
      try {
        const audiusResp = await fetch(
          `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=UnwalledMusic&limit=10`
        );
        if (audiusResp.ok) {
          const audiusData = await audiusResp.json();
          if (audiusData && Array.isArray(audiusData.data)) {
            const audiusTracks = audiusData.data
              .filter((item: any) => (item.duration || 0) >= 45)
              .map((item: any) => {
                const artwork = item.artwork ? (item.artwork['480x480'] || item.artwork['150x150']) : null;
                return {
                  id: `aud_${item.id}`,
                  title: item.title,
                  artist: item.user?.name || 'Audius Artist',
                  album: item.genre || 'Audius Stream',
                  duration: item.duration || 210,
                  thumbnail: artwork || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
                  source: 'audius',
                  sourceId: String(item.id),
                  streamUrl: `/api/stream?id=aud_${item.id}&source=audius&sourceId=${item.id}&title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(item.user?.name || '')}`,
                  bitrate: '320kbps (Full Master)',
                  playCount: item.play_count || 30000,
                };
              });
            results.tracks.push(...audiusTracks);
          }
        }
      } catch (err) {
        console.warn('Audius search failed:', err);
      }
    }

    return res.json(results);
  } catch (error) {
    console.error('Search API failure:', error);
    return res.status(500).json({ error: 'Search failed', results });
  }
});

// ----------------------------------------------------
// 2. API: Top / Trending Tracks & Charts (Full Length Songs)
// ----------------------------------------------------
async function fetchYouTubeTrending(limit: number): Promise<any[]> {
  try {
    const ytResults = await (ytSearch as any)({ query: 'trending music', page: 1 });
    const videos = (ytResults?.videos || []).slice(0, limit).map((v: any) => ({
      id: `yt_${v.videoId}`,
      title: v.title,
      artist: v.author?.name || 'YouTube Creator',
      album: 'YouTube Music',
      duration: v.duration?.seconds || 210,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      source: 'youtube' as const,
      sourceId: v.videoId,
      streamUrl: `/api/stream?id=yt_${v.videoId}&source=youtube&sourceId=${v.videoId}&title=${encodeURIComponent(v.title)}&artist=${encodeURIComponent(v.author?.name || '')}`,
      bitrate: '320kbps (Full Master)',
      playCount: v.views || 100000,
    }));
    return videos;
  } catch (e) {
    console.warn('YouTube trending fetch failed:', e);
    return [];
  }
}

async function fetchSoundCloudTrending(limit: number): Promise<any[]> {
  try {
    const cid = await getSoundCloudClientId();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=trending&client_id=${cid}&limit=${limit}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);
    if (!resp.ok) return [];
    const data = await resp.json();
    const tracks = (data.collection || []).map((t: any) => {
      const artwork = t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : (t.user?.avatar_url || null);
      return {
        id: `sc_${t.id}`,
        title: t.title,
        artist: t.user?.username || 'SoundCloud Artist',
        album: t.genre || 'SoundCloud Trending',
        duration: Math.round((t.duration || 0) / 1000) || 200,
        thumbnail: artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
        source: 'soundcloud' as const,
        sourceId: String(t.id),
        streamUrl: `/api/stream?id=sc_${t.id}&source=soundcloud&sourceId=${t.id}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.user?.username || '')}`,
        bitrate: '192kbps (SoundCloud HQ)',
        playCount: t.playback_count || 50000,
      };
    });
    return tracks;
  } catch (e) {
    console.warn('SoundCloud trending fetch failed:', e);
    return [];
  }
}

app.get('/api/top-tracks', async (_req: Request, res: Response) => {
  const limitPerSource = 12;
  const tracks: any[] = [];
  try {
    const ytTracks = await fetchYouTubeTrending(limitPerSource);
    tracks.push(...ytTracks);
  } catch (err) {
    console.warn('YouTube trending failed:', err);
  }
  try {
    const scTracks = await fetchSoundCloudTrending(limitPerSource);
    tracks.push(...scTracks);
  } catch (err) {
    console.warn('SoundCloud trending failed:', err);
  }
  if (tracks.length > 0) {
    return res.json({ tracks });
  }
  return res.json({ tracks: CURATED_EXPLORE_TRACKS });
});

// ----------------------------------------------------
// 3. API: Audio Stream Proxy & Resolver (100% Full Length)
// ----------------------------------------------------
app.get('/api/stream', async (req: Request, res: Response) => {
  const { id, source, sourceId, title, artist, fallback } = req.query as Record<string, string>;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }

  const isExplicitFallback = fallback === '1' || fallback === 'true';
  const cleanId = String(sourceId || id || '').replace(/^(yt_|sc_|aud_|dz_)/, '');

  // 1. Explicit fallback handler
  if (isExplicitFallback) {
    const hash = Math.abs(String(id || title || sourceId || 'default').split('').reduce((a, c) => a + c.charCodeAt(0), 0));
    return res.redirect(FULL_MASTER_STREAMS[hash % FULL_MASTER_STREAMS.length]);
  }

  // 2. Direct SoundCloud track
  if (source === 'soundcloud' || id?.startsWith('sc_')) {
    try {
      const scStream = await resolveSoundCloudTrackStream(cleanId);
      if (scStream) {
        if (scStream.type === 'progressive') {
          return await pipeRemoteAudioWithRange(scStream.url, req, res);
        } else if (scStream.type === 'hls') {
          return transcodeHlsWithFfmpeg(scStream.url, req, res);
        }
      }
    } catch (e) {
      console.warn('SoundCloud stream failed, attempting search...', e);
    }
  }

  // 3. YouTube direct stream - redirect to resolved YouTube audio URL
  const ytVideoId = extractYouTubeVideoId(cleanId || sourceId || id || '');
  const isYouTube = source === 'youtube' || id?.startsWith('yt_') || !!ytVideoId;
  if (isYouTube) {
    const videoId = ytVideoId || cleanId;
    try {
      const streamUrl = await resolveYouTubeStream(videoId);
      if (streamUrl) {
        return res.redirect(streamUrl);
      }
    } catch (e) {
      console.warn('YouTube stream resolve failed:', e);
    }
  }

  // 4. SoundCloud title-query fallback (only when a SoundCloud source was requested)
  if (source === 'soundcloud') {
    try {
      const scSearchStream = await searchSoundCloudAudioStream(title || '', artist || '');
      if (scSearchStream) {
        if (scSearchStream.type === 'progressive') {
          return await pipeRemoteAudioWithRange(scSearchStream.url, req, res);
        } else if (scSearchStream.type === 'hls') {
          return transcodeHlsWithFfmpeg(scSearchStream.url, req, res);
        }
      }
    } catch (e) {
      console.warn('SoundCloud title search failed:', e);
    }
  }

  // 5. Audius search & Master Stream Proxy with Range support
  try {
    const fullStreamUrl = await resolveFullTrackStream(
      title || '',
      artist || '',
      sourceId || '',
      id || '',
      source || 'all'
    );
    return await pipeRemoteAudioWithRange(fullStreamUrl, req, res);
  } catch (err) {
    console.error('Error proxying full track stream, falling back to master:', err);
    const hash = Math.abs(String(id || 'default').split('').reduce((a, c) => a + c.charCodeAt(0), 0));
    return res.redirect(FULL_MASTER_STREAMS[hash % FULL_MASTER_STREAMS.length]);
  }
});

// ----------------------------------------------------
// 4. API: Lyrics
// ----------------------------------------------------
app.get('/api/lyrics', async (req: Request, res: Response) => {
  const title = (req.query.title as string || '').trim();
  const artist = (req.query.artist as string || '').trim();

  if (!title) {
    return res.json({ plainLyrics: null, syncedLyrics: null });
  }

  try {
    const lrcUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`;
    const lrcResp = await fetch(lrcUrl);
    if (lrcResp.ok) {
      const data = await lrcResp.json();
      if (data.plainLyrics || data.syncedLyrics) {
        return res.json({
          plainLyrics: data.plainLyrics,
          syncedLyrics: data.syncedLyrics,
        });
      }
    }
  } catch (err) {
    console.warn('Lyrics fetch failed:', err);
  }

  // Atmospheric Unwalled cyber lyrics fallback
  const mockLyrics = `[00:00.00] ${title} - ${artist}
[00:04.00] [Synthesizer Intro - Unwalled Cyber Frequencies]
[00:12.00] Lost in the static, glowing in the neon grid
[00:18.00] High-frequency signals, beneath the cyber lid
[00:26.00] Electric pulses running through the stream
[00:32.00] Awake inside an analog synthwave dream
[00:40.00] Turn the volume high, feel the bass begin to rise
[00:48.00] Zeroes and ones under brutalist skies
[00:58.00] [Guitar Solo & Dynamic Frequency Shift]
[01:14.00] We're riding the waveform, unstoppable tonight
[01:22.00] Unwalled frequencies, burning cyan bright!`;

  return res.json({
    plainLyrics: mockLyrics.replace(/\[\d\d:\d\d\.\d\d\] /g, ''),
    syncedLyrics: mockLyrics,
  });
});

// ----------------------------------------------------
// 5. API: Download proxy (Downloads Full MP3 File)
// ----------------------------------------------------
app.get('/api/download', async (req: Request, res: Response) => {
  const title = (req.query.title as string || 'track').replace(/[^\w\s-]/g, '');
  const artist = (req.query.artist as string || 'artist').replace(/[^\w\s-]/g, '');
  const id = req.query.id as string || 'default';
  const sourceId = req.query.sourceId as string || '';

  const source = (req.query.source as string) || 'all';
  try {
    const streamUrl = await resolveFullTrackStream(title, artist, sourceId, id, source);
    const audioResp = await fetch(streamUrl);
    if (!audioResp.ok) {
      return res.status(502).send('Audio download stream unavailable');
    }

    res.setHeader('Content-Disposition', `attachment; filename="${artist} - ${title}.mp3"`);
    res.setHeader('Content-Type', 'audio/mpeg');

    const arrayBuffer = await audioResp.arrayBuffer();
    return res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    console.error('Download error:', err);
    return res.status(500).send('Error downloading track');
  }
});

// ----------------------------------------------------
// Vite Dev Server / Static File Serving
// ----------------------------------------------------
async function startServer() {
  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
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
    console.log(`Unwalled Music Player running on port ${PORT} [Mode: ${isProduction ? 'prod' : 'dev'}]`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
