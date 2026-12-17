import React from 'react';
import { Plus, ListMusic, Play, Trash2, DownloadCloud } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import type { Playlist } from '../../types/nuclear';
import { toast } from 'sonner';

interface PlaylistsViewProps {
  onSelectPlaylist: (id: string) => void;
  onOpenCreateModal: () => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  onSelectPlaylist,
  onOpenCreateModal,
}) => {
  const playlists = useLibraryStore((s) => s.playlists);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const exportLibrary = useLibraryStore((s) => s.exportLibrary);

  const handlePlayPlaylist = (e: React.MouseEvent, pl: Playlist) => {
    e.stopPropagation();
    if (pl.tracks.length > 0) {
      playTrack(pl.tracks[0], pl.tracks);
      toast.success(`Playing playlist "${pl.name}"`);
    } else {
      toast.info(`Playlist "${pl.name}" has no tracks yet.`);
    }
  };

  const handleExportAll = () => {
    const jsonStr = exportLibrary();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuclear-playlists-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Library exported to JSON');
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20242e] pb-4">
        <div>
          <h2 className="font-mono text-xl font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <ListMusic className="w-6 h-6 text-[#00f0ff]" />
            <span>PLAYLISTS & MIXES</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Create custom mixes combining tracks across YouTube, SoundCloud, and Deezer.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportAll}
            className="cyber-button px-3 py-2 text-xs font-mono text-zinc-300 hover:text-white flex items-center gap-1.5"
            title="Export Playlists JSON"
          >
            <DownloadCloud className="w-4 h-4" />
            <span>EXPORT JSON</span>
          </button>

          <button
            onClick={onOpenCreateModal}
            className="cyber-button-accent px-4 py-2 text-xs font-mono uppercase flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>CREATE PLAYLIST</span>
          </button>
        </div>
      </div>

      {/* Playlists Grid */}
      {playlists.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 border border-dashed border-[#262a34] bg-[#0d0e12] text-center">
          <ListMusic className="w-12 h-12 text-zinc-600 mb-3" />
          <h3 className="text-sm font-bold text-white uppercase font-mono">No Playlists Yet</h3>
          <p className="text-xs text-zinc-500 max-w-sm mt-1">
            Build your personal soundtrack. Click Create Playlist to start organizing tracks.
          </p>
          <button
            onClick={onOpenCreateModal}
            className="cyber-button-accent mt-4 px-4 py-2 text-xs font-mono uppercase"
          >
            CREATE FIRST PLAYLIST
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              onClick={() => onSelectPlaylist(pl.id)}
              className="cyber-panel p-4 cursor-pointer group hover:border-[#00f0ff] transition-all relative flex flex-col justify-between"
              style={{
                borderTop: `4px solid ${pl.color || '#00f0ff'}`,
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span
                    className="w-3 h-3 border border-black"
                    style={{ backgroundColor: pl.color || '#00f0ff' }}
                  />
                  <span className="text-[10px] font-mono text-zinc-500 uppercase">
                    {pl.tracks.length} TRACKS
                  </span>
                </div>

                <h3 className="text-sm font-bold text-white group-hover:text-[#00f0ff] truncate mb-1">
                  {pl.name}
                </h3>
                <p className="text-xs text-zinc-400 line-clamp-2 min-h-[32px]">
                  {pl.description || 'No description provided'}
                </p>
              </div>

              {/* Bottom Play Action */}
              <div className="mt-4 pt-3 border-t border-[#1c1f26] flex items-center justify-between">
                <span className="text-[9px] font-mono text-zinc-500">
                  UPDATED: {new Date(pl.updatedAt).toLocaleDateString()}
                </span>
                <button
                  onClick={(e) => handlePlayPlaylist(e, pl)}
                  className="w-8 h-8 cyber-button-accent flex items-center justify-center shrink-0"
                  title="Play Playlist"
                  aria-label={`Play ${pl.name}`}
                >
                  <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
