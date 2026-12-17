/**
 * Shared server helpers for Unwalled's API endpoints.
 *
 * YouTube is the only source. Audio is resolved with youtubei.js
 * (VISIONOS client, itag 140 m4a preferred) and proxied same-origin
 * so the browser's Web Audio graph (equalizer, analyser) can touch it.
 * Lyrics come from LRCLIB. Used by the Vercel functions in api/ and by
 * the local Express server in server.ts, so both behave identically.
 */
import { Readable } from 'stream';
import ytSearch from 'yt-search';
import { Innertube } from 'youtubei.js';

export interface ApiTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  thumbnail: string;
  source: 'youtube';
  sourceId: string;
  streamUrl: string;
  bitrate: string;
  playCount: number;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Extract a YouTube video id from a bare id or any YouTube URL shape. */
export function extractYouTubeVideoId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (VIDEO_ID.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    if (host === 'youtube.com') {
      const v = url.searchParams.get('v');
      if (v && VIDEO_ID.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1] && VIDEO_ID.test(parts[1])) {
        return parts[1];
      }
      return null;
    }
    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return id && VIDEO_ID.test(id) ? id : null;
    }
  } catch {
    return null;
  }
  return null;
}

function toTrack(videoId: string, title: string, artist: string, duration: number, thumbnail: string, views: number): ApiTrack {
  return {
    id: `yt_${videoId}`,
    title,
    artist,
    album: 'youtube',
    duration: duration || 0,
    thumbnail: thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    source: 'youtube',
    sourceId: videoId,
    streamUrl: `/api/stream?sourceId=${encodeURIComponent(videoId)}`,
    bitrate: 'm4a audio',
    playCount: views || 0,
  };
}

export async function searchYouTube(query: string, limit: number): Promise<ApiTrack[]> {
  const results: any = await (ytSearch as any)({ query, page: 1 });
  return (results?.videos || [])
    .filter((v: any) => v.videoId && (v.duration?.seconds || 0) > 0)
    .slice(0, limit)
    .map((v: any) =>
      toTrack(
        v.videoId,
        v.title,
        v.author?.name || 'youtube creator',
        v.duration?.seconds || 0,
        v.thumbnail || '',
        v.views || 0,
      ),
    );
}

export async function trendingYouTube(limit: number): Promise<ApiTrack[]> {
  return searchYouTube('trending music', limit);
}

type YtInstance = Awaited<ReturnType<typeof Innertube.create>>;
const ytInstances = new Map<string, Promise<YtInstance>>();

async function getYouTubeInstance(clientType = 'VISIONOS'): Promise<YtInstance> {
  let pending = ytInstances.get(clientType);
  if (!pending) {
    pending = Innertube.create({ client_type: clientType as any });
    ytInstances.set(clientType, pending);
  }
  return pending;
}

export async function youtubeTrackMeta(videoId: string): Promise<ApiTrack> {
  const yt = await getYouTubeInstance();
  const info: any = await yt.getBasicInfo(videoId);
  const vd = info?.basic_info || {};
  const rawThumbs = vd.thumbnail || vd.thumbnails || [];
  const thumbs = Array.isArray(rawThumbs) ? rawThumbs : [{ url: rawThumbs }];
  const thumbnail = thumbs[thumbs.length - 1]?.url || '';
  return toTrack(
    videoId,
    vd.title || 'youtube track',
    vd.author || vd.channel?.name || 'youtube creator',
    vd.durationInSec || vd.duration || 0,
    thumbnail,
    vd.view_count || 0,
  );
}

export interface ResolvedAudio {
  url: string;
  mimeType: string;
  extension: string;
  itag: number;
  contentLength: number | null;
}

const resolvedCache = new Map<string, { audio: ResolvedAudio; expiresAt: number }>();
const RESOLVED_TTL_MS = 30 * 60 * 1000;

