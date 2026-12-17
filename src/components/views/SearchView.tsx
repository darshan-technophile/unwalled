import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Disc, User, Music, Filter, Play, ListPlus } from 'lucide-react';
import type { AudioSource, SearchTab, Track, Album, Artist, SearchResults } from '../../types/nuclear';
import { TrackRow } from '../TrackRow';
import { usePlayerStore } from '../../store/usePlayerStore';
import { toast } from 'sonner';

interface SearchViewProps {
  initialQuery?: string;
  initialSource?: AudioSource | 'all';
  onOpenPlaylistModal: (track?: Track) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  initialQuery = 'Cyberpunk Synthwave',
  initialSource = 'all',
  onOpenPlaylistModal,
}) => {
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [source, setSource] = useState<AudioSource | 'all'>(initialSource);
  const [tab, setTab] = useState<SearchTab>('all');

  const playTrack = usePlayerStore((s) => s.playTrack);

  const { data, isLoading, isFetching } = useQuery<SearchResults>({
    queryKey: ['search', activeQuery, source],
    queryFn: async () => {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(activeQuery)}&source=${source}&limit=25`
      );
      if (!res.ok) throw new Error('Search failed');
      return res.json();
    },
    staleTime: 1000 * 60 * 5,
    enabled: !!activeQuery.trim(),
  });

  const tracks = data?.tracks || [];
  const albums = data?.albums || [];
  const artists = data?.artists || [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      setActiveQuery(searchTerm.trim());
    }
  };

  const handlePlayAlbum = (album: Album) => {
    toast.info(`Loading tracks for album "${album.title}"...`);
    setActiveQuery(`${album.artist} ${album.title}`);
    setTab('tracks');
  };

  const handlePlayArtist = (artist: Artist) => {
    toast.info(`Searching songs by "${artist.name}"...`);
    setActiveQuery(artist.name);
    setTab('tracks');
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 font-sans">
      {/* Search Bar & Provider Bar */}
      <div className="space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search across YouTube, SoundCloud, and Deezer..."
              className="w-full bg-[var(--input)] text-[var(--input-foreground)] text-sm font-mono pl-10 pr-4 py-2.5 border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] focus:outline-none shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)]"
            />
            <Search className="w-4 h-4 opacity-60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <button
            type="submit"
            className="neo-button-accent px-6 py-2 text-xs font-mono uppercase font-bold shrink-0"
          >
            SEARCH
          </button>
        </form>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-[var(--border-width)] border-[var(--border)] pb-3">
          {/* Content Type Tabs */}
          <div className="flex items-center gap-1 bg-[var(--muted)] p-1 border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] shadow-[1px_1px_0px_var(--border)]">
            <button
              onClick={() => setTab('all')}
              className={`px-3 py-1 text-xs font-mono uppercase font-bold rounded-[var(--radius-sm)] transition-all ${
                tab === 'all' ? 'bg-[var(--accent-cyan)] text-black border border-[var(--border)]' : 'opacity-70 hover:opacity-100'
              }`}
            >
              All Results
            </button>
            <button
              onClick={() => setTab('tracks')}
              className={`px-3 py-1 text-xs font-mono uppercase font-bold rounded-[var(--radius-sm)] transition-all ${
                tab === 'tracks' ? 'bg-[var(--accent-cyan)] text-black border border-[var(--border)]' : 'opacity-70 hover:opacity-100'
              }`}
            >
              Tracks ({tracks.length})
            </button>
            <button
              onClick={() => setTab('albums')}
              className={`px-3 py-1 text-xs font-mono uppercase font-bold rounded-[var(--radius-sm)] transition-all ${
                tab === 'albums' ? 'bg-[var(--accent-cyan)] text-black border border-[var(--border)]' : 'opacity-70 hover:opacity-100'
              }`}
            >
              Albums ({albums.length})
            </button>
            <button
              onClick={() => setTab('artists')}
              className={`px-3 py-1 text-xs font-mono uppercase font-bold rounded-[var(--radius-sm)] transition-all ${
                tab === 'artists' ? 'bg-[var(--accent-cyan)] text-black border border-[var(--border)]' : 'opacity-70 hover:opacity-100'
              }`}
            >
              Artists ({artists.length})
            </button>
          </div>

          {/* Provider Filter */}
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold">
            <span className="opacity-60 uppercase">Provider:</span>
            <button
              onClick={() => setSource('all')}
              className={`px-2.5 py-1 border-[var(--border-width)] rounded-[var(--radius-sm)] transition-all ${
                source === 'all'
                  ? 'border-[var(--border)] bg-[var(--accent-cyan)] text-black shadow-[1px_1px_0px_var(--border)]'
                  : 'border-[var(--border)] bg-[var(--muted)] opacity-70 hover:opacity-100'
              }`}
            >
              ALL
            </button>
            <button
              onClick={() => setSource('youtube')}
              className={`px-2.5 py-1 border-[var(--border-width)] rounded-[var(--radius-sm)] transition-all ${
                source === 'youtube'
                  ? 'border-[var(--border)] bg-[var(--accent-red)] text-white shadow-[1px_1px_0px_var(--border)]'
                  : 'border-[var(--border)] bg-[var(--muted)] opacity-70 hover:opacity-100'
              }`}
            >
              YouTube
            </button>
            <button
              onClick={() => setSource('soundcloud')}
              className={`px-2.5 py-1 border-[var(--border-width)] rounded-[var(--radius-sm)] transition-all ${
                source === 'soundcloud'
                  ? 'border-[var(--border)] bg-[var(--accent-orange)] text-black shadow-[1px_1px_0px_var(--border)]'
                  : 'border-[var(--border)] bg-[var(--muted)] opacity-70 hover:opacity-100'
              }`}
            >
              SoundCloud
            </button>
          </div>
        </div>
      </div>

      {/* Loading state indicator */}
      {isFetching && (
        <div className="flex items-center gap-2 text-xs font-mono text-[var(--accent-cyan)] font-bold">
          <span className="w-2 h-2 bg-[var(--accent-cyan)] animate-ping rounded-full"></span>
          <span>QUERYING STREAM SERVERS...</span>
        </div>
      )}

      {/* Tracks Section */}
      {(tab === 'all' || tab === 'tracks') && tracks.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between pb-1">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-[var(--accent-cyan)]" />
              <h3 className="font-heading text-xs font-extrabold uppercase tracking-wider">
                TRACK RESULTS ({tracks.length})
              </h3>
            </div>
            {tracks.length > 0 && (
              <button
                onClick={() => {
                  playTrack(tracks[0], tracks);
                  toast.success(`Playing ${tracks.length} tracks from search`);
                }}
                className="text-xs font-mono font-bold text-[var(--accent-cyan)] hover:underline"
              >
                PLAY ALL
              </button>
            )}
          </div>

          <div className="border-[var(--border-width)] border-[var(--border)] bg-[var(--muted)] rounded-[var(--radius-sm)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] overflow-hidden">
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

      {/* Albums Section */}
      {(tab === 'all' || tab === 'albums') && albums.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 pb-1">
            <Disc className="w-4 h-4 text-[#9d4edd]" />
            <h3 className="font-mono text-xs font-bold text-white uppercase tracking-wider">
              ALBUMS ({albums.length})
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {albums.map((album) => (
              <div
                key={album.id}
                onClick={() => handlePlayAlbum(album)}
                className="cyber-panel p-3 cursor-pointer group hover:border-[#9d4edd] transition-all"
              >
                <div className="relative aspect-square mb-2 overflow-hidden border border-[#2b303d]">
                  <img
                    src={album.cover || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=200&h=200&fit=crop'}
                    alt=""
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <div className="w-10 h-10 bg-[#9d4edd] text-white flex items-center justify-center shadow-[0_0_12px_#9d4edd]">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>
                <h4 className="text-xs font-bold text-white truncate group-hover:text-[#9d4edd]">
                  {album.title}
                </h4>
                <p className="text-[10px] text-zinc-400 truncate">{album.artist}</p>
                <span className="text-[9px] font-mono text-zinc-500 uppercase mt-1 block">
                  {album.source} • {album.trackCount || 10} TRACKS
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Artists Section */}
      {(tab === 'all' || tab === 'artists') && artists.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 pb-1">
            <User className="w-4 h-4 text-[#ffb703]" />
            <h3 className="font-mono text-xs font-bold text-white uppercase tracking-wider">
              ARTISTS ({artists.length})
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {artists.map((artist) => (
              <div
                key={artist.id}
                onClick={() => handlePlayArtist(artist)}
                className="cyber-panel p-3 text-center cursor-pointer group hover:border-[#ffb703] transition-all"
              >
                <div className="w-20 h-20 mx-auto rounded-none mb-2 overflow-hidden border-2 border-[#2b303d] group-hover:border-[#ffb703] transition-colors">
                  <img
                    src={artist.picture || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=150&h=150&fit=crop'}
                    alt=""
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <h4 className="text-xs font-bold text-white truncate group-hover:text-[#ffb703]">
                  {artist.name}
                </h4>
                <span className="text-[9px] font-mono text-zinc-500 uppercase mt-0.5 block">
                  {artist.source} ARTIST
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
