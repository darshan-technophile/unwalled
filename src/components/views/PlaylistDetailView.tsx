import React from 'react';
import { ArrowLeft, Play, Shuffle, Trash2, ListMusic, Download } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { formatDuration } from '../../utils/audioMath';
import { TrackRow } from '../TrackRow';
import { toast } from 'sonner';

interface PlaylistDetailViewProps {
  playlistId: string;
  onBack: () => void;
}

export const PlaylistDetailView: React.FC<PlaylistDetailViewProps> = ({
  playlistId,
  onBack,
}) => {
  const playlist = useLibraryStore((s) => s.playlists.find((p) => p.id === playlistId));
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const removeTrackFromPlaylist = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const startDownload = useLibraryStore((s) => s.startDownload);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  if (!playlist) {
    return (
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center p-4 pb-6 text-center text-ink sm:p-6 sm:pb-6">
        <p className="text-sm text-muted">playlist not found.</p>
        <button onClick={onBack} className="btn mt-4 min-h-11 sm:min-h-10">
          <ArrowLeft className="h-4 w-4" />
          back to playlists
        </button>
      </div>
    );
  }

  const totalSeconds = playlist.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);

  const handlePlayAll = () => {
    if (playlist.tracks.length > 0) {
      playTrack(playlist.tracks[0], playlist.tracks);
      toast.success(`Playing "${playlist.name}"`);
    } else {
      toast.info('No tracks to play in this playlist.');
    }
  };

  const handleDownloadAll = () => {
    playlist.tracks.forEach((t) => startDownload(t));
    toast.success(`Queued downloads for ${playlist.tracks.length} tracks`);
  };

  const handleDelete = () => {
    if (confirm(`Delete playlist "${playlist.name}"?`)) {
      deletePlaylist(playlist.id);
      toast.success(`Deleted playlist "${playlist.name}"`);
      onBack();
    }
  };

  return (
    <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <button onClick={onBack} className="btn btn-quiet min-h-11 sm:min-h-10">
        <ArrowLeft className="h-4 w-4" />
        back to playlists
      </button>

      <div className="panel relative overflow-hidden p-4 sm:p-6">
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-pill"
                style={{ backgroundColor: playlist.color || 'var(--color-accent)' }}
                aria-hidden="true"
              />
              <span className="chip chip-outline">playlist</span>
            </div>
            <h1 className="mt-3 break-words font-display text-xl font-medium text-ink sm:text-2xl">
              {playlist.name}
            </h1>
            <p className="mt-1 max-w-xl text-sm text-muted">
              {playlist.description || 'a custom mix, yours to shape.'}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{playlist.tracks.length} tracks</span>
              <span aria-hidden="true">·</span>
              <span className="time">{formatDuration(totalSeconds)}</span>
              <span>total</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handlePlayAll}
              disabled={playlist.tracks.length === 0}
              className="btn btn-primary min-h-11 sm:min-h-10"
            >
              <Play className="h-4 w-4 fill-current" />
              play all
            </button>

            <button
              onClick={handleDownloadAll}
              disabled={playlist.tracks.length === 0}
              className="btn min-h-11 hover:bg-paper-3 sm:min-h-10"
              title="download all tracks for offline listening"
            >
              <Download className="h-4 w-4" />
              download all
            </button>

            <button
              onClick={handleDelete}
              className="btn min-h-11 text-error hover:bg-paper-3 hover:text-error sm:min-h-10"
              title="delete playlist"
            >
              <Trash2 className="h-4 w-4" />
              delete
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="font-display text-base font-medium lowercase text-ink">
          tracks <span className="text-muted">({playlist.tracks.length})</span>
        </h3>

        {playlist.tracks.length === 0 ? (
          <div className="hairline rounded-card border border-dashed bg-paper-2 p-8 text-center text-sm text-muted">
            no tracks yet. search youtube and add some.
          </div>
        ) : (
          <div className="hairline rounded-card border p-1.5">
            {playlist.tracks.map((track, idx) => (
              <div key={track.id} className="group flex min-w-0 items-center gap-1">
                <TrackRow
                  track={track}
                  index={idx}
                  allTracks={playlist.tracks}
                />
                <button
                  onClick={() => {
                    removeTrackFromPlaylist(playlist.id, track.id);
                    toast.info(`Removed "${track.title}" from playlist`);
                  }}
                  className="icon-btn h-11 w-9 min-w-9 shrink-0 hover:text-error sm:h-10 sm:w-10 sm:min-w-10"
                  title="remove from playlist"
                  aria-label={`Remove ${track.title} from playlist`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
