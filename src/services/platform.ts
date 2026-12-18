/**
 * Platform layer: Linux Tauri app only. Calls go to native commands
 * in src-tauri; search/playback/downloads run through the Shellbeats
 * daemon. Tauri modules are imported dynamically.
 */
import type { DownloadItem, Track } from '../types/nuclear';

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

/** Playback is the Shellbeats daemon (mpv + yt-dlp). */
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


async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
  return tauriInvoke<T>(command, args);
}

function normalizeTrack(raw: any): Track {
  const sourceId = raw?.sourceId ?? raw?.source_id ?? '';
  return {
    id: raw?.id || (sourceId ? `yt_${sourceId}` : ''),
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
}

export async function searchTracks(query: string, limit = 25): Promise<Track[]> {
  const tracks = await invoke<any[]>('search_tracks', { query, limit });
  return (tracks || []).map(normalizeTrack);
}

export async function trendingTracks(limit = 24): Promise<Track[]> {
  const tracks = await invoke<any[]>('trending_tracks', { limit });
  return (tracks || []).map(normalizeTrack);
}

export async function fetchLyrics(
  title: string,
  artist: string,
  duration?: number | null,
): Promise<LyricsResult | null> {
  const rounded = duration && duration > 0 ? Math.round(duration) : null;
  const data = await invoke<any>('get_lyrics', {
    title,
    artist: artist || '',
    duration: rounded,
  });
  if (!data) return null;
  return {
    plainLyrics: data.plainLyrics ?? null,
    syncedLyrics: data.syncedLyrics ?? null,
    trackName: data.trackName,
    artistName: data.artistName,
    found: !!(data.plainLyrics ?? data.syncedLyrics),
  };
}

function fileNameOfPath(path: string): string {
  return path.split('/').filter(Boolean).pop() || path;
}

/**
 * Download via Shellbeats (yt-dlp mp3 into ~/Music/shellbeats).
 * Progress is indeterminate: 0 until the finished file's real size.
 */
export async function downloadTrack(
  track: Track,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<DownloadResult> {
  const videoId = videoIdOf(track);
  const { listen } = await import('@tauri-apps/api/event');
  let lastDownloaded = 0;
  const unlisten = await listen<{ videoId: string; downloaded: number; total: number }>(
    'download-progress',
    (event) => {
      const payload: any = event.payload || {};
      if (payload.videoId && payload.videoId !== videoId) return;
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
      mimeType: 'audio/mpeg',
      fileSizeBytes,
      localPath: path,
    };
  } finally {
    unlisten();
  }
}

/** Files in ~/Music/shellbeats. */
export async function listLocalDownloads(): Promise<LocalDownload[]> {
  if (!isTauri()) return [];
  const files = await invoke<any[]>('list_downloads');
  return (files || []).map((f) => ({
    path: f.path,
    name: f.name || fileNameOfPath(f.path || ''),
    size: Number(f.size || 0),
    videoId: f.videoId ?? null,
  }));
}

export async function deleteLocalDownload(target: string | DownloadItem): Promise<void> {
  const path = typeof target === 'string' ? target : target.localPath;
  if (path) await invoke('delete_download', { path });
}

export async function openDownloadsFolder(): Promise<void> {
  if (!isTauri()) return;
  await invoke('open_downloads_folder');
}

export async function downloadsDir(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('downloads_dir');
}

/** The file is already on disk; open its folder. */
export async function saveDownloadToDevice(_item: DownloadItem): Promise<void> {
  await openDownloadsFolder();
}
