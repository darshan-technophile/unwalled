/**
 * Platform layer: one API for the web build and the Tauri app.
 *
 * Web keeps the current behaviour exactly: /api fetches for search,
 * trending, lyrics, streaming and downloading, plus an IndexedDB copy
 * of each download for offline in-app playback.
 *
 * In Tauri (Android / Windows / Linux) the same calls go to native
 * commands implemented in src-tauri, streaming uses the `unwalled`
 * custom protocol, and downloads are real files on disk. Tauri modules
 * are imported dynamically and only inside the app, so the web bundle
 * never loads them.
 */
import type { DownloadItem, Track } from '../types/nuclear';
import { downloadStore } from './downloadStore';

export interface LyricsResult {
  plainLyrics: string | null;
  syncedLyrics: string | null;
  trackName?: string;
  artistName?: string;
  found?: boolean;
}

export interface DownloadProgress {
  downloaded: number;
  total: number;
  /** 0 to 100, capped at 99 until the download actually completes. */
  progress: number;
}

export interface DownloadResult {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  /** Absolute path of the saved file. Tauri only. */
  localPath?: string;
}

export interface LocalDownload {
  path: string;
  name: string;
  size: number;
  videoId: string | null;
}

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function videoIdOf(track: Pick<Track, 'id' | 'sourceId'>): string {
  return track.sourceId || track.id.replace(/^yt_/, '');
}

/**
 * Linux/Raspberry Pi Tauri builds play through the Shellbeats daemon
 * (mpv + yt-dlp) instead of the HTML5 audio element. Android's UA also
 * contains "Linux", hence the exclusion.
 */
export function isShellbeatsPlatform(): boolean {
  if (!isTauri()) return false;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ua = nav?.userAgent || '';
  const platform =
    (nav as { userAgentData?: { platform?: string } } | undefined)?.userAgentData
      ?.platform ||
    nav?.platform ||
    '';
  return /linux/i.test(platform + ua) && !/android/i.test(ua);
}

export interface ShellbeatsStatus {
  ok: boolean;
  has_track?: boolean;
  current?: { video_id: string; title: string; playlist: string; local: boolean };
  mpv_running?: boolean;
  position?: number;
  duration?: number;
  paused?: boolean;
  volume?: number;
  muted?: boolean;
  downloads?: { pending: number; active: number; completed: number; failed: number };
  yt_blocked?: boolean;
  ffmpeg_available?: boolean;
  download_path?: string;
}

export async function sbPlay(track: Track): Promise<{ local: boolean }> {
  return invoke('sb_play', {
    videoId: videoIdOf(track),
    title: track.title,
    playlist: null,
  });
}

export async function sbPause(paused?: boolean): Promise<void> {
  await invoke('sb_pause', { paused: paused ?? null });
}

export async function sbResume(): Promise<void> {
  await invoke('sb_resume');
}

export async function sbSeek(seconds: number, absolute = true): Promise<void> {
  await invoke('sb_seek', { seconds, absolute });
}

export async function sbVolume(volume: number, isMuted: boolean): Promise<void> {
  await invoke('sb_volume', { volume });
  await invoke('sb_mute', { muted: isMuted });
}

export async function sbSetEq(bands: number[]): Promise<void> {
  await invoke('sb_set_eq', { bands });
}

export async function sbStatus(): Promise<ShellbeatsStatus> {
  return invoke<ShellbeatsStatus>('sb_status');
}

/** Daemon events: track-ended, downloads, status ticks. */
export async function onShellbeatsEvent(
  cb: (event: any) => void,
): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<any>('shellbeats-event', (e) => cb(e.payload));
}

function isWindows(): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const platform =
    (nav as { userAgentData?: { platform?: string } } | undefined)?.userAgentData
      ?.platform ||
    nav?.platform ||
    '';
  return /win/i.test(platform) || /windows/i.test(nav?.userAgent || '');
}

/**
 * URL the audio element plays for a streamed (not downloaded) track.
 * Web: same-origin /api/stream proxy. Tauri: placeholder custom
 * protocol URL; the real playback URL comes from tauriStreamUrl()
 * (localhost HTTP server), because custom URI schemes are fragile
 * for HTML5 media in WebKitGTK (Pi hardware test, 2026-12-17).
 */
export function streamUrlFor(track: Track | string): string {
  const videoId = typeof track === 'string' ? track : videoIdOf(track);
  if (isTauri()) {
    return isWindows()
      ? `http://unwalled.localhost/stream/${encodeURIComponent(videoId)}`
      : `unwalled://stream/${encodeURIComponent(videoId)}`;
  }
  return `/api/stream?sourceId=${encodeURIComponent(videoId)}`;
}

let streamBasePromise: Promise<string | null> | null = null;

