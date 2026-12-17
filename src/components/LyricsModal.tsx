import React, { useEffect, useRef, useState } from 'react';
import { X, Music2, RefreshCw } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { audioEngine } from '../services/audioEngine';

interface SyncedLine {
  time: number;
  text: string;
}

function parseSynced(synced: string): SyncedLine[] {
  const lines: SyncedLine[] = [];
  for (const raw of synced.split('\n')) {
    const match = raw.match(/\[(\d+):(\d\d(?:\.\d+)?)\](.*)/);
    if (match) {
      lines.push({ time: parseInt(match[1], 10) * 60 + parseFloat(match[2]), text: match[3].trim() });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export const LyricsModal: React.FC = () => {
  const isLyricsOpen = usePlayerStore((s) => s.isLyricsOpen);
  const toggleLyricsOpen = usePlayerStore((s) => s.toggleLyricsOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const seek = usePlayerStore((s) => s.seek);

  const [lyricsText, setLyricsText] = useState<string>('');
  const [syncedLines, setSyncedLines] = useState<SyncedLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastScrolledIndex = useRef(-1);

  const trackId = currentTrack?.id;
  const trackTitle = currentTrack?.title;
  const trackArtist = currentTrack?.artist;
  const trackDuration = currentTrack?.duration;

  useEffect(() => {
    if (!isLyricsOpen || !trackId || !trackTitle) return;
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setFailed(false);
    setSyncedLines([]);
    setLyricsText('');
    lastScrolledIndex.current = -1;

    const params = new URLSearchParams({ title: trackTitle, artist: trackArtist || '' });
    if (trackDuration) params.set('duration', String(Math.round(trackDuration)));

    fetch(`/api/lyrics?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.detail || data?.error || `lyrics request failed (${res.status})`);
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const synced = data.syncedLyrics ? parseSynced(data.syncedLyrics) : [];
        setSyncedLines(synced);
        setLyricsText(data.plainLyrics || '');
        setNotFound(synced.length === 0 && !data.plainLyrics);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLyricsOpen, trackId, trackTitle, trackArtist, trackDuration, retryNonce]);

  const currentIndex = syncedLines.reduce(
    (acc, line, idx) => (currentTime >= line.time ? idx : acc),
    -1,
  );

  useEffect(() => {
    if (!isLyricsOpen || currentIndex < 0 || currentIndex === lastScrolledIndex.current) return;
    lastScrolledIndex.current = currentIndex;
    lineRefs.current[currentIndex]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [currentIndex, isLyricsOpen]);

  if (!isLyricsOpen) return null;

  const handleLineClick = (line: SyncedLine) => {
    seek(line.time);
    audioEngine.seek(line.time);
  };

  return (
    <div className="scrim" role="dialog" aria-label="lyrics">
      <div className="sheet max-w-2xl sm:h-[560px]">
        <div className="safe-bottom flex min-h-0 flex-1 flex-col p-5 sm:p-6">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b hairline pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Music2 className="h-5 w-5 shrink-0 text-accent" />
              <div className="min-w-0">
                <h3 className="font-display text-lg font-medium text-ink">lyrics</h3>
                {currentTrack && (
                  <p className="truncate text-sm text-muted">
                    {currentTrack.title} · {currentTrack.artist}
                  </p>
                )}
              </div>
            </div>
            <button onClick={toggleLyricsOpen} className="icon-btn shrink-0" aria-label="close lyrics">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2 py-6 text-center select-text sm:px-4">
            {loading ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-muted" role="status">
                <RefreshCw className="h-5 w-5 animate-spin text-accent" />
                <span className="text-sm">retrieving lyrics</span>
              </div>
            ) : !currentTrack ? (
              <div className="flex h-full items-center justify-center text-sm text-muted">
                play a track first, then its lyrics land here.
              </div>
            ) : failed ? (
              <div className="flex h-full flex-col items-center justify-center gap-3">
                <p className="text-sm text-muted">lyrics could not be retrieved just now.</p>
                <button className="btn h-11" onClick={() => setRetryNonce((n) => n + 1)}>
                  try again
                </button>
              </div>
            ) : notFound ? (
              <div className="flex h-full items-center justify-center px-4 text-sm text-muted">
                no lyrics found for this track on lrclib.
              </div>
            ) : syncedLines.length > 0 ? (
              <div className="space-y-1">
                {syncedLines.map((line, idx) => (
                  <button
                    key={`${line.time}-${idx}`}
                    ref={(el) => {
                      lineRefs.current[idx] = el;
                    }}
                    onClick={() => handleLineClick(line)}
                    aria-current={idx === currentIndex ? 'true' : undefined}
                    title="jump to this line"
                    className={`block w-full rounded-card px-3 py-1.5 text-base transition-colors duration-200 ${
                      idx === currentIndex ? 'font-medium text-accent' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {line.text || <Music2 className="mx-auto h-4 w-4" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mx-auto max-w-lg text-sm leading-relaxed whitespace-pre-line text-ink-2">
                {lyricsText}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t hairline pt-3">
            <span className="meta">source: lrclib</span>
            <span className="meta hidden sm:inline">
              {syncedLines.length > 0 ? 'tap a line to jump there' : 'plain lyrics'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
