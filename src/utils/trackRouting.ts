/**
 * Pure playback routing: decide whether a track plays from a local
 * file, streams from YouTube, or cannot play at all.
 *
 * Why this exists: local files without a [videoid] in the name used to
 * become Track{id: `local-<path>`, source: 'local', sourceId: ''} and
 * the old videoIdOf() handed `local-/home/...` to the Shellbeats
 * daemon's play command, which rejected it as an invalid video id.
 * Routing is decided here, once, so no code path can send a local id
 * (or any non-11-char id) to the daemon as a video id.
 *
 * No Tauri imports: unit-testable with plain node.
 */

export interface RoutableTrack {
  id: string;
  title?: string;
  source?: string;
  sourceId?: string;
  localPath?: string;
}

export type PlaybackRoute =
  | { kind: 'local'; path: string; title: string }
  | { kind: 'youtube'; videoId: string; title: string }
  | { kind: 'invalid'; reason: string };

/** Audio container extensions the local library recognises (no dot). */
export const AUDIO_EXTENSIONS = [
  'mp3',
  'm4a',
  'mp4',
  'webm',
  'ogg',
  'opus',
  'flac',
  'wav',
  'aac',
  'mkv',
] as const;

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** YouTube video ids are exactly 11 chars of [A-Za-z0-9_-]. */
export function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && VIDEO_ID_RE.test(id);
}

/**
 * The track's YouTube video id, or '' when it does not have a valid
 * one. Never returns a `local-<path>` id or any other non-id string,
 * so callers can treat a non-empty result as daemon-safe.
 */
export function videoIdOf(track: Pick<RoutableTrack, 'id' | 'sourceId'>): string {
  if (isValidVideoId(track.sourceId)) return track.sourceId;
  const fromId = (track.id || '').replace(/^yt_/, '');
  return isValidVideoId(fromId) ? fromId : '';
}

export function isLocalTrack(track: RoutableTrack): boolean {
  return track.source === 'local' || !!(track.localPath && track.localPath.trim());
}

/**
 * Decide how a track plays.
 * - a localPath always wins (offline file, even if a videoId exists)
 * - otherwise a valid videoId streams from YouTube (this also covers
 *   a 'local' track whose file path was lost but which still knows
 *   its video id)
 * - anything else is invalid, with an honest reason for the UI
 */
export function playbackRoute(track: RoutableTrack): PlaybackRoute {
  const title = (track.title || '').trim() || 'untitled track';
  const path = (track.localPath || '').trim();
  if (path) return { kind: 'local', path, title };

  const videoId = videoIdOf(track);
  if (videoId) return { kind: 'youtube', videoId, title };

  if (track.source === 'local' || (track.id || '').startsWith('local-')) {
    return {
      kind: 'invalid',
      reason: 'this local track has no file path anymore. rescan your downloads folder.',
    };
  }
  return {
    kind: 'invalid',
    reason: 'this track has no playable source (no local file and no valid video id).',
  };
}

/** True when the path's extension is a recognised audio container. */
export function isAudioPath(path: string): boolean {
  const name = (path || '').split(/[\\/]/).pop() || '';
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return false;
  const ext = name.slice(dot + 1).toLowerCase();
  return (AUDIO_EXTENSIONS as readonly string[]).includes(ext);
}

/**
 * "Artist - Title [videoid].mp3" -> { artist: 'Artist', title: 'Title' }
 * "Title_[videoid].flac"       -> { artist: 'unknown artist', title: 'Title' }
 * Strips the extension and a trailing [videoid]/[id] suffix (11-char
 * id, with an optional underscore before the bracket, which is how
 * Shellbeats names downloads), then splits on the first " - ".
 */
export function parseLocalFileName(name: string): { title: string; artist: string } {
  const base = (name || '').split(/[\\/]/).pop() || '';
  const stem = base.replace(/\.[^.]+$/, '');
  const cleaned = stem.replace(/_?\s*\[[A-Za-z0-9_-]{11}\]\s*$/, '').trim();
  const split = cleaned.indexOf(' - ');
  if (split > 0) {
    const artist = cleaned.slice(0, split).trim();
    const title = cleaned.slice(split + 3).trim();
    if (artist && title) return { title, artist };
  }
  return { title: cleaned || base || 'untitled track', artist: 'unknown artist' };
}
