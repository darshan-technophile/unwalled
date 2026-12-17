import React from 'react';
import { X, Trash2, Shuffle, ArrowUp, ArrowDown, Play, ListMusic } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { formatDuration } from '../utils/audioMath';
import { toast } from 'sonner';

export const QueueDrawer: React.FC = () => {
  const isQueueOpen = usePlayerStore((s) => s.isQueueOpen);
  const toggleQueueOpen = usePlayerStore((s) => s.toggleQueueOpen);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  if (!isQueueOpen) return null;

  const totalDuration = queue.reduce((acc, item) => acc + (item.track.duration || 0), 0);

  return (
    <aside
      className="fixed inset-y-0 right-0 w-80 sm:w-96 bg-[#101217] border-l border-[#262a34] z-40 flex flex-col shadow-[-10px_0_30px_rgba(0,0,0,0.8)] animate-in slide-in-from-right duration-150"
      aria-label="Playback Queue"
    >
      {/* Queue Header */}
      <div className="p-4 border-b border-[#20242e] flex items-center justify-between bg-[#0e1014]">
        <div className="flex items-center gap-2">
          <ListMusic className="w-4 h-4 text-[#00f0ff]" />
          <h3 className="font-mono text-sm font-bold text-white uppercase tracking-wider">
            PLAYBACK QUEUE
          </h3>
          <span className="text-[10px] font-mono bg-[#1b1f29] text-[#00f0ff] px-1.5 py-0.5 border border-[#2c3242]">
            {queue.length}
          </span>
        </div>

        <button
          onClick={toggleQueueOpen}
          className="p-1 hover:text-[#00f0ff] text-zinc-400 transition-colors"
          aria-label="Close Queue"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Queue Meta Bar */}
      <div className="px-4 py-2 bg-[#13151c] border-b border-[#20242e] flex items-center justify-between text-xs font-mono text-zinc-400">
        <span>TOTAL: {formatDuration(totalDuration)}</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              toggleShuffle();
              toast.info('Queue shuffled');
            }}
            className="flex items-center gap-1 hover:text-[#00f0ff] transition-colors"
            title="Shuffle Queue"
            aria-label="Shuffle Queue"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span className="text-[11px]">SHUFFLE</span>
          </button>
          <button
            onClick={() => {
              clearQueue();
              toast.info('Queue cleared');
            }}
            className="flex items-center gap-1 hover:text-red-400 transition-colors"
            title="Clear Queue"
            aria-label="Clear Queue"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="text-[11px]">CLEAR</span>
          </button>
        </div>
      </div>

      {/* Queue Track List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-zinc-500 text-xs font-mono">
            <ListMusic className="w-8 h-8 mb-2 opacity-40" />
            <p>QUEUE IS EMPTY</p>
            <p className="text-[10px] text-zinc-600 mt-1">Play or add tracks from search or library</p>
          </div>
        ) : (
          queue.map((item, idx) => {
            const isPlayingThis = idx === currentIndex;
            return (
              <div
                key={item.queueId}
                className={`group flex items-center justify-between p-2 border transition-colors ${
                  isPlayingThis
                    ? 'bg-[#181c26] border-[#00f0ff] text-white shadow-[0_0_10px_rgba(0,240,255,0.15)]'
                    : 'bg-[#12141a] border-[#1f232d] hover:bg-[#161821] text-zinc-300'
                }`}
              >
                {/* Left: Index & Play */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-5 text-center text-[11px] font-mono text-zinc-500 shrink-0">
                    {isPlayingThis ? (
                      <span className="text-[#00f0ff] font-bold">▶</span>
                    ) : (
                      idx + 1
                    )}
                  </div>

                  <img
                    src={item.track.thumbnail || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=50&h=50&fit=crop'}
                    alt=""
                    className="w-8 h-8 object-cover border border-[#2b303d] shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    <h5
                      onClick={() => playTrack(item.track)}
                      className={`text-xs font-semibold truncate cursor-pointer hover:underline ${
                        isPlayingThis ? 'text-[#00f0ff]' : 'text-zinc-100'
                      }`}
                    >
                      {item.track.title}
                    </h5>
                    <p className="text-[10px] text-zinc-400 truncate">{item.track.artist}</p>
                  </div>
                </div>

                {/* Right: Duration & Reorder / Delete */}
                <div className="flex items-center gap-1.5 shrink-0 ml-2">
                  <span className="text-[10px] font-mono text-zinc-400">
                    {formatDuration(item.track.duration)}
                  </span>

                  {/* Reorder Buttons */}
                  <div className="flex items-center opacity-60 group-hover:opacity-100">
                    <button
                      onClick={() => reorderQueue(idx, Math.max(0, idx - 1))}
                      disabled={idx === 0}
                      className="p-1 hover:text-[#00f0ff] disabled:opacity-20 text-zinc-400"
                      title="Move Up"
                      aria-label="Move track up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => reorderQueue(idx, Math.min(queue.length - 1, idx + 1))}
                      disabled={idx === queue.length - 1}
                      className="p-1 hover:text-[#00f0ff] disabled:opacity-20 text-zinc-400"
                      title="Move Down"
                      aria-label="Move track down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => removeFromQueue(item.queueId)}
                      className="p-1 hover:text-red-400 text-zinc-400 transition-colors ml-1"
                      title="Remove from queue"
                      aria-label="Remove from queue"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
