import React, { useEffect, useRef, useState } from 'react';
import { youtubePlayer } from '../services/youtubePlayer';
import { Play, Music2 } from 'lucide-react';

interface YouTubePlayerProps {
  videoId: string | null;
  autoplay: boolean;
  onStateChange?: (state: number) => void;
}

const PLAYER_ID = 'nuclear-youtube-player';

export const YouTubePlayer: React.FC<YouTubePlayerProps> = ({
  videoId,
  autoplay,
  onStateChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [apiLoaded, setApiLoaded] = useState(false);
  const [playerCreated, setPlayerCreated] = useState(false);

  useEffect(() => {
    youtubePlayer.onStateChange((state) => {
      onStateChange?.(state);
    });

    youtubePlayer.init().then(() => setApiLoaded(true));

    return () => {
      // Keep player alive across view changes
    };
  }, []);

  // Create the player once the container div exists and API is loaded
  useEffect(() => {
    if (!apiLoaded || !containerRef.current || playerCreated) return;
    const el = containerRef.current;
    el.id = PLAYER_ID;
    youtubePlayer.create(PLAYER_ID, videoId, autoplay);
    setPlayerCreated(true);
  }, [apiLoaded, playerCreated, videoId, autoplay]);

  // React to videoId changes
  useEffect(() => {
    if (!videoId || !playerCreated) return;
    youtubePlayer.loadVideo(videoId, autoplay);
  }, [videoId, autoplay, playerCreated]);

  return (
    <div className="p-2 border-t-[var(--border-width)] border-[var(--border)] bg-[var(--background)] flex flex-col">
      <div className="flex items-center justify-between px-2 py-1 mb-1">
        <span className="text-[10px] font-mono tracking-wider opacity-60 font-bold uppercase">
          YouTube Player
        </span>
      </div>
      {videoId ? (
        <div
          ref={containerRef}
          className="aspect-video w-full bg-black border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden shadow-[2px_2px_0px_var(--border)]"
        />
      ) : (
        <div
          ref={containerRef}
          className="aspect-video w-full bg-[var(--muted)] border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] flex flex-col items-center justify-center shadow-[2px_2px_0px_var(--border)]"
        >
          <div className="w-12 h-12 bg-black/40 rounded-full flex items-center justify-center mb-3">
            <Play className="w-6 h-6 text-white ml-0.5" />
          </div>
          <Music2 className="w-6 h-6 text-zinc-500 mb-2" />
          <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">
            SELECT A YOUTUBE TRACK
          </p>
        </div>
      )}
    </div>
  );
};
