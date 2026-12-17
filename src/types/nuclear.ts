/**
 * Unwalled Music Player Data Models and TypeScript Types
 */

export type AudioSource = 'youtube' | 'soundcloud' | 'deezer' | 'local';

export type SearchTab = 'all' | 'tracks' | 'albums' | 'artists';

export type RepeatMode = 'off' | 'all' | 'one';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number; // in seconds
  thumbnail: string;
  source: AudioSource;
  sourceId: string;
  streamUrl?: string;
  lyrics?: string;
  bitrate?: string;
  playCount?: number;
  addedAt?: string;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  cover: string;
  year?: number | string;
  trackCount?: number;
  source: AudioSource;
  tracks?: Track[];
}

export interface Artist {
  id: string;
  name: string;
  picture: string;
  bio?: string;
  source: AudioSource;
  popularTracks?: Track[];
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
  progress: number; // 0 to 100
  fileBlobUrl?: string;
  fileSize?: string;
  downloadedAt?: string;
  error?: string;
}

export interface SearchResults {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  provider: AudioSource | 'all';
}

export interface ProviderCapability {
  name: string;
  source: AudioSource;
  enabled: boolean;
  color: string;
  icon: string;
  description: string;
}

export interface PlayerSettings {
  preferredSource: AudioSource | 'all';
  defaultQuality: 'high' | 'medium' | 'low';
  theme: 'system' | 'dark' | 'light';
  volume: number;
  crossfade: boolean;
  normalizeAudio: boolean;
  saveBandwidth: boolean;
}
