import React, { useEffect, useState } from 'react';
import { Play, Pause, Heart, Plus, Download, ListPlus, Music } from 'lucide-react';
import type { Track } from '../types/nuclear';
import { formatDuration } from '../utils/audioMath';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { isLocalTrack } from '../utils/trackRouting';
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
  const miniPlayerMode = useSettingsStore((s) => s.miniPlayerMode);
  const local = isLocalTrack(track);
  const downloadBlocked = local || isDownloaded || miniPlayerMode;

  const [thumbError, setThumbError] = useState(false);
  useEffect(() => {
    setThumbError(false);
  }, [track.id, track.thumbnail]);

  const isCurrent = currentTrack?.id === track.id;

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, allTracks);
    }
  };

  const getSourceBadge = () => {
    if (track.source === 'local' || isDownloaded) {
      return <span className="chip chip-outline hidden shrink-0 sm:inline-flex">offline</span>;
    }
    return null;
  };

  return (
    <div className="track-row group w-full min-w-0" data-playing={isCurrent}>
      <button
        onClick={handlePlay}
        aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        data-active={isCurrent}
        className="icon-btn h-11 w-9 min-w-9 shrink-0 sm:h-10 sm:w-10 sm:min-w-10"
      >
        {isCurrent && isPlaying ? (
          <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
            <span className="h-3 w-1 animate-pulse rounded-pill bg-accent"></span>
            <span className="h-2 w-1 animate-pulse rounded-pill bg-accent delay-75"></span>
            <span className="h-3.5 w-1 animate-pulse rounded-pill bg-accent delay-150"></span>
          </span>
        ) : isCurrent ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 fill-current" />
        )}
      </button>

      {track.thumbnail && !thumbError ? (
        <img
          src={track.thumbnail}
          alt=""
          className="thumb hidden h-10 w-10 min-[400px]:flex"
          loading="lazy"
          onError={() => setThumbError(true)}
        />
      ) : (
        <div className="thumb hidden h-10 w-10 min-[400px]:flex" aria-hidden="true">
          <Music className="h-4 w-4" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <h4
            onClick={handlePlay}
            className={`min-w-0 cursor-pointer truncate text-sm font-medium hover:underline ${
              isCurrent ? 'text-accent' : 'text-ink'
            }`}
          >
            {track.title}
          </h4>
          {getSourceBadge()}
        </div>
        <p className="truncate text-xs text-muted">{track.artist}</p>
      </div>

      {showAlbum && (
        <div className="hidden w-1/4 shrink-0 truncate px-2 text-xs text-muted md:block">
          {track.album || 'single'}
        </div>
      )}

      <span className="time hidden w-12 shrink-0 text-right sm:block">
        {formatDuration(track.duration)}
      </span>

      <div className="flex shrink-0 items-center">
        <button
          onClick={() => {
            toggleFavorite(track);
            toast.success(isFavorite ? 'removed from favorites' : `added "${track.title}" to favorites`);
          }}
          aria-label={isFavorite ? `Unlike ${track.title}` : `Like ${track.title}`}
          data-active={isFavorite}
          className="icon-btn h-11 w-9 min-w-9 sm:h-10 sm:w-10 sm:min-w-10"
          title={isFavorite ? 'remove favorite' : 'add to favorites'}
        >
          <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
        </button>

        <button
          onClick={() => {
            addToQueueNext(track);
            toast.info(`playing next: "${track.title}"`);
          }}
          aria-label={`Play "${track.title}" next`}
          className="icon-btn h-11 w-9 min-w-9 sm:h-10 sm:w-10 sm:min-w-10"
          title="play next"
        >
          <ListPlus className="h-4 w-4" />
        </button>

        {onAddToPlaylist && (
          <button
            onClick={() => onAddToPlaylist(track)}
            aria-label={`Add "${track.title}" to playlist`}
            className="icon-btn h-11 w-9 min-w-9 sm:h-10 sm:w-10 sm:min-w-10"
            title="add to playlist"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}

        <button
          onClick={() => {
            if (local || isDownloaded) {
              toast.info(`"${track.title}" is already a local file on this device`);
              return;
            }
            if (miniPlayerMode) {
              toast.info('downloads are off in mini player mode — turn it off in settings to download');
              return;
            }
            startDownload(track);
            toast.info(`downloading "${track.title}"`);
          }}
          aria-label={`Download "${track.title}"`}
          aria-disabled={downloadBlocked}
          data-active={isDownloaded}
          className={`icon-btn h-11 w-9 min-w-9 sm:h-10 sm:w-10 sm:min-w-10 ${downloadBlocked && !isDownloaded ? 'opacity-40' : ''}`}
          title={
            local || isDownloaded
              ? 'already a local file, available offline'
              : miniPlayerMode
                ? 'downloads are off in mini player mode'
                : 'download track'
          }
        >
          <Download className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
