import React from 'react';
import {
  Compass,
  Search,
  Heart,
  ListMusic,
  Download,
  Sliders,
  Settings,
  Plus,
  Radio,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';

export type ActiveView =
  | 'dashboard'
  | 'search'
  | 'favorites'
  | 'playlists'
  | 'playlist-detail'
  | 'downloads'
  | 'settings';

interface SidebarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  selectedPlaylistId: string | null;
  setSelectedPlaylistId: (id: string | null) => void;
  onOpenCreatePlaylist: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  setActiveView,
  selectedPlaylistId,
  setSelectedPlaylistId,
  onOpenCreatePlaylist,
}) => {
  const favorites = useLibraryStore((s) => s.favorites);
  const playlists = useLibraryStore((s) => s.playlists);
  const downloads = useLibraryStore((s) => s.downloads);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const completedDownloadsCount = downloads.filter((d) => d.status === 'completed').length;

  const navItems = [
    { id: 'dashboard', label: 'home', icon: Compass },
    { id: 'search', label: 'search and explore', icon: Search },
    { id: 'favorites', label: 'favorites', icon: Heart, count: favorites.length },
    { id: 'playlists', label: 'playlists', icon: ListMusic, count: playlists.length },
    { id: 'downloads', label: 'downloads', icon: Download, count: completedDownloadsCount },
  ];

  return (
    <aside className="hidden md:flex w-60 bg-paper-2 text-ink flex-col h-full shrink-0 select-none overflow-hidden">
      <div className="px-5 pt-4 pb-3 shrink-0">
        <div className="flex items-center gap-2">
          <span className="thumb w-9 h-9 rounded-pill">
            <Radio className="w-4 h-4" />
          </span>
          <span className="font-display font-medium text-xl lowercase">unwalled</span>
        </div>
        <p className="meta mt-2">music without paywalls</p>
      </div>

      <nav className="px-3 space-y-1 shrink-0" aria-label="main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveView(item.id as ActiveView);
                if (item.id !== 'playlist-detail') {
                  setSelectedPlaylistId(null);
                }
              }}
              className="nav-item"
              data-active={isActive}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1 truncate">{item.label}</span>
              {item.count !== undefined && item.count > 0 && (
                <span className="chip chip-outline">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 pt-5 flex flex-col flex-1 min-h-0">
        <div className="flex items-center justify-between px-3 pb-2">
          <span className="label mb-0">your playlists</span>
          <button
            onClick={onOpenCreatePlaylist}
            className="icon-btn w-8 h-8 min-w-8"
            title="create new playlist"
            aria-label="create playlist"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-1 flex-1 min-h-0 pr-1">
          {playlists.map((pl) => {
            const isSelected = activeView === 'playlist-detail' && selectedPlaylistId === pl.id;
            return (
              <button
                key={pl.id}
                onClick={() => {
                  setSelectedPlaylistId(pl.id);
                  setActiveView('playlist-detail');
                }}
                className="nav-item"
                data-active={isSelected}
              >
                <span
                  className="w-2.5 h-2.5 rounded-pill shrink-0"
                  style={{ backgroundColor: pl.color || 'var(--color-accent)' }}
                />
                <span className="flex-1 truncate">{pl.name}</span>
                <span className="time">{pl.tracks.length}</span>
              </button>
            );
          })}
          {playlists.length === 0 && (
            <p className="meta px-3 py-2">no playlists yet</p>
          )}
        </div>
      </div>

      <div className="shrink-0 px-3 pb-3">
        <div className="panel p-3">
          <p className="label">now playing</p>
          {currentTrack ? (
            <div className="flex items-center gap-3">
              <div className="thumb relative h-12 w-12 shrink-0">
                <Radio className="h-5 w-5" aria-hidden="true" />
                {currentTrack.thumbnail && (
                  <img
                    src={currentTrack.thumbnail}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={currentTrack.title}>
                  {currentTrack.title}
                </p>
                <p className="truncate text-xs text-muted" title={currentTrack.artist}>
                  {currentTrack.artist}
                </p>
                <p className="meta mt-0.5">
                  {isPlaying ? 'playing' : 'paused'}
                  {currentTrack.source === 'local' ? ', offline copy' : ''}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">nothing yet. pick a track and it plays here, equalizer and all.</p>
          )}
        </div>
      </div>

      <div className="p-3 space-y-1 border-t hairline shrink-0">
        <button onClick={toggleEqualizerOpen} className="nav-item">
          <Sliders className="w-4 h-4 shrink-0" />
          <span>equalizer, 5 band</span>
        </button>
        <button onClick={toggleVisualizerOpen} className="nav-item">
          <Radio className="w-4 h-4 shrink-0" />
          <span>visualizer</span>
        </button>
        <button
          onClick={() => {
            setActiveView('settings');
            setSelectedPlaylistId(null);
          }}
          className="nav-item"
          data-active={activeView === 'settings'}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>settings</span>
        </button>
        <p className="meta px-3 pt-2 pb-1">youtube, without paywalls</p>
      </div>
    </aside>
  );
};
