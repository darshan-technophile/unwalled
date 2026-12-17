import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Music, Play } from 'lucide-react';
import type { Track, SearchResults } from '../../types/nuclear';
import { TrackRow } from '../TrackRow';
import { usePlayerStore } from '../../store/usePlayerStore';
import { toast } from 'sonner';
import { searchTracks } from '../../services/platform';

interface SearchViewProps {
  initialQuery?: string;
  onOpenPlaylistModal: (track?: Track) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  initialQuery = 'Cyberpunk Synthwave',
  onOpenPlaylistModal,
}) => {
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const { data, isLoading, isFetching, error, refetch } = useQuery<SearchResults>({
    queryKey: ['search', activeQuery],
    queryFn: async (): Promise<SearchResults> => ({
      tracks: await searchTracks(activeQuery, 25),
      albums: [],
      artists: [],
      provider: 'youtube',
    }),
    staleTime: 1000 * 60 * 5,
    enabled: !!activeQuery.trim(),
  });

  const tracks = data?.tracks || [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) setActiveQuery(searchTerm.trim());
  };

  return (
    <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <form onSubmit={handleSearchSubmit} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="search youtube or paste a link"
            aria-label="search youtube"
            className="field pl-11"
          />
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
        <button type="submit" className="btn btn-primary min-h-11 shrink-0 sm:min-h-10">
          search
        </button>
      </form>

      {isFetching && (
        <div className="flex items-center gap-2 text-sm text-accent" role="status">
          <span className="h-2 w-2 animate-ping rounded-pill bg-accent"></span>
          <span>searching youtube</span>
        </div>
      )}

      {error ? (
        <div className="panel p-5">
          <h2 className="text-lg font-medium">search did not load</h2>
          <p className="mt-1 text-sm text-ink-2">youtube did not answer. check the connection and try again.</p>
          <button onClick={() => refetch()} className="btn mt-4 h-11">
            try again
          </button>
        </div>
      ) : isLoading ? (
        <div className="space-y-2" aria-label="loading search results">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="skeleton h-14" />
          ))}
        </div>
      ) : tracks.length === 0 ? (
        <div className="panel p-5">
          <h2 className="text-lg font-medium">no tracks found</h2>
          <p className="mt-1 text-sm text-ink-2">
            nothing on youtube matched that. try another artist, or paste a youtube link above.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
              <Music className="h-4 w-4 text-accent" />
              tracks <span className="text-muted">({tracks.length})</span>
            </h3>
            <button
              onClick={() => {
                playTrack(tracks[0], tracks);
                toast.success(`playing ${tracks.length} tracks from search`);
              }}
              className="btn btn-quiet min-h-10"
            >
              <Play className="h-4 w-4 fill-current" />
              play all
            </button>
          </div>
          <div className="hairline rounded-card border p-1.5">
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
        </div>
      )}
    </div>
  );
};
