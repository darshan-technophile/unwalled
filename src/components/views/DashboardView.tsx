import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, Sparkles } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { TrackRow } from '../TrackRow';
import type { Track } from '../../types/nuclear';
import { toast } from 'sonner';

interface DashboardViewProps {
  onSearchGenre: (query: string) => void;
  onOpenPlaylistModal: (track?: Track) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onSearchGenre,
  onOpenPlaylistModal,
}) => {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const history = useLibraryStore((s) => s.history);

  const { data, isLoading, error, refetch } = useQuery<{ tracks: Track[] }>({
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
      toast.success(`Playing top trending (${tracks.length} tracks)`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-medium">trending</h1>
            <p className="meta mt-1">from youtube, no paywall in the way</p>
          </div>
          <button
            onClick={handlePlayAll}
            disabled={tracks.length === 0}
            className="btn btn-primary h-11 px-5"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>play trending{tracks.length > 0 ? ` (${tracks.length})` : ''}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mt-5" role="group" aria-label="explore">
          <button onClick={() => onSearchGenre('Synthwave Cyberpunk')} className="pill h-10 whitespace-nowrap">
            <Sparkles className="w-4 h-4" />
            explore synthwave
          </button>
          <button onClick={() => onSearchGenre('Synthwave Rock')} className="pill h-10 whitespace-nowrap">
            youtube, live sets
          </button>
          <button onClick={() => onSearchGenre('Chillwave Lo-Fi')} className="pill h-10 whitespace-nowrap">
            chillwave picks
          </button>
        </div>

        <section className="mt-6" aria-label="trending tracks">
          {isLoading ? (
            <div className="space-y-2" aria-label="loading trending tracks">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-14 skeleton" />
              ))}
            </div>
          ) : error ? (
            <div className="panel p-5">
              <h2 className="text-lg font-medium">trending did not load</h2>
              <p className="text-sm text-ink-2 mt-1">youtube did not answer. try again, or search for a track above.</p>
              <button onClick={() => refetch()} className="btn mt-4 h-11">try again</button>
            </div>
          ) : tracks.length === 0 ? (
            <div className="panel p-5">
              <h2 className="text-lg font-medium">nothing trending right now</h2>
              <p className="text-sm text-ink-2 mt-1">search for an artist or paste a link above to start listening.</p>
            </div>
          ) : (
            <div>
              <div className="hidden sm:flex items-center gap-3 px-3 pb-2 border-b hairline">
                <div className="w-8 text-center meta">#</div>
                <div className="flex-1 meta">title and artist</div>
                <div className="hidden lg:block w-1/4 meta">album</div>
                <div className="w-14 text-right meta">time</div>
                <div className="w-28 text-right meta">actions</div>
              </div>
              <div className="mt-1">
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
        </section>

        {history.length > 0 && (
          <section className="mt-10" aria-label="recently played">
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-xl font-medium">recently played</h2>
              <button onClick={() => playTrack(history[0], history)} className="btn btn-quiet h-10">
                <Play className="w-4 h-4 fill-current" />
                play recent ({history.length})
              </button>
            </div>
            <div className="mt-3">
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
          </section>
        )}

        <p className="meta mt-12 pb-2">made by Darshan.S, music without paywalls</p>
      </div>
    </div>
  );
};
