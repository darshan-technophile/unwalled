import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Volume2,
  VolumeX,
  Volume1,
  Heart,
  ListMusic,
  Sliders,
  Music2,
  Download,
  Maximize2,
} from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { audioEngine } from '../services/audioEngine';
import { youtubePlayer } from '../services/youtubePlayer';
import { formatDuration, calculateProgress, calculateTimeFromProgress } from '../utils/audioMath';
import { toast } from 'sonner';

export const PlayerBar: React.FC = () => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const isShuffled = usePlayerStore((s) => s.isShuffled);
  const queue = usePlayerStore((s) => s.queue);
  const isBuffering = usePlayerStore((s) => s.isBuffering);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleRepeat = usePlayerStore((s) => s.toggleRepeat);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const seek = usePlayerStore((s) => s.seek);

  const isQueueOpen = usePlayerStore((s) => s.isQueueOpen);
  const toggleQueueOpen = usePlayerStore((s) => s.toggleQueueOpen);
  const toggleLyricsOpen = usePlayerStore((s) => s.toggleLyricsOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);

  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const isFavorite = useLibraryStore((s) => (currentTrack ? s.isFavorite(currentTrack.id) : false));
  const startDownload = useLibraryStore((s) => s.startDownload);

  const [hoverSeekTime, setHoverSeekTime] = useState<number | null>(null);
  const [hoverSeekPos, setHoverSeekPos] = useState<number>(0);
  const progressBarRef = useRef<HTMLDivElement>(null);

  // Sync state with audioEngine
  useEffect(() => {
    audioEngine.init();
  }, []);

  // Initialize YouTube IFrame API
  useEffect(() => {
    youtubePlayer.init().catch(() => {});
  }, []);

  // Load YouTube video when currentTrack changes to a YouTube track
  useEffect(() => {
    if (currentTrack && currentTrack.source === 'youtube') {
      youtubePlayer.loadVideo(currentTrack.sourceId, isPlaying);
    } else if (currentTrack && currentTrack.source !== 'youtube') {
      // Pause YouTube if a non-YouTube track is selected
      if (youtubePlayer.isReady()) {
        youtubePlayer.pause();
      }
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (currentTrack && currentTrack.source !== 'youtube') {
      audioEngine.playTrack(currentTrack);
    }
  }, [currentTrack]);

  useEffect(() => {
    if (isPlaying) {
      if (currentTrack && currentTrack.source === 'youtube') {
        if (youtubePlayer.isReady()) {
          youtubePlayer.play();
        }
      } else {
        audioEngine.resume();
      }
    } else {
      if (currentTrack && currentTrack.source === 'youtube') {
        if (youtubePlayer.isReady()) {
          youtubePlayer.pause();
        }
      } else {
        audioEngine.pause();
      }
    }
  }, [isPlaying, currentTrack]);

  useEffect(() => {
    if (currentTrack && currentTrack.source === 'youtube') {
      if (youtubePlayer.isReady()) {
        youtubePlayer.setVolume(volume);
      }
    } else {
      audioEngine.setVolume(volume, isMuted);
    }
  }, [volume, isMuted, currentTrack]);

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
    const newSeconds = calculateTimeFromProgress(percentage, duration);
    seek(newSeconds);
    if (currentTrack && currentTrack.source === 'youtube') {
      if (youtubePlayer.isReady()) {
        youtubePlayer.seekTo(newSeconds);
      }
    } else {
      audioEngine.seek(newSeconds);
    }
  };

  const handleSeekMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const hoverX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(100, (hoverX / rect.width) * 100));
    setHoverSeekPos(hoverX);
    setHoverSeekTime(calculateTimeFromProgress(pct, duration));
  };

  const handleSeekMouseLeave = () => {
    setHoverSeekTime(null);
  };

  const currentProgress = calculateProgress(currentTime, duration);

  const getSourceBadge = () => {
    if (!currentTrack) return null;
    switch (currentTrack.source) {
      case 'youtube':
        return <span className="text-[9px] font-mono px-1 py-0.2 bg-red-950 text-red-400 border border-red-800">YT</span>;
      case 'soundcloud':
        return <span className="text-[9px] font-mono px-1 py-0.2 bg-orange-950 text-orange-400 border border-orange-800">SC</span>;
      case 'deezer':
        return <span className="text-[9px] font-mono px-1 py-0.2 bg-cyan-950 text-cyan-400 border border-cyan-800">DZ</span>;
      default:
        return <span className="text-[9px] font-mono px-1 py-0.2 bg-zinc-800 text-zinc-400">LOC</span>;
    }
  };

  return (
    <footer className="h-20 bg-[var(--muted)] text-[var(--foreground)] border-t-[var(--border-width)] border-[var(--border)] flex flex-col justify-between shrink-0 select-none relative z-30 font-sans">
      {/* Top Progress Bar (Scrubber) */}
      <div
        ref={progressBarRef}
        onClick={handleSeekClick}
        onMouseMove={handleSeekMouseMove}
        onMouseLeave={handleSeekMouseLeave}
        className="relative w-full h-3 bg-[var(--background)] cursor-pointer group select-none -mt-1 border-b-[var(--border-width)] border-[var(--border)]"
        role="slider"
        aria-label="Audio progress scrubber"
        aria-valuenow={currentTime}
        aria-valuemin={0}
        aria-valuemax={duration || 100}
      >
        {/* Buffered / Background */}
        <div className="absolute inset-x-0 top-0 h-full bg-[var(--background)] transition-all"></div>

        {/* Current playback progress */}
        <div
          className="absolute left-0 top-0 h-full bg-[var(--accent-cyan)] border-r-[var(--border-width)] border-[var(--border)] transition-all"
          style={{ width: `${currentProgress}%` }}
        >
          {/* Thumb marker */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-4 bg-[var(--accent-yellow)] border border-[var(--border)] shadow-[1px_1px_0px_var(--border)] opacity-0 group-hover:opacity-100 transition-opacity"></div>
        </div>

        {/* Hover timestamp tooltip */}
        {hoverSeekTime !== null && (
          <div
            className="absolute -top-7 -translate-x-1/2 bg-[var(--muted)] border border-[var(--border)] text-[var(--foreground)] text-[10px] font-mono px-1.5 py-0.5 pointer-events-none shadow-[2px_2px_0px_var(--border)]"
            style={{ left: `${hoverSeekPos}px` }}
          >
            {formatDuration(hoverSeekTime)}
          </div>
        )}
      </div>

      {/* Main Controls Row */}
      <div className="flex items-center justify-between px-3 sm:px-4 pb-2 flex-1 gap-2">
        {/* Left: Track Information */}
        <div className="flex items-center gap-2.5 flex-1 min-w-0 md:w-1/4">
          {currentTrack ? (
            <>
              <div className="relative group shrink-0">
                <img
                  src={currentTrack.thumbnail || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=90&h=90&fit=crop'}
                  alt=""
                  className="w-10 h-10 object-cover border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)]"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=90&h=90&fit=crop';
                  }}
                />
                {isBuffering && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <span className="w-3.5 h-3.5 border-2 border-[var(--accent-cyan)] border-t-transparent animate-spin rounded-full"></span>
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-white truncate max-w-[110px] sm:max-w-[140px]" title={currentTrack.title}>
                    {currentTrack.title}
                  </h4>
                  {getSourceBadge()}
                </div>
                <p className="text-[10px] sm:text-[11px] text-zinc-400 truncate max-w-[110px] sm:max-w-[140px]" title={currentTrack.artist}>
                  {currentTrack.artist}
                </p>
                <div className="hidden sm:flex items-center gap-2 mt-0.5">
                  <span className="text-[9px] font-mono text-zinc-500">
                    {currentTrack.bitrate || '320kbps'}
                  </span>
                  {isPlaying && (
                    <span className="flex items-end gap-0.5 h-2">
                      <span className="w-0.5 bg-[#00f0ff] animate-pulse h-2"></span>
                      <span className="w-0.5 bg-[#00f0ff] animate-pulse h-1 delay-100"></span>
                      <span className="w-0.5 bg-[#00f0ff] animate-pulse h-2.5 delay-200"></span>
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => {
                  toggleFavorite(currentTrack);
                  toast.success(isFavorite ? 'Removed from favorites' : 'Added to favorites');
                }}
                className="p-1 hover:text-[#ffb703] transition-colors shrink-0"
                aria-label={isFavorite ? 'Unlike track' : 'Like track'}
                title={isFavorite ? 'Favorited' : 'Add to Favorites'}
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavorite ? 'fill-[#ffb703] text-[#ffb703]' : 'text-zinc-500 hover:text-white'
                  }`}
                />
              </button>
            </>
          ) : (
            <div className="text-xs text-zinc-500 font-mono flex items-center gap-2 truncate">
              <span className="w-2 h-2 bg-zinc-600 shrink-0"></span>
              <span className="truncate">NO TRACK</span>
            </div>
          )}
        </div>

        {/* Center: Playback Controls */}
        <div className="flex flex-col items-center shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              className={`p-1.5 transition-colors hidden sm:block ${
                isShuffled ? 'text-[#00f0ff] glow-cyan' : 'text-zinc-400 hover:text-white'
              }`}
              title={isShuffled ? 'Shuffle ON' : 'Shuffle OFF'}
              aria-label="Toggle shuffle"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            {/* Previous Track */}
            <button
              onClick={prevTrack}
              className="p-1.5 text-zinc-300 hover:text-[#00f0ff] transition-colors"
              title="Previous Track"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            {/* Main Play / Pause Button */}
            <button
              onClick={togglePlay}
              className="cyber-button-accent w-9 h-9 flex items-center justify-center shrink-0"
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-black" /> : <Play className="w-4 h-4 fill-black ml-0.5" />}
            </button>

            {/* Next Track */}
            <button
              onClick={nextTrack}
              className="p-1.5 text-zinc-300 hover:text-[#00f0ff] transition-colors"
              title="Next Track"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            {/* Repeat Mode */}
            <button
              onClick={toggleRepeat}
              className={`p-1.5 relative transition-colors hidden sm:block ${
                repeatMode !== 'off' ? 'text-[#00f0ff] glow-cyan' : 'text-zinc-400 hover:text-white'
              }`}
              title={`Repeat: ${repeatMode.toUpperCase()}`}
              aria-label="Toggle repeat"
            >
              <Repeat className="w-4 h-4" />
              {repeatMode === 'one' && (
                <span className="absolute -top-1 -right-1 text-[8px] font-mono font-bold bg-[#00f0ff] text-black px-0.5">
                  1
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Right: Time, Volume & Tools */}
        <div className="flex items-center justify-end gap-2 sm:gap-3 shrink-0">
          {/* Time Display */}
          <div className="hidden sm:block text-[11px] font-mono text-zinc-400 shrink-0">
            <span className="text-zinc-200">{formatDuration(currentTime)}</span>
            <span className="mx-1 text-zinc-600">/</span>
            <span>{formatDuration(duration)}</span>
          </div>

          {/* Volume Control */}
          <div className="hidden md:flex items-center gap-1.5 group">
            <button
              onClick={toggleMute}
              className="p-1 text-zinc-400 hover:text-white transition-colors"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-red-400" />
              ) : volume < 0.5 ? (
                <Volume1 className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-16 h-1 cursor-pointer accent-[#00f0ff]"
              aria-label="Volume slider"
            />
          </div>

          {/* Download Current Track */}
          {currentTrack && (
            <button
              onClick={() => {
                startDownload(currentTrack);
                toast.success(`Download started for "${currentTrack.title}"`);
              }}
              className="p-1.5 text-zinc-400 hover:text-[#00ff88] transition-colors"
              title="Download Current Track"
              aria-label="Download current track"
            >
              <Download className="w-4 h-4" />
            </button>
          )}

          {/* Equalizer Quick Toggle */}
          <button
            onClick={toggleEqualizerOpen}
            className="p-1.5 text-zinc-400 hover:text-[#00f0ff] transition-colors"
            title="Equalizer"
            aria-label="Equalizer"
          >
            <Sliders className="w-4 h-4" />
          </button>

          {/* Lyrics Quick Toggle */}
          <button
            onClick={toggleLyricsOpen}
            className="p-1.5 text-zinc-400 hover:text-[#ffb703] transition-colors"
            title="Lyrics"
            aria-label="Lyrics"
          >
            <Music2 className="w-4 h-4" />
          </button>

          {/* Queue Drawer Toggle */}
          <button
            onClick={toggleQueueOpen}
            className={`p-1.5 flex items-center gap-1 transition-colors ${
              isQueueOpen ? 'text-[#00f0ff] bg-[#181c26] border border-[#00f0ff]/40' : 'text-zinc-400 hover:text-white'
            }`}
            title="Toggle Queue"
            aria-label="Toggle Queue"
          >
            <ListMusic className="w-4 h-4" />
            {queue.length > 0 && (
              <span className="text-[10px] font-mono font-bold bg-[#00f0ff] text-black px-1">
                {queue.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </footer>
  );
};