function extensionFor(mimeType: string): string {
  if (mimeType.includes('audio/mp4')) return 'm4a';
  if (mimeType.includes('audio/webm')) return 'webm';
  if (mimeType.includes('audio/mpeg')) return 'mp3';
  if (mimeType.includes('audio/ogg')) return 'ogg';
  return 'm4a';
}

/**
 * Client fallback chain. Which client yields a usable audio URL depends
 * on where the request comes from: VISIONOS serves full ranged reads
 * from a residential IP but returns no playable formats from Vercel's
 * datacenter IPs (verified live 2026-12-17), while ANDROID_VR/iOS URLs
 * can be preview-limited (403 past the first megabyte) without a PO
 * token. So every candidate is probed with a ranged read past the
 * 1 MiB preview wall before it is accepted.
 */
const CLIENT_CHAIN = [
  'VISIONOS',
  'ANDROID_VR',
  'ANDROID',
  'IOS',
  'TV_EMBEDDED',
  'WEB_EMBEDDED',
  'TV',
  'MWEB',
  'WEB_CREATOR',
  'WEB',
];

async function probeAudioUrl(url: string, contentLength: number | null): Promise<boolean> {
  const probeAt = contentLength && contentLength > 2 * 1024 * 1024 ? contentLength - 1024 : 1024 * 1024;
  try {
    const resp = await fetch(url, {
      headers: { Accept: '*/*', Range: `bytes=${probeAt}-${probeAt + 1023}` },
      redirect: 'follow',
    });
    await resp.body?.cancel().catch(() => undefined);
    return resp.status === 206;
  } catch {
    return false;
  }
}

export async function resolveYouTubeAudio(videoId: string): Promise<ResolvedAudio> {
  const cached = resolvedCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) return cached.audio;

  const failures: string[] = [];
  for (const clientType of CLIENT_CHAIN) {
    try {
      const yt = await getYouTubeInstance(clientType);
      const info: any = await yt.getBasicInfo(videoId);
      const status = info?.playability_status?.status || 'unknown';
      const sd = info?.streaming_data;
      const formats = [...(sd?.adaptive_formats || []), ...(sd?.formats || [])];
      const audioOnly = formats.filter((f: any) => f.has_audio && !f.has_video);
      const candidates = [
        audioOnly.find((f: any) => f.itag === 140),
        audioOnly.find((f: any) => String(f.mime_type || '').includes('audio/mp4')),
        ...audioOnly,
        formats.find((f: any) => f.has_audio),
      ].filter((f: any, i: number, arr: any[]) => f && arr.indexOf(f) === i);

      if (candidates.length === 0) {
        failures.push(`${clientType}:${status}/no-formats`);
        continue;
      }
      for (const picked of candidates) {
        let url: string = picked.url || '';
        if (!url && typeof picked.decipher === 'function') {
          url = await picked.decipher((yt as any).session?.player).catch(() => '');
        }
        if (!url) continue;
        const contentLength = picked.content_length ? Number(picked.content_length) : null;
        if (!(await probeAudioUrl(url, contentLength))) {
          failures.push(`${clientType}:itag${picked.itag}/probe-failed`);
          continue;
        }
        const mimeType = String(picked.mime_type || 'audio/mp4').split(';')[0].trim();
        const audio: ResolvedAudio = {
          url,
          mimeType,
          extension: extensionFor(mimeType),
          itag: picked.itag || 0,
          contentLength,
        };
        resolvedCache.set(videoId, { audio, expiresAt: Date.now() + RESOLVED_TTL_MS });
        return audio;
      }
      failures.push(`${clientType}:${status}/no-usable-url`);
    } catch (err: any) {
      failures.push(`${clientType}:${String(err?.message || err).slice(0, 80)}`);
    }
  }
  throw new Error(`no playable audio format for ${videoId} [${failures.join(' ')}]`);
}

