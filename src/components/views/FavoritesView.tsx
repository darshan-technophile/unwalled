import React, { useState } from 'react';
import { Heart, Play, Download, Search } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { TrackRow } from '../TrackRow';
import { formatDuration, filterTracks } from '../../utils/audioMath';
import { toast } from 'sonner';

interface FavoritesViewProps {
  onOpenPlaylistModal: (track?: any) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  onOpenPlaylistModal,
}) => {
  const favorites = useLibraryStore((s) => s.favorites);
  const startDownload = useLibraryStore((s) => s.startDownload);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const [query, setQuery] = useState('');

  const filtered = filterTracks(favorites, query);
  const totalSeconds = favorites.reduce((acc, t) => acc + (t.duration || 0), 0);

  const handlePlayAll = () => {
    if (favorites.length > 0) {
      playTrack(favorites[0], favorites);
      toast.success(`Playing all favorites (${favorites.length} tracks)`);
    }
  };

  const handleDownloadAll = () => {
    favorites.forEach((t) => startDownload(t));
    toast.success(`Queued downloads for ${favorites.length} favorite tracks`);
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#20242e] pb-4">
        <div>
          <h2 className="font-mono text-xl font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Heart className="w-6 h-6 fill-[#ffb703] text-[#ffb703]" />
            <span>FAVORITE TRACKS</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            {favorites.length} saved tracks • {formatDuration(totalSeconds)} total duration
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handlePlayAll}
            disabled={favorites.length === 0}
            className="cyber-button-accent px-4 py-2 text-xs font-mono uppercase flex items-center gap-2 disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-black" />
            <span>PLAY ALL</span>
          </button>

          <button
            onClick={handleDownloadAll}
            disabled={favorites.length === 0}
            className="cyber-button px-3 py-2 text-xs font-mono text-zinc-300 hover:text-[#00ff88] flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>DOWNLOAD ALL</span>
          </button>
        </div>
      </div>

      {/* Filter in Favorites */}
      {favorites.length > 0 && (
        <div className="relative max-w-sm">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter favorites by title or artist..."
            className="w-full bg-[#12141a] text-zinc-100 text-xs font-mono pl-9 pr-3 py-2 border border-[#262a34] focus:border-[#00f0ff] focus:outline-none"
          />
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      )}

      {/* List */}
      {favorites.length === 0 ? (
        <div className="p-12 border border-dashed border-[#262a34] bg-[#0d0e12] text-center text-zinc-500 font-mono text-xs">
          <Heart className="w-10 h-10 mx-auto mb-2 text-zinc-600" />
          <p className="font-bold text-white uppercase mb-1">No Favorite Tracks Yet</p>
          <p>Click the heart icon on any track from YouTube, SoundCloud, or Deezer to add it here.</p>
        </div>
      ) : (
        <div className="border border-[#20242e] bg-[#101217]">
          {filtered.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              allTracks={filtered}
              onAddToPlaylist={onOpenPlaylistModal}
            />
          ))}
        </div>
      )}
    </div>
  );
};
