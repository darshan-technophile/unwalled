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
      <div className="flex-1 p-6 flex flex-col items-center justify-center text-zinc-400">
        <p>Playlist not found.</p>
        <button onClick={onBack} className="cyber-button mt-4 px-4 py-2 text-xs font-mono">
          Return to Playlists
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
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Back button */}
      <button
        onClick={onBack}
        className="cyber-button px-3 py-1.5 text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1.5"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>BACK TO PLAYLISTS</span>
      </button>

      {/* Hero Header */}
      <div
        className="cyber-panel p-6 border-l-4 relative overflow-hidden"
        style={{ borderLeftColor: playlist.color || '#00f0ff' }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 relative z-10">
          <div>
            <span className="text-[10px] font-mono uppercase bg-[#181a20] text-zinc-400 px-2 py-0.5 border border-[#2b303d]">
              PLAYLIST
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-mono mt-2">
              {playlist.name}
            </h1>
            <p className="text-xs text-zinc-400 mt-1 max-w-xl">
              {playlist.description || 'Custom multi-provider playlist'}
            </p>
            <div className="flex items-center gap-3 text-xs font-mono text-zinc-500 mt-3">
              <span>{playlist.tracks.length} TRACKS</span>
              <span>•</span>
              <span>TOTAL DURATION: {formatDuration(totalSeconds)}</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handlePlayAll}
              disabled={playlist.tracks.length === 0}
              className="cyber-button-accent px-4 py-2 text-xs font-mono uppercase flex items-center gap-2 disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-black" />
              <span>PLAY ALL</span>
            </button>

            <button
              onClick={handleDownloadAll}
              disabled={playlist.tracks.length === 0}
              className="cyber-button px-3 py-2 text-xs font-mono text-zinc-300 hover:text-[#00ff88] flex items-center gap-1.5 disabled:opacity-50"
              title="Download all tracks for offline listening"
            >
              <Download className="w-4 h-4" />
              <span>DOWNLOAD ALL</span>
            </button>

            <button
              onClick={handleDelete}
              className="cyber-button px-3 py-2 text-xs font-mono text-zinc-400 hover:text-red-400 flex items-center gap-1.5"
              title="Delete Playlist"
            >
              <Trash2 className="w-4 h-4" />
              <span>DELETE</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tracks Table */}
      <div className="space-y-2">
        <h3 className="font-mono text-xs font-bold text-zinc-400 uppercase tracking-wider">
          PLAYLIST TRACKS ({playlist.tracks.length})
        </h3>

        {playlist.tracks.length === 0 ? (
          <div className="border border-dashed border-[#262a34] bg-[#0d0e12] p-8 text-center text-zinc-500 text-xs font-mono">
            No tracks in this playlist yet. Search for tracks across YouTube, SoundCloud, or Deezer and add them!
          </div>
        ) : (
          <div className="border border-[#20242e] bg-[#101217]">
            {playlist.tracks.map((track, idx) => (
              <div key={track.id} className="relative group">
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
                  className="absolute right-36 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-red-400 transition-opacity"
                  title="Remove from playlist"
                  aria-label={`Remove ${track.title} from playlist`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