export function safeFilenameBase(artist: string, title: string): string {
  const clean = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  const a = clean(artist);
  let t = clean(title);
  // YouTube titles often already start with "Artist - "; do not repeat it.
  if (a && t.toLowerCase().startsWith(`${a.toLowerCase()} - `)) {
    t = t.slice(a.length + 3).trim();
  }
  const base = [a, t].filter(Boolean).join(' - ');
  return base || 'unwalled track';
}

/**
 * Proxy the resolved audio bytes to the Node response, streaming.
 *
 * Googlevideo refuses plain full-file GETs (403), so bytes are always
 * fetched upstream in ranged chunks. A client Range request passes
 * through as one ranged fetch (seeking); a download or range-less
 * request walks the file in 1 MB ranged chunks and streams each one
 * on, never buffering the whole track in memory.
 */
const CHUNK_BYTES = 1024 * 1024;

async function fetchUpstream(
  audio: ResolvedAudio,
  range: string | null,
  method: string,
  signal: AbortSignal,
): Promise<Response> {
  // No spoofed User-Agent: a mismatched UA makes googlevideo 403 ranged
  // reads past the first chunk. Plain fetch headers work (verified).
  const headers: Record<string, string> = { Accept: '*/*' };
  if (range) headers.Range = range;
  return fetch(audio.url, { method, headers, redirect: 'follow', signal });
}

async function writeChunk(res: any, chunk: Buffer): Promise<void> {
  if (res.writableEnded || res.destroyed) return;
  if (!res.write(chunk)) {
    await new Promise<void>((resolve) => {
      res.once('drain', resolve);
      res.once('close', resolve);
    });
  }
}

export async function proxyYouTubeAudio(
  req: any,
  res: any,
  videoId: string,
  options: { download?: boolean; filenameBase?: string } = {},
): Promise<void> {
  const audio = await resolveYouTubeAudio(videoId);
  const abort = new AbortController();
  let clientGone = false;
  // Listen on the response, not the request: req 'close' fires as soon as
  // the request is received, which would abort upstream chunk fetches.
  res.on?.('close', () => {
    if (!res.writableEnded) {
      clientGone = true;
      abort.abort();
    }
  });

  const clientRange = !options.download && req.headers?.range ? String(req.headers.range) : null;

  const setBaseHeaders = () => {
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');
    if (options.download) {
      const filename = `${options.filenameBase || 'unwalled track'}.${audio.extension}`;
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      );
    }
  };

  if (clientRange || req.method === 'HEAD') {
    const upstream = await fetchUpstream(
      audio,
      clientRange || 'bytes=0-0',
      req.method === 'HEAD' ? 'HEAD' : 'GET',
      abort.signal,
    );
    if (!upstream.ok && upstream.status !== 206) {
      resolvedCache.delete(videoId);
      throw new Error(`upstream audio returned ${upstream.status}`);
    }
    res.statusCode = req.method === 'HEAD' ? 200 : upstream.status;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || audio.mimeType);
    if (req.method === 'HEAD') {
      const total =
        upstream.headers.get('content-range')?.split('/')[1] ||
        (audio.contentLength ? String(audio.contentLength) : null);
      if (total) res.setHeader('Content-Length', total);
    } else {
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
    }
    setBaseHeaders();
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }
    const body = Readable.fromWeb(upstream.body as any);
    body.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    body.pipe(res);
    return;
  }

  // Full body: walk ranged chunks.
  let offset = 0;
  let total: number | null = audio.contentLength;
  let headersSent = false;

  while (!clientGone) {
    const end = offset + CHUNK_BYTES - 1;
    let upstream: Response;
    try {
      upstream = await fetchUpstream(audio, `bytes=${offset}-${end}`, 'GET', abort.signal);
    } catch (err) {
      if (clientGone) return;
      throw err;
    }
    if (upstream.status === 416 && headersSent) break;
    if (!upstream.ok && upstream.status !== 206) {
      resolvedCache.delete(videoId);
      throw new Error(`upstream audio returned ${upstream.status}`);
    }

    const contentRange = upstream.headers.get('content-range');
    const rangeTotal = contentRange?.split('/')[1];
    if (rangeTotal && rangeTotal !== '*') total = Number(rangeTotal);

    if (!headersSent) {
      res.statusCode = 200;
      res.setHeader('Content-Type', upstream.headers.get('content-type') || audio.mimeType);
      if (total) res.setHeader('Content-Length', String(total));
      setBaseHeaders();
      headersSent = true;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.length === 0) break;
    await writeChunk(res, buffer);
    offset += buffer.length;
    if (total !== null && offset >= total) break;
    if (buffer.length < CHUNK_BYTES && total === null) break;
  }
  if (!res.writableEnded) res.end();
}

