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
    <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <div className="hairline flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-xl font-medium lowercase text-ink sm:text-2xl">
            <Heart className="h-6 w-6 shrink-0 fill-current text-accent" />
            favorite tracks
          </h2>
          <p className="mt-1 text-sm text-muted">
            {favorites.length} saved tracks ·{' '}
            <span className="time">{formatDuration(totalSeconds)}</span> total
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handlePlayAll}
            disabled={favorites.length === 0}
            className="btn btn-primary min-h-11 sm:min-h-10"
          >
            <Play className="h-4 w-4 fill-current" />
            play all
          </button>

          <button
            onClick={handleDownloadAll}
            disabled={favorites.length === 0}
            className="btn min-h-11 sm:min-h-10"
          >
            <Download className="h-4 w-4" />
            download all
          </button>
        </div>
      </div>

      {favorites.length > 0 && (
        <div className="relative max-w-sm">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="filter by title or artist"
            className="field pl-11"
          />
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
      )}

      {favorites.length === 0 ? (
        <div className="hairline rounded-card border border-dashed bg-paper-2 p-8 text-center sm:p-12">
          <Heart className="mx-auto mb-3 h-10 w-10 text-muted" />
          <h3 className="font-display text-base font-medium lowercase text-ink">
            no favorite tracks yet
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            tap the heart on any track and it will live here.
          </p>
        </div>
      ) : (
        <div className="hairline rounded-card border p-1.5">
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
