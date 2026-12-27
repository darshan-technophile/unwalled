import React, { useState } from 'react';
import { Plus, ListMusic, Play, Trash2, DownloadCloud, Import } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { ImportModal } from '../ImportModal';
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
  const [showImport, setShowImport] = useState(false);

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
    <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <div className="hairline flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-xl font-medium lowercase text-ink sm:text-2xl">
            <ListMusic className="h-6 w-6 shrink-0 text-accent" />
            playlists &amp; mixes
          </h2>
          <p className="mt-1 text-sm text-muted">
            custom mixes from your youtube tracks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportAll}
            className="btn min-h-11 sm:min-h-10"
            title="export playlists as json"
          >
            <DownloadCloud className="h-4 w-4" />
            export json
          </button>

          <button
            onClick={() => setShowImport(true)}
            className="btn min-h-11 sm:min-h-10"
            title="import from a link, file or folder"
          >
            <Import className="h-4 w-4" />
            import
          </button>

          <button onClick={onOpenCreateModal} className="btn btn-primary min-h-11 sm:min-h-10">
            <Plus className="h-4 w-4" />
            create playlist
          </button>
        </div>
      </div>

      {playlists.length === 0 ? (
        <div className="hairline flex flex-col items-center justify-center rounded-card border border-dashed bg-paper-2 p-8 text-center sm:p-12">
          <ListMusic className="mb-3 h-10 w-10 text-muted" />
          <h3 className="font-display text-base font-medium lowercase text-ink">
            no playlists yet
          </h3>
          <p className="mt-1 max-w-sm text-sm text-muted">
            build your personal soundtrack and keep your tracks organised.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={onOpenCreateModal} className="btn btn-primary min-h-11 sm:min-h-10">
              create first playlist
            </button>
            <button onClick={() => setShowImport(true)} className="btn min-h-11 sm:min-h-10">
              <Import className="h-4 w-4" />
              import one instead
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              onClick={() => onSelectPlaylist(pl.id)}
              className="panel group relative flex min-w-0 cursor-pointer flex-col justify-between p-4 transition-colors hover:bg-paper-3"
            >
              <div className="min-w-0">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-pill"
                    style={{ backgroundColor: pl.color || 'var(--color-accent)' }}
                    aria-hidden="true"
                  />
                  <span className="chip chip-outline">{pl.tracks.length} tracks</span>
                </div>

                <h3 className="mb-1 truncate font-display text-base font-medium text-ink transition-colors group-hover:text-accent">
                  {pl.name}
                </h3>
                <p className="line-clamp-2 min-h-10 text-sm text-muted">
                  {pl.description || 'no description yet'}
                </p>
              </div>

              <div className="hairline mt-4 flex items-center justify-between gap-2 border-t pt-3">
                <span className="meta lowercase">
                  updated {new Date(pl.updatedAt).toLocaleDateString()}
                </span>
                <button
                  onClick={(e) => handlePlayPlaylist(e, pl)}
                  className="icon-btn h-11 w-11 shrink-0 bg-accent text-accent-ink hover:bg-accent-deep hover:text-accent-ink sm:h-10 sm:w-10"
                  title="play playlist"
                  aria-label={`Play ${pl.name}`}
                >
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportModal isOpen onClose={() => setShowImport(false)} />
      )}
    </div>
  );
};
