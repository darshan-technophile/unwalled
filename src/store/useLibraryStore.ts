import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track, Playlist, DownloadItem, PlayerSettings } from '../types/nuclear';
import { estimateFileSize } from '../utils/audioMath';

interface LibraryState {
  favorites: Track[];
  playlists: Playlist[];
  downloads: DownloadItem[];
  history: Track[];
  settings: PlayerSettings;

  // Favorites
  toggleFavorite: (track: Track) => void;
  isFavorite: (trackId: string) => boolean;

  // Playlists
  createPlaylist: (name: string, description?: string, color?: string) => Playlist;
  updatePlaylist: (id: string, updates: Partial<Playlist>) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;

  // Downloads
  startDownload: (track: Track) => void;
  removeDownload: (id: string) => void;
  isDownloaded: (trackId: string) => boolean;

  // History
  addToHistory: (track: Track) => void;
  clearHistory: () => void;

  // Settings
  updateSettings: (settings: Partial<PlayerSettings>) => void;

  // Backup & Restore
  exportLibrary: () => string;
  importLibrary: (jsonStr: string) => boolean;
}

const DEFAULT_PLAYLISTS: Playlist[] = [];

const DEFAULT_FAVORITES: Track[] = [];

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      favorites: DEFAULT_FAVORITES,
      playlists: DEFAULT_PLAYLISTS,
      downloads: [],
      history: [],
      settings: {
        preferredSource: 'all',
        defaultQuality: 'high',
        theme: 'dark',
        volume: 0.85,
        crossfade: false,
        normalizeAudio: true,
        saveBandwidth: false,
      },

      toggleFavorite: (track) => {
        set((state) => {
          const exists = state.favorites.some((t) => t.id === track.id);
          if (exists) {
            return {
              favorites: state.favorites.filter((t) => t.id !== track.id),
            };
          }
          return {
            favorites: [track, ...state.favorites],
          };
        });
      },

      isFavorite: (trackId) => {
        return get().favorites.some((t) => t.id === trackId);
      },

      createPlaylist: (name, description = '', color = '#00f0ff') => {
        const newPlaylist: Playlist = {
          id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: name.trim() || 'Untitled Playlist',
          description,
          color,
          tracks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          playlists: [newPlaylist, ...state.playlists],
        }));

        return newPlaylist;
      },

      updatePlaylist: (id, updates) => {
        set((state) => ({
          playlists: state.playlists.map((pl) =>
            pl.id === id ? { ...pl, ...updates, updatedAt: new Date().toISOString() } : pl
          ),
        }));
      },

      deletePlaylist: (id) => {
        set((state) => ({
          playlists: state.playlists.filter((pl) => pl.id !== id),
        }));
      },

      addTrackToPlaylist: (playlistId, track) => {
        set((state) => ({
          playlists: state.playlists.map((pl) => {
            if (pl.id !== playlistId) return pl;
            const alreadyInPlaylist = pl.tracks.some((t) => t.id === track.id);
            if (alreadyInPlaylist) return pl;
            return {
              ...pl,
              tracks: [...pl.tracks, track],
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      },

      removeTrackFromPlaylist: (playlistId, trackId) => {
        set((state) => ({
          playlists: state.playlists.map((pl) => {
            if (pl.id !== playlistId) return pl;
            return {
              ...pl,
              tracks: pl.tracks.filter((t) => t.id !== trackId),
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      },

      startDownload: (track) => {
        const downloadId = `dl-${track.id}`;
        const existing = get().downloads.find((d) => d.id === downloadId);
        if (existing && existing.status === 'completed') return;

        const newItem: DownloadItem = {
          id: downloadId,
          track,
          status: 'downloading',
          progress: 10,
          fileSize: estimateFileSize(track.duration, 256),
          downloadedAt: new Date().toISOString(),
        };

        set((state) => ({
          downloads: [newItem, ...state.downloads.filter((d) => d.id !== downloadId)],
        }));

        // Simulate high-speed buffer download progression for offline cache
        let progress = 10;
        const interval = setInterval(() => {
          progress += Math.floor(Math.random() * 25) + 15;
          if (progress >= 100) {
            clearInterval(interval);
            set((state) => ({
              downloads: state.downloads.map((d) =>
                d.id === downloadId
                  ? {
                      ...d,
                      status: 'completed',
                      progress: 100,
                      fileBlobUrl: track.streamUrl || `/api/stream?id=${encodeURIComponent(track.id)}&source=${track.source}`,
                    }
                  : d
              ),
            }));
          } else {
            set((state) => ({
              downloads: state.downloads.map((d) =>
                d.id === downloadId ? { ...d, progress: Math.min(progress, 99) } : d
              ),
            }));
          }
        }, 200);
      },

      removeDownload: (id) => {
        set((state) => ({
          downloads: state.downloads.filter((d) => d.id !== id),
        }));
      },

      isDownloaded: (trackId) => {
        return get().downloads.some((d) => d.track.id === trackId && d.status === 'completed');
      },

      addToHistory: (track) => {
        set((state) => ({
          history: [track, ...state.history.filter((t) => t.id !== track.id)].slice(0, 100),
        }));
      },

      clearHistory: () => {
        set({ history: [] });
      },

      updateSettings: (newSettings) => {
        set((state) => ({
          settings: { ...state.settings, ...newSettings },
        }));
      },

      exportLibrary: () => {
        const state = get();
        const exportData = {
          nuclear_version: '2.0.0-web',
          export_date: new Date().toISOString(),
          favorites: state.favorites,
          playlists: state.playlists,
        };
        return JSON.stringify(exportData, null, 2);
      },

      importLibrary: (jsonStr) => {
        try {
          const parsed = JSON.parse(jsonStr);
          if (Array.isArray(parsed.favorites) && Array.isArray(parsed.playlists)) {
            set({
              favorites: parsed.favorites,
              playlists: parsed.playlists,
            });
            return true;
          }
          return false;
        } catch {
          return false;
        }
      },
    }),
    {
      name: 'nuclear-web-library-storage-v3',
      version: 3,
      partialize: (state) => ({
        favorites: state.favorites.map((t) => ({
          ...t,
          duration: t.duration && t.duration > 30 ? t.duration : 210,
          streamUrl: `/api/stream?id=${encodeURIComponent(t.id)}&source=${encodeURIComponent(t.source || 'audius')}&sourceId=${encodeURIComponent(t.sourceId || t.id)}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}`,
        })),
        playlists: state.playlists.map((p) => ({
          ...p,
          tracks: p.tracks.map((t) => ({
            ...t,
            duration: t.duration && t.duration > 30 ? t.duration : 210,
            streamUrl: `/api/stream?id=${encodeURIComponent(t.id)}&source=${encodeURIComponent(t.source || 'audius')}&sourceId=${encodeURIComponent(t.sourceId || t.id)}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}`,
          })),
        })),
        downloads: state.downloads.map((d) => ({
          ...d,
          fileBlobUrl: undefined,
        })),
        settings: state.settings,
        history: state.history.slice(0, 50).map((t) => ({
          ...t,
          duration: t.duration && t.duration > 30 ? t.duration : 210,
          streamUrl: `/api/stream?id=${encodeURIComponent(t.id)}&source=${encodeURIComponent(t.source || 'audius')}&sourceId=${encodeURIComponent(t.sourceId || t.id)}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}`,
        })),
      }),
    }
  )
);