/**
 * Playback URL in the Tauri app: the native localhost stream server
 * (`http://127.0.0.1:<port>/<token>/stream/<id>`, Range + CORS), with
 * the custom protocol as fallback if the server failed to start.
 */
export async function tauriStreamUrl(track: Track | string): Promise<string> {
  const videoId = typeof track === 'string' ? track : videoIdOf(track);
  if (!streamBasePromise) {
    streamBasePromise = invoke<string | null>('stream_base_url').catch(() => null);
  }
  const base = await streamBasePromise;
  if (base) return `${base}/stream/${encodeURIComponent(videoId)}`;
  return streamUrlFor(track);
}

/** Asset-protocol URL for a downloaded file on disk. Tauri only. */
export async function localFileUrl(path: string): Promise<string> {
  if (!isTauri()) return path;
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  return convertFileSrc(path);
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
  return tauriInvoke<T>(command, args);
}

/**
 * Normalise a track from either backend. The contract is the existing
 * Track shape in camelCase; snake_case fallbacks keep the app working
 * if the Rust side serialises a field differently. streamUrl is always
 * rewritten for the current platform.
 */
function normalizeTrack(raw: any): Track {
  const sourceId = raw?.sourceId ?? raw?.source_id ?? '';
  const id = raw?.id || (sourceId ? `yt_${sourceId}` : '');
  const track: Track = {
    id,
    title: raw?.title || 'youtube track',
    artist: raw?.artist || 'youtube creator',
    album: raw?.album,
    duration: raw?.duration || 0,
    thumbnail:
      raw?.thumbnail ||
      (sourceId ? `https://i.ytimg.com/vi/${sourceId}/hqdefault.jpg` : ''),
    source: raw?.source === 'local' ? 'local' : 'youtube',
    sourceId,
    bitrate: raw?.bitrate,
    playCount: raw?.playCount ?? raw?.play_count,
    addedAt: raw?.addedAt ?? raw?.added_at,
    localPath: raw?.localPath ?? raw?.local_path,
  };
  if (track.source === 'youtube') track.streamUrl = streamUrlFor(track);
  return track;
}

async function webJson(url: string, fallbackError: string): Promise<any> {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `${fallbackError} (${res.status})`);
  }
  return data;
}

export async function searchTracks(query: string, limit = 25): Promise<Track[]> {
  if (isTauri()) {
    const tracks = await invoke<any[]>('search_tracks', { query, limit });
    return (tracks || []).map(normalizeTrack);
  }
  const data = await webJson(
    `/api/search?q=${encodeURIComponent(query)}&limit=${limit}`,
    'search failed',
  );
  return (data?.tracks || []).map(normalizeTrack);
}

export async function trendingTracks(limit = 24): Promise<Track[]> {
  if (isTauri()) {
    const tracks = await invoke<any[]>('trending_tracks', { limit });
    return (tracks || []).map(normalizeTrack);
  }
  const data = await webJson('/api/top-tracks', 'trending failed');
  return (data?.tracks || []).map(normalizeTrack);
}

export async function fetchLyrics(
  title: string,
  artist: string,
  duration?: number | null,
): Promise<LyricsResult | null> {
  const rounded = duration && duration > 0 ? Math.round(duration) : null;
  if (isTauri()) {
    const data = await invoke<any>('get_lyrics', {
      title,
      artist: artist || '',
      duration: rounded,
    });
    if (!data) return null;
    return {
      plainLyrics: data.plainLyrics ?? data.plain_lyrics ?? null,
      syncedLyrics: data.syncedLyrics ?? data.synced_lyrics ?? null,
      trackName: data.trackName ?? data.track_name,
      artistName: data.artistName ?? data.artist_name,
      found: !!(data.plainLyrics ?? data.plain_lyrics ?? data.syncedLyrics ?? data.synced_lyrics),
    };
  }
  const params = new URLSearchParams({ title, artist: artist || '' });
  if (rounded) params.set('duration', String(rounded));
  const data = await webJson(`/api/lyrics?${params.toString()}`, 'lyrics request failed');
  return {
    plainLyrics: data?.plainLyrics ?? null,
    syncedLyrics: data?.syncedLyrics ?? null,
    trackName: data?.trackName,
    artistName: data?.artistName,
    found: data?.found,
  };
}

