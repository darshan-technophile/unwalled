import React, { useState } from 'react';
import { X, Plus, ListMusic, Check } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { Track } from '../types/nuclear';
import { toast } from 'sonner';

interface PlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  trackToAdd?: Track | null;
}

const COLOR_OPTIONS = [
  'var(--color-accent)',
  'var(--color-accent-deep)',
  'var(--color-accent-soft)',
  'var(--color-ink-2)',
  'var(--color-rule-2)',
  'var(--color-muted)',
];

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  isOpen,
  onClose,
  trackToAdd,
}) => {
  const playlists = useLibraryStore((s) => s.playlists);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const addTrackToPlaylist = useLibraryStore((s) => s.addTrackToPlaylist);

  const [mode, setMode] = useState<'create' | 'select'>(trackToAdd ? 'select' : 'create');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [color, setColor] = useState(COLOR_OPTIONS[0]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const created = createPlaylist(name.trim(), desc.trim(), color);
    if (trackToAdd) {
      addTrackToPlaylist(created.id, trackToAdd);
      toast.success(`created "${created.name}" and added "${trackToAdd.title}"`);
    } else {
      toast.success(`created playlist "${created.name}"`);
    }

    setName('');
    setDesc('');
    onClose();
  };

  const handleSelectPlaylist = (playlistId: string, plName: string) => {
    if (!trackToAdd) return;
    addTrackToPlaylist(playlistId, trackToAdd);
    toast.success(`added "${trackToAdd.title}" to "${plName}"`);
    onClose();
  };

  return (
    <div className="scrim" role="dialog" aria-label="playlist options">
      <div className="sheet max-w-md">
        <div className="safe-bottom overflow-y-auto p-5 sm:p-6">
          {/* header */}
          <div className="mb-4 flex items-center justify-between gap-3 border-b hairline pb-3">
            <div className="flex min-w-0 items-center gap-2">
              <ListMusic className="h-5 w-5 shrink-0 text-accent" />
              <h3 className="font-display text-lg font-medium text-ink">
                {trackToAdd ? 'add to playlist' : 'new playlist'}
              </h3>
            </div>
            <button onClick={onClose} className="icon-btn shrink-0" aria-label="close">
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* mode switch if trackToAdd */}
          {trackToAdd && (
            <div className="mb-4 flex gap-2">
              <button
                onClick={() => setMode('select')}
                className="pill flex-1 justify-center"
                data-active={mode === 'select'}
              >
                choose existing
              </button>
              <button
                onClick={() => setMode('create')}
                className="pill flex-1 justify-center"
                data-active={mode === 'create'}
              >
                <Plus className="h-4 w-4" />
                create new
              </button>
            </div>
          )}

          {mode === 'select' && trackToAdd ? (
            <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
              {playlists.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">
                  no playlists yet. create one below.
                </p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => handleSelectPlaylist(pl.id, pl.name)}
                    className="track-row w-full text-left"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-pill"
                      style={{ backgroundColor: pl.color || 'var(--color-accent)' }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {pl.name}
                      </span>
                      <span className="meta block">{pl.tracks.length} tracks</span>
                    </span>
                    <Plus className="h-4 w-4 shrink-0 text-muted" />
                  </button>
                ))
              )}
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="label" htmlFor="playlist-name">
                  playlist name
                </label>
                <input
                  id="playlist-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. neon horizon"
                  required
                  className="field"
                />
              </div>

              <div>
                <label className="label" htmlFor="playlist-desc">
                  description (optional)
                </label>
                <input
                  id="playlist-desc"
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="description or genre tags"
                  className="field"
                />
              </div>

              <div>
                <span className="label">colour</span>
                <div className="flex flex-wrap gap-2">
                  {COLOR_OPTIONS.map((c, i) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`flex h-9 w-9 items-center justify-center rounded-pill transition-transform hover:scale-105 ${
                        color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper' : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`colour option ${i + 1}`}
                      aria-pressed={color === c}
                    >
                      {color === c && (
                        <Check
                          className={`h-4 w-4 ${
                            c === 'var(--color-accent-soft)' || c === 'var(--color-rule-2)'
                              ? 'text-ink'
                              : 'text-accent-ink'
                          }`}
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t hairline pt-4">
                <button type="button" onClick={onClose} className="btn btn-quiet">
                  cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  create playlist
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
