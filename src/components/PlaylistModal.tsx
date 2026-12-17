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
  '#00f0ff', // Cyber Cyan
  '#9d4edd', // Neon Purple
  '#00ff88', // Matrix Green
  '#ffb703', // Neon Gold
  '#ff2a85', // Synthwave Pink
  '#ff7700', // Unwalled Orange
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
      toast.success(`Created "${created.name}" and added "${trackToAdd.title}"`);
    } else {
      toast.success(`Created playlist "${created.name}"`);
    }

    setName('');
    setDesc('');
    onClose();
  };

  const handleSelectPlaylist = (playlistId: string, plName: string) => {
    if (!trackToAdd) return;
    addTrackToPlaylist(playlistId, trackToAdd);
    toast.success(`Added "${trackToAdd.title}" to "${plName}"`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-label="Playlist Options"
    >
      <div className="bg-[#12141a] border border-[#2b303d] w-full max-w-md p-6 shadow-[0_0_30px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#20242e] pb-3 mb-4">
          <div className="flex items-center gap-2">
            <ListMusic className="w-5 h-5 text-[#00f0ff]" />
            <h3 className="font-mono text-sm font-bold text-white uppercase tracking-wider">
              {trackToAdd ? 'ADD TO PLAYLIST' : 'CREATE NEW PLAYLIST'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:text-[#00f0ff] text-zinc-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode switch if trackToAdd */}
        {trackToAdd && (
          <div className="flex border border-[#262a34] bg-[#0c0d10] p-1 mb-4">
            <button
              onClick={() => setMode('select')}
              className={`flex-1 py-1.5 text-xs font-mono uppercase transition-all ${
                mode === 'select'
                  ? 'bg-[#00f0ff] text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Choose Existing
            </button>
            <button
              onClick={() => setMode('create')}
              className={`flex-1 py-1.5 text-xs font-mono uppercase transition-all ${
                mode === 'create'
                  ? 'bg-[#00f0ff] text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Create New +
            </button>
          </div>
        )}

        {mode === 'select' && trackToAdd ? (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {playlists.length === 0 ? (
              <p className="text-xs text-zinc-500 font-mono py-4 text-center">
                No playlists found. Create one below!
              </p>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => handleSelectPlaylist(pl.id, pl.name)}
                  className="w-full flex items-center justify-between p-2.5 bg-[#171a22] border border-[#262a34] hover:border-[#00f0ff] text-left transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 border border-black shrink-0"
                      style={{ backgroundColor: pl.color || '#00f0ff' }}
                    />
                    <div>
                      <div className="text-xs font-bold text-white group-hover:text-[#00f0ff]">
                        {pl.name}
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono">
                        {pl.tracks.length} tracks
                      </div>
                    </div>
                  </div>
                  <Plus className="w-4 h-4 text-zinc-500 group-hover:text-[#00f0ff]" />
                </button>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="text-[10px] font-mono uppercase text-zinc-400 font-bold block mb-1">
                PLAYLIST NAME:
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Neon Horizon Synth"
                required
                className="w-full bg-[#181b22] text-zinc-100 text-xs font-mono px-3 py-2 border border-[#2b303d] focus:border-[#00f0ff] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-zinc-400 font-bold block mb-1">
                DESCRIPTION (OPTIONAL):
              </label>
              <input
                type="text"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Description or genre tags..."
                className="w-full bg-[#181b22] text-zinc-100 text-xs font-mono px-3 py-2 border border-[#2b303d] focus:border-[#00f0ff] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-zinc-400 font-bold block mb-1.5">
                NEON COLOR ACCENT:
              </label>
              <div className="flex gap-2">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className="w-7 h-7 border-2 transition-transform hover:scale-110 flex items-center justify-center"
                    style={{
                      backgroundColor: c,
                      borderColor: color === c ? '#ffffff' : '#000000',
                    }}
                    aria-label={`Color option ${c}`}
                  >
                    {color === c && <Check className="w-4 h-4 text-black stroke-[3]" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#20242e]">
              <button
                type="button"
                onClick={onClose}
                className="cyber-button px-4 py-2 text-xs font-mono text-zinc-400 hover:text-white"
              >
                CANCEL
              </button>
              <button
                type="submit"
                className="cyber-button-accent px-5 py-2 text-xs font-mono uppercase font-bold"
              >
                CREATE PLAYLIST
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