function fileNameOfPath(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

/**
 * Download a track, reporting real byte progress.
 * Web: streamed /api/download fetch, file saved to the device, blob
 * kept in IndexedDB for offline playback. Tauri: native download_track
 * writes the file; progress arrives on 'download-progress' events.
 */
export async function downloadTrack(
  track: Track,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<DownloadResult> {
  const videoId = videoIdOf(track);

  if (isTauri()) {
    const { listen } = await import('@tauri-apps/api/event');
    let lastDownloaded = 0;
    const unlisten = await listen<{ videoId: string; downloaded: number; total: number }>(
      'download-progress',
      (event) => {
        const payload: any = event.payload || {};
        const eventVideoId = payload.videoId ?? payload.video_id;
        if (eventVideoId && eventVideoId !== videoId) return;
        const downloaded = Number(payload.downloaded || 0);
        const total = Number(payload.total || 0);
        lastDownloaded = Math.max(lastDownloaded, downloaded);
        onProgress?.({
          downloaded,
          total,
          progress: total > 0 ? Math.min(99, Math.floor((downloaded / total) * 100)) : 0,
        });
      },
    );
    try {
      const path = await invoke<string>('download_track', {
        videoId,
        title: track.title,
        artist: track.artist,
      });
      // The command returns only the path; read the real size back from
      // the downloads scan, falling back to the last progress bytes.
      let fileSizeBytes = lastDownloaded;
      try {
        const files = await listLocalDownloads();
        const match = files.find((f) => f.path === path);
        if (match?.size) fileSizeBytes = match.size;
      } catch {
        // size falls back to progress bytes; the file itself is saved
      }
      return {
        fileName: fileNameOfPath(path),
        mimeType: path.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/mp4',
        fileSizeBytes,
        localPath: path,
      };
    } finally {
      unlisten();
    }
  }

  const resp = await fetch(
    `/api/download?sourceId=${encodeURIComponent(videoId)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`,
  );
  if (!resp.ok || !resp.body) {
    let detail = '';
    try {
      const body = await resp.json();
      detail = body?.detail || body?.error || '';
    } catch {}
    throw new Error(detail || `download request failed (${resp.status})`);
  }

  const disposition = resp.headers.get('content-disposition') || '';
  const utf8Name = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainName = disposition.match(/filename="([^"]+)"/i)?.[1];
  const fileName = utf8Name
    ? decodeURIComponent(utf8Name)
    : plainName || `${track.artist} - ${track.title}.m4a`;
  const mimeType = (resp.headers.get('content-type') || 'audio/mp4').split(';')[0].trim();
  const total = Number(resp.headers.get('content-length') || 0);

  const reader = resp.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value.slice().buffer as ArrayBuffer);
      received += value.byteLength;
      onProgress?.({
        downloaded: received,
        total,
        progress: total > 0 ? Math.min(99, Math.floor((received / total) * 100)) : 0,
      });
    }
  }
  const blob = new Blob(chunks, { type: mimeType });
  if (blob.size === 0) throw new Error('download returned no audio bytes');

  // Save the file to the device.
  const deviceUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = deviceUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(deviceUrl), 4000);

  // Keep a copy in IndexedDB for offline in-app playback.
  await downloadStore.put({
    id: `dl-${track.id}`,
    blob,
    fileName,
    mimeType,
    sizeBytes: blob.size,
    savedAt: new Date().toISOString(),
  });

  return { fileName, mimeType, fileSizeBytes: blob.size };
}

/** Files in the app's downloads folder. Tauri only; web returns []. */
export async function listLocalDownloads(): Promise<LocalDownload[]> {
  if (!isTauri()) return [];
  const files = await invoke<any[]>('list_downloads');
  return (files || []).map((f) => ({
    path: f.path,
    name: f.name || fileNameOfPath(f.path || ''),
    size: Number(f.size || 0),
    videoId: f.videoId ?? f.video_id ?? null,
  }));
}

/**
 * Delete a download's stored copy. Tauri: remove the file at the given
 * path (or the item's localPath). Web: remove the IndexedDB blob.
 */
export async function deleteLocalDownload(target: string | DownloadItem): Promise<void> {
  if (isTauri()) {
    const path = typeof target === 'string' ? target : target.localPath;
    if (path) await invoke('delete_download', { path });
    return;
  }
  const id = typeof target === 'string' ? target : target.id;
  await downloadStore.remove(id);
}

/** Open the downloads folder in the OS file manager. Tauri only. */
export async function openDownloadsFolder(): Promise<void> {
  if (!isTauri()) return;
  await invoke('open_downloads_folder');
}

/** Absolute path of the downloads folder. Tauri only; web returns null. */
export async function downloadsDir(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('downloads_dir');
}

/**
 * "Save file" for a completed download. Web re-downloads the .m4a to
 * the device; in Tauri the file is already on disk, so this opens the
 * folder containing it.
 */
export async function saveDownloadToDevice(item: DownloadItem): Promise<void> {
  if (isTauri()) {
    await openDownloadsFolder();
    return;
  }
  const videoId = videoIdOf(item.track);
  const anchor = document.createElement('a');
  anchor.href = `/api/download?sourceId=${encodeURIComponent(videoId)}&title=${encodeURIComponent(item.track.title)}&artist=${encodeURIComponent(item.track.artist)}`;
  anchor.download = item.fileName || '';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
