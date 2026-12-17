import React from 'react';
import { Play, Pause, Heart, Plus, Download, ListPlus } from 'lucide-react';
import type { Track } from '../types/nuclear';
import { formatDuration } from '../utils/audioMath';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { toast } from 'sonner';

interface TrackRowProps {
  track: Track;
  index: number;
  allTracks?: Track[];
  showAlbum?: boolean;
  onAddToPlaylist?: (track: Track) => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  allTracks,
  showAlbum = true,
  onAddToPlaylist,
}) => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const addToQueueNext = usePlayerStore((s) => s.addToQueueNext);

  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const isFavorite = useLibraryStore((s) => s.isFavorite(track.id));
  const startDownload = useLibraryStore((s) => s.startDownload);
  const isDownloaded = useLibraryStore((s) => s.isDownloaded(track.id));

  const isCurrent = currentTrack?.id === track.id;

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, allTracks);
    }
  };

  const getSourceBadge = () => {
    switch (track.source) {
      case 'youtube':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[var(--accent-red)] text-white border border-[var(--border)] rounded-[var(--radius-sm)] font-bold">YT</span>;
      case 'soundcloud':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[var(--accent-orange)] text-black border border-[var(--border)] rounded-[var(--radius-sm)] font-bold">SC</span>;
      case 'deezer':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[var(--accent-cyan)] text-black border border-[var(--border)] rounded-[var(--radius-sm)] font-bold">DZ</span>;
      default:
        return <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[var(--muted)] text-[var(--foreground)] border border-[var(--border)] rounded-[var(--radius-sm)] font-bold">LOCAL</span>;
    }
  };

  return (
    <div
      className={`group flex items-center justify-between px-3 py-2.5 transition-colors border-b-[var(--border-width)] border-[var(--border)] hover:bg-[var(--muted)]/60 ${
        isCurrent ? 'bg-[var(--card)] text-[var(--card-foreground)] border-l-4 border-l-[var(--accent-cyan)] font-bold' : ''
      }`}
    >
      {/* Left: Index / Play Icon & Track Info */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-8 text-center text-xs font-mono opacity-70 flex items-center justify-center">
          <button
            onClick={handlePlay}
            aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className="w-7 h-7 flex items-center justify-center hover:text-[var(--accent-cyan)] focus:outline-none"
          >
            {isCurrent && isPlaying ? (
              <span className="flex items-end gap-0.5 h-3">
                <span className="w-1 bg-[var(--accent-cyan)] animate-pulse h-3"></span>
                <span className="w-1 bg-[var(--accent-cyan)] animate-pulse h-2 delay-75"></span>
                <span className="w-1 bg-[var(--accent-cyan)] animate-pulse h-3.5 delay-150"></span>
              </span>
            ) : (
              <Play className="w-4 h-4 fill-current opacity-70 group-hover:opacity-100" />
            )}
          </button>
        </div>

        <img
          src={track.thumbnail || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=80&h=80&fit=crop'}
          alt=""
          className="w-10 h-10 object-cover border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] shrink-0"
          loading="lazy"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=80&h=80&fit=crop';
          }}
        />

        <div className="min-w-0 flex-1 pr-2">
          <div className="flex items-center gap-2">
            <h4
              onClick={handlePlay}
              className={`text-sm font-bold truncate cursor-pointer hover:underline ${
                isCurrent ? 'text-[var(--accent-cyan)]' : 'text-[var(--foreground)]'
              }`}
            >
              {track.title}
            </h4>
            {getSourceBadge()}
          </div>
          <p className="text-xs opacity-70 truncate font-normal">{track.artist}</p>
        </div>
      </div>

      {/* Center: Album (if applicable) */}
      {showAlbum && (
        <div className="hidden md:block w-1/4 text-xs text-zinc-400 truncate px-2">
          {track.album || 'Single'}
        </div>
      )}

      {/* Right: Duration & Quick Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs font-mono text-zinc-400 w-12 text-right">
          {formatDuration(track.duration)}
        </span>

        {/* Action Buttons */}
        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => {
              toggleFavorite(track);
              toast.success(isFavorite ? `Removed from favorites` : `Added "${track.title}" to favorites`);
            }}
            aria-label={isFavorite ? `Unlike ${track.title}` : `Like ${track.title}`}
            className="p-1.5 hover:text-[#ffb703] transition-colors"
            title={isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-[#ffb703] text-[#ffb703]' : 'text-zinc-400'}`} />
          </button>

          <button
            onClick={() => {
              addToQueueNext(track);
              toast.info(`Playing next: "${track.title}"`);
            }}
            aria-label={`Play "${track.title}" next`}
            className="p-1.5 hover:text-[#00f0ff] text-zinc-400 transition-colors"
            title="Play Next"
          >
            <ListPlus className="w-4 h-4" />
          </button>

          {onAddToPlaylist && (
            <button
              onClick={() => onAddToPlaylist(track)}
              aria-label={`Add "${track.title}" to playlist`}
              className="p-1.5 hover:text-[#9d4edd] text-zinc-400 transition-colors"
              title="Add to Playlist"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => {
              startDownload(track);
              toast.success(`Download started for "${track.title}"`);
            }}
            aria-label={`Download "${track.title}"`}
            className={`p-1.5 transition-colors ${
              isDownloaded ? 'text-[#00ff88]' : 'text-zinc-400 hover:text-[#00f0ff]'
            }`}
            title={isDownloaded ? 'Downloaded (Offline Available)' : 'Download Track'}
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
