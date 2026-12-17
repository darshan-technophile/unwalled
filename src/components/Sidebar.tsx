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
  FolderHeart,
  Volume2,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { YouTubePlayer } from './YouTubePlayer';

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
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  setActiveView,
  selectedPlaylistId,
  setSelectedPlaylistId,
  onOpenCreatePlaylist,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const favorites = useLibraryStore((s) => s.favorites);
  const playlists = useLibraryStore((s) => s.playlists);
  const downloads = useLibraryStore((s) => s.downloads);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const nextTrack = usePlayerStore((s) => s.nextTrack);

  const completedDownloadsCount = downloads.filter((d) => d.status === 'completed').length;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Compass },
    { id: 'search', label: 'Search & Explore', icon: Search },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: favorites.length },
    { id: 'playlists', label: 'Playlists', icon: ListMusic, count: playlists.length },
    { id: 'downloads', label: 'Downloads', icon: Download, count: completedDownloadsCount },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-30 md:hidden animate-in fade-in"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 w-64 bg-[var(--muted)] text-[var(--foreground)] border-r-[var(--border-width)] border-[var(--border)] flex flex-col h-full shrink-0 select-none z-40 transition-transform duration-200 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 border-b-[var(--border-width)] border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[var(--accent-cyan)] flex items-center justify-center border-[var(--border-width)] border-[var(--border)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)]">
              <Radio className="w-5 h-5 text-black" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading text-base font-extrabold tracking-wider text-[var(--foreground)]">UNWALLED</span>
                <span className="text-[9px] font-mono uppercase bg-[var(--accent-cyan)] text-black border border-[var(--border)] px-1 py-0.2 font-bold">
                  WEB
                </span>
              </div>
              <p className="text-[10px] opacity-70 font-mono tracking-tight">MUSIC WITHOUT PAYWALLS</p>
            </div>
          </div>

          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="md:hidden p-1 opacity-70 hover:opacity-100"
              aria-label="Close Sidebar"
            >
              ✕
            </button>
          )}
        </div>

      {/* Main Navigation */}
      <nav className="p-3 space-y-1.5" aria-label="Main Navigation">
        <div className="text-[10px] font-mono tracking-wider opacity-60 px-3 py-1 font-bold uppercase">
          Library
        </div>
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
              className={`w-full flex items-center justify-between px-3 py-2 text-xs font-bold uppercase tracking-wide transition-all rounded-[var(--radius-sm)] ${
                isActive
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--border-width)] border-[var(--border)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)]'
                  : 'text-[var(--foreground)]/80 hover:text-[var(--foreground)] hover:bg-[var(--background)]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-[var(--primary-foreground)]' : 'text-current'}`} />
                <span>{item.label}</span>
              </div>
              {item.count !== undefined && item.count > 0 && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 border border-[var(--border)] rounded-[var(--radius-sm)] font-bold ${
                    isActive
                      ? 'bg-[var(--accent-yellow)] text-black'
                      : 'bg-[var(--background)] text-[var(--foreground)]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Playlists Quick Access */}
      <div className="px-3 pt-3 flex-1 flex flex-col min-h-0 border-t-[var(--border-width)] border-[var(--border)]">
        <div className="flex items-center justify-between px-3 py-1 mb-1">
          <span className="text-[10px] font-mono tracking-wider opacity-60 font-bold uppercase">
            Your Playlists
          </span>
          <button
            onClick={onOpenCreatePlaylist}
            className="p-1 hover:text-[var(--accent-cyan)] opacity-70 hover:opacity-100 transition-colors"
            title="Create New Playlist"
            aria-label="Create Playlist"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-1 flex-1 pr-1">
          {playlists.map((pl) => {
            const isSelected = activeView === 'playlist-detail' && selectedPlaylistId === pl.id;
            return (
              <button
                key={pl.id}
                onClick={() => {
                  setSelectedPlaylistId(pl.id);
                  setActiveView('playlist-detail');
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left truncate transition-all rounded-[var(--radius-sm)] ${
                  isSelected
                    ? 'bg-[var(--card)] text-[var(--card-foreground)] border-[var(--border-width)] border-[var(--border)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] font-bold'
                    : 'opacity-80 hover:opacity-100 hover:bg-[var(--background)]'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="w-2.5 h-2.5 shrink-0 border border-[var(--border)]"
                    style={{ backgroundColor: pl.color || 'var(--accent-cyan)' }}
                  />
                  <span className="truncate">{pl.name}</span>
                </div>
                <span className="text-[10px] font-mono opacity-70 shrink-0">
                  {pl.tracks.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Embedded YouTube Player */}
      <YouTubePlayer
        videoId={
          currentTrack && currentTrack.source === 'youtube'
            ? currentTrack.sourceId
            : null
        }
        autoplay={isPlaying}
        onStateChange={(state) => {
          // YT.PlayerState.PLAYING = 1, PAUSED = 2, ENDED = 0
          if (state === 0 && currentTrack && currentTrack.source === 'youtube') {
            // Video ended - advance to next track
            nextTrack();
          }
        }}
      />

      {/* Tools & Audio FX */}
      <div className="p-3 border-t-[var(--border-width)] border-[var(--border)] space-y-1">
        <button
          onClick={toggleEqualizerOpen}
          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-bold hover:bg-[var(--background)] transition-colors rounded-[var(--radius-sm)]"
        >
          <Sliders className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
          <span>Equalizer (5-Band)</span>
        </button>

        <button
          onClick={toggleVisualizerOpen}
          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-bold hover:bg-[var(--background)] transition-colors rounded-[var(--radius-sm)]"
        >
          <Radio className="w-3.5 h-3.5 text-[var(--accent-purple)]" />
          <span>Visualizer</span>
        </button>

        <button
          onClick={() => {
            setActiveView('settings');
            setSelectedPlaylistId(null);
          }}
          className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs font-bold transition-colors rounded-[var(--radius-sm)] ${
            activeView === 'settings'
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border border-[var(--border)]'
              : 'hover:bg-[var(--background)]'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>
      </div>

      {/* Providers Live Status Footer */}
      <div className="p-3 bg-[var(--input)] border-t-[var(--border-width)] border-[var(--border)] text-[10px] font-mono">
        <div className="flex items-center justify-between mb-1.5">
          <span className="opacity-70 font-bold">STREAM SOURCES:</span>
          <span className="text-[var(--accent-green)] font-bold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-green)] animate-pulse"></span>
            ACTIVE
          </span>
        </div>
        <div className="flex items-center justify-between font-bold">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 bg-[var(--accent-red)] border border-[var(--border)]"></span> YT
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 bg-[var(--accent-orange)] border border-[var(--border)]"></span> SC
          </span>
        </div>
      </div>
    </aside>
    </>
  );
};
