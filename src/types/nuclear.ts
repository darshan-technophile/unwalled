/**
 * Unwalled Music Player data models.
 * YouTube is the only streaming source; 'local' is a downloaded track
 * stored in IndexedDB on this device.
 */

export type AudioSource = 'youtube' | 'local';

export type RepeatMode = 'off' | 'all' | 'one';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number; // in seconds
  thumbnail: string;
  source: AudioSource;
  sourceId: string; // YouTube video id for youtube tracks
  streamUrl?: string;
  localPath?: string; // downloaded file on disk (Tauri app only)
  lyrics?: string;
  bitrate?: string;
  playCount?: number;
  addedAt?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  color: string;
  tracks: Track[];
  createdAt: string;
  updatedAt: string;
}

export interface QueueItem {
  track: Track;
  queueId: string;
}

export interface DownloadItem {
  id: string;
  track: Track;
  status: 'pending' | 'downloading' | 'completed' | 'error';
  progress: number; // 0 to 100, from real bytes received
  fileSize?: string;
  fileSizeBytes?: number;
  fileName?: string;
  localPath?: string; // downloaded file on disk (Tauri app only)
  mimeType?: string;
  downloadedAt?: string;
  error?: string;
}

export interface SearchResults {
  tracks: Track[];
  albums: never[];
  artists: never[];
  provider: 'youtube';
}

export interface PlayerSettings {
  defaultQuality: 'high' | 'medium' | 'low';
  theme: 'system' | 'dark' | 'light';
  volume: number;
  crossfade: boolean;
  normalizeAudio: boolean;
  saveBandwidth: boolean;
}
