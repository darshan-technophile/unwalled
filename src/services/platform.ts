/**
 * Platform layer: Linux Tauri app only. Calls go to native commands
 * in src-tauri; search/playback/downloads run through the Shellbeats
 * daemon. Tauri modules are imported dynamically.
 */
import type { DownloadItem, Track } from '../types/nuclear';
import {
  isLocalTrack,
  playbackRoute,
  videoIdOf as routedVideoIdOf,
} from '../utils/trackRouting';

export {
  AUDIO_EXTENSIONS,
  isAudioPath,
  isLocalTrack,
  isValidVideoId,
  parseLocalFileName,
  playbackRoute,
  type PlaybackRoute,
  type RoutableTrack,
} from '../utils/trackRouting';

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

/**
 * The track's valid YouTube video id, or '' when it has none.
 * Never returns a `local-<path>` id (see utils/trackRouting).
 */
export function videoIdOf(track: Pick<Track, 'id' | 'sourceId'>): string {
  return routedVideoIdOf(track);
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

/**
 * Play a track through the daemon. Local files go to the daemon's
 * play_local (via sb_play_local); only a valid 11-char video id ever
 * reaches sb_play. Anything else throws an honest error instead of
 * sending a bad id the daemon would reject as "invalid video id".
 */
export async function sbPlay(track: Track): Promise<{ local: boolean }> {
  const route = playbackRoute(track);
  if (route.kind === 'local') {
    return invoke('sb_play_local', { path: route.path, title: route.title });
  }
  if (route.kind === 'youtube') {
    return invoke('sb_play', {
      videoId: route.videoId,
      title: route.title,
      playlist: null,
    });
  }
  throw new Error(route.reason);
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
  const route = playbackRoute(track);
  if (route.kind === 'local' || isLocalTrack(track)) {
    throw new Error('this track is already a local file on this device.');
  }
  if (route.kind !== 'youtube') {
    throw new Error(route.reason);
  }
  const videoId = route.videoId;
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

/**
 * Search-as-you-type suggestions (YouTube suggest endpoint, fetched
 * natively to dodge CORS). Best-effort: any failure returns [] so the
 * search box never breaks because suggestions did.
 */
export async function fetchSuggestions(query: string): Promise<string[]> {
  if (!isTauri() || !query.trim()) return [];
  try {
    const results = await invoke<string[]>('search_suggestions', { query });
    return Array.isArray(results) ? results.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Fetch a public web page as text (playlist import from public
 * Spotify/Apple/YouTube pages). No cookies, no auth: pages that need
 * a login will come back as their public shell and the caller must
 * say so honestly.
 */
export async function fetchUrlText(url: string): Promise<string> {
  if (!isTauri()) throw new Error('needs the desktop app');
  return invoke<string>('fetch_url_text', { url });
}

export interface ScannedLocalFile {
  path: string;
  name: string;
  title: string;
  artist: string;
  size: number;
}

/** Recursively scan a folder for audio files (capped in Rust). */
export async function scanFolder(path: string): Promise<ScannedLocalFile[]> {
  if (!isTauri()) throw new Error('folder scanning needs the desktop app');
  const files = await invoke<any[]>('scan_folder', { path });
  return (files || []).map((f) => ({
    path: f.path,
    name: f.name || fileNameOfPath(f.path || ''),
    title: f.title || f.name || 'untitled track',
    artist: f.artist || 'unknown artist',
    size: Number(f.size || 0),
  }));
}

/** Mini player: shrink the window, keep it on top (or restore). */
export async function setMiniWindow(on: boolean): Promise<void> {
  if (!isTauri()) return;
  await invoke('set_mini_window', { on });
}

/** Open an external link (leave-a-star etc.) in the system browser. */
export async function openExternal(url: string): Promise<void> {
  if (isTauri()) {
    await invoke('open_external', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * MPRIS media controls: the Rust side owns
 * org.mpris.MediaPlayer2.unwalled on the session bus (GNOME/KDE
 * media widget, notification shade, media keys, playerctl). The
 * frontend pushes state with updateMpris and receives controls
 * back via onMprisControl. Both are no-ops off-Tauri.
 */
export type MprisStatus = 'playing' | 'paused' | 'stopped';

export interface MprisUpdate {
  title: string | null;
  artist: string | null;
  album: string | null;
  /** youtube thumbnail; null for local files (no fake art). */
  artworkUrl: string | null;
  durationSeconds: number;
  positionSeconds: number;
  status: MprisStatus;
  canNext: boolean;
  canPrevious: boolean;
  /** 0..1, echoed to the mpris volume property. */
  volume: number;
}

export interface MprisControl {
  action:
    | 'play'
    | 'pause'
    | 'toggle'
    | 'next'
    | 'previous'
    | 'stop'
    | 'seek'
    | 'set-position'
    | 'volume'
    | 'raise'
    | 'quit';
  offsetSeconds?: number;
  positionSeconds?: number;
  volume?: number;
}

/** Push playback state to the mpris player; never throws. */
export async function updateMpris(state: MprisUpdate): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke('mpris_update', { update: state });
  } catch {
    // media controls are best-effort; playback must not care
  }
}

/** Controls from media keys / shade buttons / playerctl. */
export async function onMprisControl(
  cb: (control: MprisControl) => void,
): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<MprisControl>('mpris-control', (e) => cb(e.payload));
}