/* ------------------------------------------------------------------ */
/* Lyrics via LRCLIB                                                   */
/* ------------------------------------------------------------------ */

export function cleanTrackTitle(title: string): string {
  return title
    .replace(/\((?:official|lyric|audio|video|visualizer|hd|4k|remaster(?:ed)?)[^)]*\)/gi, ' ')
    .replace(/\[(?:official|lyric|audio|video|visualizer|hd|4k|remaster(?:ed)?)[^\]]*\]/gi, ' ')
    .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio)|lyric\s+video|audio\s+only)\b/gi, ' ')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s*[-|]\s*(?:official.*|lyrics?)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanArtistName(artist: string): string {
  return artist
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LyricsResult {
  plainLyrics: string | null;
  syncedLyrics: string | null;
  trackName: string;
  artistName: string;
}

async function lrclibSearch(trackName: string, artistName: string): Promise<any[]> {
  const params = new URLSearchParams({ track_name: trackName });
  if (artistName) params.set('artist_name', artistName);
  const resp = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
    headers: { 'User-Agent': 'Unwalled/1.0 (https://unwalled.vercel.app)' },
  });
  if (!resp.ok) throw new Error(`lrclib returned ${resp.status}`);
  const data = await resp.json();
  return Array.isArray(data) ? data : [];
}

function pickLyrics(candidates: any[], duration: number | null): any | null {
  const usable = candidates.filter((c) => c && (c.syncedLyrics || c.plainLyrics) && !c.instrumental);
  if (usable.length === 0) return null;
  const scored = usable.map((c) => {
    let score = 0;
    if (c.syncedLyrics) score += 4;
    if (duration && c.duration) {
      const diff = Math.abs(Number(c.duration) - duration);
      if (diff <= 2) score += 4;
      else if (diff <= 5) score += 3;
      else if (diff <= 10) score += 1;
      else if (diff > 20) score -= 4;
    }
    return { c, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score < 0 ? null : scored[0].c;
}

export async function fetchLyrics(
  rawTitle: string,
  rawArtist: string,
  duration: number | null,
): Promise<LyricsResult | null> {
  const title = cleanTrackTitle(rawTitle);
  const artist = cleanArtistName(rawArtist);

  // "Artist - Title" is the common YouTube shape; split it when the
  // channel name does not already carry the artist.
  let searchTitle = title;
  let searchArtist = artist;
  const dash = title.match(/^(.{2,60}?)\s+-\s+(.{2,80})$/);
  if (dash && (!artist || title.toLowerCase().startsWith(artist.toLowerCase()))) {
    searchArtist = cleanArtistName(dash[1]);
    searchTitle = cleanTrackTitle(dash[2]);
  }

  const attempts: Array<[string, string]> = [
    [searchTitle, searchArtist],
    [title, artist],
    [searchTitle, ''],
  ];
  const seen = new Set<string>();
  for (const [t, a] of attempts) {
    const key = `${t}::${a}`;
    if (!t || seen.has(key)) continue;
    seen.add(key);
    const candidates = await lrclibSearch(t, a);
    const picked = pickLyrics(candidates, duration);
    if (picked) {
      return {
        plainLyrics: picked.plainLyrics || null,
        syncedLyrics: picked.syncedLyrics || null,
        trackName: picked.trackName || t,
        artistName: picked.artistName || a,
      };
    }
  }
  return null;
}
