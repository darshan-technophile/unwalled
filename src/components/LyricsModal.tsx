import React, { useEffect, useState } from 'react';
import { X, Music2, RefreshCw } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';

export const LyricsModal: React.FC = () => {
  const isLyricsOpen = usePlayerStore((s) => s.isLyricsOpen);
  const toggleLyricsOpen = usePlayerStore((s) => s.toggleLyricsOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTime = usePlayerStore((s) => s.currentTime);

  const [lyricsText, setLyricsText] = useState<string>('');
  const [syncedLines, setSyncedLines] = useState<{ time: number; text: string }[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isLyricsOpen || !currentTrack) return;

    let isMounted = true;
    setLoading(true);

    fetch(`/api/lyrics?title=${encodeURIComponent(currentTrack.title)}&artist=${encodeURIComponent(currentTrack.artist)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        setLyricsText(data.plainLyrics || 'No lyrics available for this track.');

        if (data.syncedLyrics) {
          const lines: { time: number; text: string }[] = [];
          const regex = /\[(\d\d):(\d\d(?:\.\d+)?)\](.*)/;
          const rawLines = data.syncedLyrics.split('\n');

          for (const raw of rawLines) {
            const match = raw.match(regex);
            if (match) {
              const minutes = parseInt(match[1], 10);
              const seconds = parseFloat(match[2]);
              const time = minutes * 60 + seconds;
              lines.push({ time, text: match[3].trim() });
            }
          }
          setSyncedLines(lines);
        } else {
          setSyncedLines([]);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setLyricsText('Unable to retrieve lyrics at this moment.');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isLyricsOpen, currentTrack]);

  if (!isLyricsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-label="Lyrics"
    >
      <div className="bg-[#101217] border border-[#2b303d] w-full max-w-2xl h-[560px] flex flex-col p-6 shadow-[0_0_40px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#20242e] pb-4 shrink-0">
          <div className="flex items-center gap-3">
            <Music2 className="w-5 h-5 text-[#ffb703]" />
            <div>
              <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider">
                LYRICS STREAM
              </h3>
              {currentTrack && (
                <p className="text-xs text-[#00f0ff] font-mono truncate">
                  {currentTrack.title} — {currentTrack.artist}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={toggleLyricsOpen}
            className="p-1 hover:text-[#00f0ff] text-zinc-400"
            aria-label="Close Lyrics"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-4 text-center font-mono select-text">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-full text-zinc-400 gap-2">
              <RefreshCw className="w-5 h-5 animate-spin text-[#00f0ff]" />
              <span className="text-xs">RETRIEVING LYRICS FROM SYNTH ARCHIVE...</span>
            </div>
          ) : !currentTrack ? (
            <div className="flex items-center justify-center h-full text-zinc-500 text-xs">
              NO ACTIVE AUDIO TRACK
            </div>
          ) : syncedLines.length > 0 ? (
            syncedLines.map((line, idx) => {
              const nextLine = syncedLines[idx + 1];
              const isCurrent =
                currentTime >= line.time && (!nextLine || currentTime < nextLine.time);

              return (
                <p
                  key={idx}
                  className={`text-base transition-all duration-200 ${
                    isCurrent
                      ? 'text-[#00f0ff] font-bold scale-105 glow-cyan'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {line.text || '♪'}
                </p>
              );
            })
          ) : (
            <div className="whitespace-pre-line text-sm text-zinc-300 leading-relaxed max-w-lg mx-auto">
              {lyricsText}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#20242e] pt-3 flex items-center justify-between text-[10px] font-mono text-zinc-500 shrink-0">
          <span>SOURCE: LRCLIB / NUCLEAR LYRICS ENGINE</span>
          <span>SYNCHRONIZED REALTIME RENDERING</span>
        </div>
      </div>
    </div>
  );
};
