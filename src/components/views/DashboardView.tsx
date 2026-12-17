import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, Sparkles, TrendingUp, Radio, Disc, Music, ArrowRight, ShieldCheck } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { TrackRow } from '../TrackRow';
import type { Track, AudioSource } from '../../types/nuclear';
import { toast } from 'sonner';

interface DashboardViewProps {
  onSearchGenre: (query: string, source?: AudioSource | 'all') => void;
  onOpenPlaylistModal: (track?: Track) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onSearchGenre,
  onOpenPlaylistModal,
}) => {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const history = useLibraryStore((s) => s.history);

  const { data, isLoading, error } = useQuery<{ tracks: Track[] }>({
    queryKey: ['top-tracks'],
    queryFn: async () => {
      const res = await fetch('/api/top-tracks');
      if (!res.ok) throw new Error('Failed to load top tracks');
      return res.json();
    },
    staleTime: 1000 * 60 * 10,
  });

  const tracks = data?.tracks || [];

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks);
      toast.success(`Playing Top Trending (${tracks.length} tracks)`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-8 font-sans">
      {/* Neo-Brutalist Cyber Hero Banner */}
      <div className="relative overflow-hidden bg-[var(--card)] text-[var(--card-foreground)] border-[var(--border-width)] border-[var(--border)] p-6 sm:p-8 shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] rounded-[var(--radius-md)]">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 bg-[var(--background)] text-[var(--foreground)] border-[var(--border-width)] border-[var(--border)] px-2.5 py-1 text-xs font-mono font-bold uppercase mb-3 shadow-[1px_1px_0px_var(--border)]">
            <Radio className="w-3.5 h-3.5 animate-pulse text-[var(--accent-cyan)]" />
            <span>NUCLEAR WEB CORE v2.0 • ZERO ADS</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight uppercase font-heading">
            FREE MULTI-SOURCE <br />
            <span className="text-[var(--accent-cyan)] glow-cyan">AUDIO STREAMING</span>
          </h1>

          <p className="mt-2 text-xs sm:text-sm opacity-90 leading-relaxed font-sans max-w-xl">
            Stream high-fidelity music from YouTube Music, SoundCloud, and Deezer without paywalls.
            Full queue control, 5-band graphic equalizer, offline downloads, and dark neo-brutalist styling.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={handlePlayAll}
              className="neo-button-accent px-5 py-2.5 text-xs font-mono uppercase flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-black" />
              <span>PLAY TRENDING MIX</span>
            </button>

            <button
              onClick={() => onSearchGenre('Synthwave Cyberpunk', 'all')}
              className="neo-button px-4 py-2.5 text-xs font-mono uppercase flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[var(--accent-purple)]" />
              <span>EXPLORE SYNTHWAVE</span>
            </button>
          </div>
        </div>

        {/* Decorative Grid Lines */}
        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-15 pointer-events-none bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]"></div>
      </div>

      {/* Provider Feature Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* YouTube Card */}
        <div
          onClick={() => onSearchGenre('Synthwave Rock', 'youtube')}
          className="neo-panel p-4 cursor-pointer hover:border-[var(--accent-red)] transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-[var(--accent-red)] text-white border border-[var(--border)] rounded-[var(--radius-sm)]">
              YOUTUBE MUSIC
            </span>
            <ArrowRight className="w-4 h-4 opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
          </div>
          <h3 className="text-sm font-bold font-heading group-hover:text-[var(--accent-red)]">
            Global Music & Live Sets
          </h3>
          <p className="text-xs opacity-70 mt-1 font-sans">
            Official audio tracks, remixes, covers, and underground bootlegs.
          </p>
        </div>

        {/* SoundCloud Card */}
        <div
          onClick={() => onSearchGenre('Chillwave Lo-Fi', 'soundcloud')}
          className="neo-panel p-4 cursor-pointer hover:border-[var(--accent-orange)] transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-[var(--accent-orange)] text-black border border-[var(--border)] rounded-[var(--radius-sm)]">
              SOUNDCLOUD
            </span>
            <ArrowRight className="w-4 h-4 opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
          </div>
          <h3 className="text-sm font-bold font-heading group-hover:text-[var(--accent-orange)]">
            Bass, EDM & Indie Artists
          </h3>
          <p className="text-xs opacity-70 mt-1 font-sans">
            Independent creators, high-energy electronic mixes, and podcasts.
          </p>
        </div>
      </div>

      {/* About Section */}
      <div className="neo-panel p-6 border-[var(--border-width)] border-[var(--border)] mt-8">
        <h3 className="font-heading text-sm font-extrabold uppercase tracking-wider mb-3 text-[var(--accent-cyan)]">
          About Unwalled
        </h3>
        <p className="text-xs opacity-90 font-sans leading-relaxed mb-4">
          Made by <strong>Darshan.S</strong> — Music without paywalls, or privacy costs.
          Unwalled is free, open streaming from YouTube and SoundCloud. No subscriptions.
          No paywalls. Just music.
        </p>
      </div>

      {/* Top Trending Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b-[var(--border-width)] border-[var(--border)] pb-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[var(--accent-cyan)]" />
            <h2 className="font-heading text-base font-extrabold uppercase tracking-wider">
              TRENDING IN YOUR REGION
            </h2>
          </div>

          <button
            onClick={handlePlayAll}
            className="text-xs font-mono font-bold hover:underline flex items-center gap-1 text-[var(--accent-cyan)]"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>PLAY ALL ({tracks.length})</span>
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-12 neo-panel animate-pulse"></div>
            ))}
          </div>
        ) : (
          <div className="border-[var(--border-width)] border-[var(--border)] bg-[var(--muted)] rounded-[var(--radius-sm)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] overflow-hidden">
            {/* Table Header */}
            <div className="flex items-center justify-between px-3 py-2 text-[10px] font-mono font-bold uppercase border-b-[var(--border-width)] border-[var(--border)] bg-[var(--input)]">
              <div className="w-8 text-center">#</div>
              <div className="flex-1 px-3">TITLE / ARTIST</div>
              <div className="hidden md:block w-1/4 px-2">ALBUM</div>
              <div className="w-16 text-right pr-2">TIME</div>
              <div className="w-24 text-right pr-2">ACTIONS</div>
            </div>

            {tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                allTracks={tracks}
                onAddToPlaylist={onOpenPlaylistModal}
              />
            ))}
          </div>
        )}
      </div>

      {/* Recently Played History (if any) */}
      {history.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b-[var(--border-width)] border-[var(--border)] pb-2">
            <div className="flex items-center gap-2">
              <Disc className="w-5 h-5 text-[var(--accent-purple)]" />
              <h2 className="font-heading text-base font-extrabold uppercase tracking-wider">
                RECENTLY PLAYED HISTORY
              </h2>
            </div>
            <button
              onClick={() => playTrack(history[0], history)}
              className="text-xs font-mono opacity-70 hover:opacity-100 font-bold"
            >
              PLAY RECENT ({history.length})
            </button>
          </div>

          <div className="border-[var(--border-width)] border-[var(--border)] bg-[var(--muted)] rounded-[var(--radius-sm)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] overflow-hidden">
            {history.slice(0, 5).map((track, idx) => (
              <TrackRow
                key={`hist-${track.id}-${idx}`}
                track={track}
                index={idx}
                allTracks={history}
                onAddToPlaylist={onOpenPlaylistModal}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
