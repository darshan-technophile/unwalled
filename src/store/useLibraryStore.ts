import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toast } from 'sonner';
import type { Track, Playlist, DownloadItem, PlayerSettings } from '../types/nuclear';
import {
  deleteLocalDownload,
  downloadTrack,
  type LocalDownload,
} from '../services/platform';
import {
  parseLocalFileName,
  playbackRoute,
  videoIdOf,
} from '../utils/trackRouting';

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
  startDownload: (track: Track) => Promise<void>;
  removeDownload: (id: string) => void;
  mergeLocalDownloads: (files: LocalDownload[]) => void;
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

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isPlayableTrack(track: any): track is Track {
  return !!track && (track.source === 'youtube' || track.source === 'local');
}

function cleanTrack(track: Track): Track {
  return {
    ...track,
    duration: track.duration || 0,
    // localPath is what makes a local/downloaded track playable
    // offline; it must survive persist + migrate untouched.
    localPath: track.localPath || undefined,
  };
}

/** Track metadata for a file found on disk with no library entry yet. */
function trackFromLocalFile(file: LocalDownload): Track {
  const { title, artist } = parseLocalFileName(file.name);
  return {
    id: file.videoId ? `yt_${file.videoId}` : `local-${file.path}`,
    title,
    artist,
    duration: 0,
    thumbnail: file.videoId ? `https://i.ytimg.com/vi/${file.videoId}/hqdefault.jpg` : '',
    source: 'local',
    sourceId: file.videoId || '',
    localPath: file.path,
  };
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

      createPlaylist: (name, description = '', color = 'var(--color-accent)') => {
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

      startDownload: async (track) => {
        const downloadId = `dl-${track.id}`;
        const existing = get().downloads.find((d) => d.id === downloadId);
        if (existing?.status === 'completed' || existing?.status === 'downloading') return;
        const route = playbackRoute(track);
        if (route.kind === 'local' || track.source === 'local') {
          toast.info('this track is already a local file on this device');
          return;
        }
        if (route.kind !== 'youtube') {
          toast.error(route.reason);
          return;
        }

        const item: DownloadItem = {
          id: downloadId,
          track,
          status: 'downloading',
          progress: 0,
        };
        set((state) => ({
          downloads: [item, ...state.downloads.filter((d) => d.id !== downloadId)],
        }));

        const patch = (updates: Partial<DownloadItem>) =>
          set((state) => ({
            downloads: state.downloads.map((d) => (d.id === downloadId ? { ...d, ...updates } : d)),
          }));

        try {
          const result = await downloadTrack(track, ({ progress }) => {
            if (progress > 0) patch({ progress });
          });
          patch({
            status: 'completed',
            progress: 100,
            track: { ...track, localPath: result.localPath },
            fileName: result.fileName,
            localPath: result.localPath,
            mimeType: result.mimeType,
            fileSizeBytes: result.fileSizeBytes || undefined,
            fileSize: result.fileSizeBytes ? formatBytes(result.fileSizeBytes) : undefined,
            downloadedAt: new Date().toISOString(),
            error: undefined,
          });
          toast.success(`downloaded "${track.title}"`);
        } catch (err: any) {
          const message = String(err?.message || err || 'download failed');
          patch({ status: 'error', progress: 0, error: message });
          toast.error(`download failed: ${message}`);
        }
      },

      removeDownload: (id) => {
        const item = get().downloads.find((d) => d.id === id);
        set((state) => ({
          downloads: state.downloads.filter((d) => d.id !== id),
        }));
        if (item) {
          deleteLocalDownload(item).catch(() => {
            toast.error('removed from the list, but the file could not be deleted');
          });
        }
      },

      // Tauri: fold the on-disk downloads scan into the library. Known
      // tracks adopt the file's path/size, unknown files become offline
      // entries, and completed entries whose file is gone are marked
      // for a fresh download instead of pretending to be playable.
      mergeLocalDownloads: (files) => {
        set((state) => {
          const byVideoId = new Map(files.filter((f) => f.videoId).map((f) => [f.videoId!, f]));
          const byPath = new Map(files.map((f) => [f.path, f]));
          const claimed = new Set<string>();

          // A file on disk matches a library track by path, by the
          // video id in its [videoid] name, or by the local-<path>
          // id a plain local file was given when first discovered.
          const fileForTrack = (track: Track): LocalDownload | undefined =>
            (track.localPath && byPath.get(track.localPath)) ||
            byVideoId.get(videoIdOf(track)) ||
            (track.id.startsWith('local-')
              ? byPath.get(track.id.slice('local-'.length))
              : undefined);

          // Stamp the on-disk path onto every copy of the track so
          // favorites/playlists/history play the file, not the stream
          // (and a plain local mp3 never reaches the daemon as an id).
          const stamp = (track: Track): Track => {
            const file = fileForTrack(track);
            if (!file) return track;
            return track.localPath === file.path
              ? track
              : { ...track, localPath: file.path };
          };

          const favorites = state.favorites.map(stamp);
          const playlists = state.playlists.map((pl) => ({
            ...pl,
            tracks: pl.tracks.map(stamp),
          }));
          const history = state.history.map(stamp);

          const downloads = state.downloads.map((d) => {
            if (d.status === 'downloading' || d.status === 'pending') return d;
            const file =
              (d.localPath && byPath.get(d.localPath)) || fileForTrack(d.track);
            if (file) {
              claimed.add(file.path);
              return {
                ...d,
                track: { ...d.track, localPath: file.path },
                status: 'completed' as const,
                progress: 100,
                localPath: file.path,
                fileName: file.name,
                fileSizeBytes: file.size || d.fileSizeBytes,
                fileSize: file.size ? formatBytes(file.size) : d.fileSize,
                error: undefined,
              };
            }
            if (d.status === 'completed' && d.localPath) {
              return {
                ...d,
                // Drop the stale path so a youtube track can stream
                // again instead of pointing at a missing file.
                track:
                  d.track.localPath === d.localPath
                    ? { ...d.track, localPath: undefined }
                    : d.track,
                status: 'error' as const,
                progress: 0,
                localPath: undefined,
                error:
                  d.track.source === 'local'
                    ? 'the local file is missing. rescan or remove it.'
                    : 'the downloaded file is missing. download it again.',
              };
            }
            return d;
          });

          const mimeFor = (name: string): string => {
            const ext = name.split('.').pop()?.toLowerCase();
            if (ext === 'mp3') return 'audio/mpeg';
            if (ext === 'flac') return 'audio/flac';
            if (ext === 'ogg' || ext === 'opus') return 'audio/ogg';
            if (ext === 'wav') return 'audio/wav';
            if (ext === 'webm') return 'audio/webm';
            return 'audio/mp4';
          };

          const discovered = files
            .filter((f) => !claimed.has(f.path))
            .map((file): DownloadItem => {
              const track = trackFromLocalFile(file);
              return {
                id: `dl-${track.id}`,
                track,
                status: 'completed',
                progress: 100,
                fileName: file.name,
                localPath: file.path,
                mimeType: mimeFor(file.name),
                fileSizeBytes: file.size || undefined,
                fileSize: file.size ? formatBytes(file.size) : undefined,
              };
            })
            .filter((item) => !downloads.some((d) => d.id === item.id));

          return {
            favorites,
            playlists,
            history,
            downloads: [...discovered, ...downloads],
          };
        });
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
              favorites: parsed.favorites.filter(isPlayableTrack),
              playlists: parsed.playlists.map((pl: Playlist) => ({
                ...pl,
                tracks: (pl.tracks || []).filter(isPlayableTrack),
              })),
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
      version: 4,
      migrate: (persisted: any) => {
        const state = persisted || {};
        const settings = { ...(state.settings || {}) };
        delete settings.preferredSource;
        return {
          ...state,
          favorites: (state.favorites || []).filter(isPlayableTrack).map(cleanTrack),
          playlists: (state.playlists || []).map((pl: Playlist) => ({
            ...pl,
            tracks: (pl.tracks || []).filter(isPlayableTrack).map(cleanTrack),
          })),
          downloads: (state.downloads || [])
            .filter((d: DownloadItem) => isPlayableTrack(d?.track))
            .map((d: DownloadItem) =>
              // Downloads recorded before real downloading existed have no
              // bytes behind them; mark them for a fresh download. A
              // local file (localPath set) is real even with no recorded
              // size: the next folder scan fills the size in.
              d.status === 'completed' &&
              !d.fileSizeBytes &&
              !d.localPath &&
              !d.track.localPath
                ? { ...d, status: 'error' as const, progress: 0, error: 'download again to save this track' }
                : d.status === 'downloading'
                  ? { ...d, status: 'error' as const, progress: 0, error: 'download was interrupted' }
                  : d,
            ),
          history: (state.history || []).filter(isPlayableTrack).map(cleanTrack),
          settings,
        };
      },
      partialize: (state) => ({
        favorites: state.favorites.map(cleanTrack),
        playlists: state.playlists.map((p) => ({ ...p, tracks: p.tracks.map(cleanTrack) })),
        downloads: state.downloads,
        settings: state.settings,
        history: state.history.slice(0, 50).map(cleanTrack),
      }),
    }
  )
);
