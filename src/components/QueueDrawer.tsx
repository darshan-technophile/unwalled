import React from 'react';
import { X, Trash2, Shuffle, ArrowUp, ArrowDown, Play, ListMusic, Music } from 'lucide-react';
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
      className="fixed inset-0 z-40 flex flex-col bg-paper text-ink sm:inset-y-0 sm:left-auto sm:right-0 sm:w-96 sm:border-l hairline sm:shadow-[var(--shadow-card)]"
      aria-label="playback queue"
    >
      {/* header */}
      <div className="flex items-center justify-between gap-3 border-b hairline p-4">
        <div className="flex min-w-0 items-center gap-2">
          <ListMusic className="h-5 w-5 shrink-0 text-accent" />
          <h3 className="font-display text-lg font-medium text-ink">queue</h3>
          <span className="chip">{queue.length}</span>
        </div>

        <button
          onClick={toggleQueueOpen}
          className="icon-btn shrink-0"
          aria-label="close queue"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* meta bar */}
      <div className="flex items-center justify-between gap-2 border-b hairline px-4 py-1.5">
        <span className="meta">
          total <span className="time">{formatDuration(totalDuration)}</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              toggleShuffle();
              toast.info('queue shuffled');
            }}
            className="btn btn-quiet"
            title="shuffle queue"
            aria-label="shuffle queue"
          >
            <Shuffle className="h-4 w-4" />
            <span>shuffle</span>
          </button>
          <button
            onClick={() => {
              clearQueue();
              toast.info('queue cleared');
            }}
            className="btn btn-quiet hover:text-error"
            title="clear queue"
            aria-label="clear queue"
          >
            <Trash2 className="h-4 w-4" />
            <span>clear</span>
          </button>
        </div>
      </div>

      {/* track list */}
      <div className="safe-bottom min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {queue.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-1 px-4 text-center">
            <ListMusic className="mb-1 h-8 w-8 text-muted" />
            <p className="text-sm text-muted">queue is empty</p>
            <p className="meta">play or add tracks from search or library</p>
          </div>
        ) : (
          queue.map((item, idx) => {
            const isPlayingThis = idx === currentIndex;
            return (
              <div key={item.queueId} className="track-row group" data-playing={isPlayingThis}>
                {/* index and track */}
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="w-5 shrink-0 text-center">
                    {isPlayingThis ? (
                      <Play className="mx-auto h-3.5 w-3.5 fill-current text-accent" />
                    ) : (
                      <span className="text-xs text-muted">{idx + 1}</span>
                    )}
                  </div>

                  <div className="thumb relative h-10 w-10">
                    <Music className="h-4 w-4" aria-hidden="true" />
                    {item.track.thumbnail && (
                      <img
                        src={item.track.thumbnail}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      onClick={() => playTrack(item.track)}
                      className={`cursor-pointer truncate text-sm font-medium hover:underline ${
                        isPlayingThis ? 'text-accent' : 'text-ink'
                      }`}
                    >
                      {item.track.title}
                    </p>
                    <p className="meta truncate">{item.track.artist}</p>
                  </div>
                </div>

                {/* duration and row actions */}
                <div className="ml-1 flex shrink-0 items-center">
                  <span className="time mr-1">{formatDuration(item.track.duration)}</span>

                  <button
                    onClick={() => reorderQueue(idx, Math.max(0, idx - 1))}
                    disabled={idx === 0}
                    className="flex h-9 w-9 items-center justify-center rounded-pill text-muted transition-colors hover:bg-paper-2 hover:text-ink disabled:opacity-30"
                    title="move up"
                    aria-label="move track up"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => reorderQueue(idx, Math.min(queue.length - 1, idx + 1))}
                    disabled={idx === queue.length - 1}
                    className="flex h-9 w-9 items-center justify-center rounded-pill text-muted transition-colors hover:bg-paper-2 hover:text-ink disabled:opacity-30"
                    title="move down"
                    aria-label="move track down"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => removeFromQueue(item.queueId)}
                    className="flex h-9 w-9 items-center justify-center rounded-pill text-muted transition-colors hover:bg-paper-2 hover:text-error"
                    title="remove from queue"
                    aria-label="remove from queue"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
