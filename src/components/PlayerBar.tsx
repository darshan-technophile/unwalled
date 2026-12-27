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
  Music,
  Download,
  Moon,
  PictureInPicture2,
} from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { audioEngine, isEmbedActive } from '../services/audioEngine';
import { isLocalTrack, isTauri, setMiniWindow as setMiniWindowNative, videoIdOf } from '../services/platform';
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
  const playbackError = usePlayerStore((s) => s.playbackError);
  const currentIndex = usePlayerStore((s) => s.currentIndex);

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

  const miniPlayerMode = useSettingsStore((s) => s.miniPlayerMode);
  const setMiniPlayerMode = useSettingsStore((s) => s.setMiniPlayerMode);
  const miniWindow = useSettingsStore((s) => s.miniWindow);
  const setMiniWindow = useSettingsStore((s) => s.setMiniWindow);
  const sleepEndsAt = usePlayerStore((s) => s.sleepEndsAt);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const embedActive = isEmbedActive(currentTrack);

  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [sleepNow, setSleepNow] = useState(() => Date.now());
  const [hoverSeekTime, setHoverSeekTime] = useState<number | null>(null);
  const [hoverSeekPos, setHoverSeekPos] = useState<number>(0);
  const progressBarRef = useRef<HTMLDivElement>(null);

  // One playback path: every track goes through the audio engine, so the
  // equalizer and visualizer work on streamed and offline tracks alike.
  useEffect(() => {
    audioEngine.init();
    (window as any).__unwalledAudioEngine = audioEngine;
  }, []);

  // The key includes mini player mode, so flipping it re-routes the
  // current track through the engine (daemon <-> embed) in place.
  const lastPlayedKey = useRef<string>('');
  useEffect(() => {
    if (!currentTrack) return;
    const key = `${currentIndex}:${currentTrack.id}:${currentTrack.source}:${miniPlayerMode}`;
    if (key !== lastPlayedKey.current && usePlayerStore.getState().isPlaying) {
      lastPlayedKey.current = key;
      audioEngine.playTrack(currentTrack);
    }
  }, [currentTrack, currentIndex, miniPlayerMode]);

  useEffect(() => {
    if (!currentTrack) return;
    if (isPlaying) {
      const key = `${currentIndex}:${currentTrack.id}:${currentTrack.source}:${miniPlayerMode}`;
      if (key !== lastPlayedKey.current) {
        lastPlayedKey.current = key;
        audioEngine.playTrack(currentTrack);
      } else {
        audioEngine.resume();
      }
    } else {
      audioEngine.pause();
    }
  }, [isPlaying, currentTrack, currentIndex, miniPlayerMode]);

  // Sleep countdown display; the engine enforces the actual pause.
  useEffect(() => {
    if (sleepEndsAt === null) return;
    setSleepNow(Date.now());
    const tick = setInterval(() => setSleepNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [sleepEndsAt]);

  const sleepRemaining =
    sleepEndsAt === null ? null : Math.max(0, Math.ceil((sleepEndsAt - sleepNow) / 1000));

  const toggleMiniWindow = async () => {
    const next = !miniWindow;
    if (!isTauri()) {
      toast.error('mini window needs the desktop app');
      return;
    }
    try {
      await setMiniWindowNative(next);
      setMiniWindow(next);
    } catch (err: any) {
      toast.error(`mini window failed: ${err?.message || err}`);
    }
  };

  useEffect(() => {
    audioEngine.setVolume(volume, isMuted);
  }, [volume, isMuted]);

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
    const newSeconds = calculateTimeFromProgress(percentage, duration);
    seek(newSeconds);
    audioEngine.seek(newSeconds);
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
    if (embedActive) {
      return <span className="chip hidden shrink-0 sm:inline-flex">mini player</span>;
    }
    if (miniPlayerMode && isLocalTrack(currentTrack)) {
      // The embed cannot play files; downloaded tracks stay on mpv.
      return (
        <span className="chip chip-outline hidden shrink-0 sm:inline-flex" title="downloaded file — mini player cannot play local files, so this one stays on the normal player">
          offline copy
        </span>
      );
    }
    if (currentTrack.source !== 'local') return null;
    return <span className="chip chip-outline hidden shrink-0 sm:inline-flex">offline</span>;
  };

  return (
    <footer className="relative z-30 shrink-0 border-t hairline bg-paper-2 text-ink select-none">
      {/* progress scrubber, full width on the top edge */}
      <div
        ref={progressBarRef}
        onClick={handleSeekClick}
        onMouseMove={handleSeekMouseMove}
        onMouseLeave={handleSeekMouseLeave}
        className="group relative h-4 w-full cursor-pointer select-none"
        role="slider"
        aria-label="audio progress scrubber"
        aria-valuenow={currentTime}
        aria-valuemin={0}
        aria-valuemax={duration || 100}
      >
        <div className="progress-track absolute inset-x-0 top-1/2 h-1 -translate-y-1/2">
          <div
            className="progress-fill relative h-full w-full origin-left transition-transform duration-200 ease-linear"
            style={{ transform: `scaleX(${currentProgress / 100})` }}
          >
            <div className="absolute top-1/2 right-0 h-3 w-3 -translate-y-1/2 translate-x-1/2 rounded-pill bg-accent opacity-0 transition-opacity group-hover:opacity-100" style={{ transform: `translate(50%, -50%) scaleX(${currentProgress > 0 ? 100 / currentProgress : 1})` }}></div>
          </div>
        </div>

        {/* hover timestamp tooltip */}
        {hoverSeekTime !== null && (
          <div
            className="panel-raised time pointer-events-none absolute -top-6 -translate-x-1/2 px-2 py-0.5 whitespace-nowrap"
            style={{ left: `${hoverSeekPos}px` }}
          >
            {formatDuration(hoverSeekTime)}
          </div>
        )}
      </div>

      {playbackError && currentTrack && (
        <div
          role="alert"
          className="mx-2 mb-1 flex flex-wrap items-center gap-2 rounded-card bg-accent-soft px-3 py-2 text-sm text-ink sm:mx-4"
        >
          <span className="min-w-0 flex-1">{playbackError}</span>
          <button
            className="btn h-9 shrink-0"
            onClick={() => {
              lastPlayedKey.current = '';
              usePlayerStore.getState().resume();
              audioEngine.playTrack(currentTrack);
              lastPlayedKey.current = `${currentIndex}:${currentTrack.id}:${currentTrack.source}:${miniPlayerMode}`;
            }}
          >
            try again
          </button>
          {!miniPlayerMode && !isLocalTrack(currentTrack) && videoIdOf(currentTrack) && (
            <button
              className="btn h-9 shrink-0"
              onClick={() => {
                setMiniPlayerMode(true);
                usePlayerStore.getState().setPlaybackError(null);
                usePlayerStore.getState().resume();
              }}
            >
              try mini player
            </button>
          )}
          <button className="btn btn-quiet h-9 shrink-0" onClick={nextTrack}>
            skip
          </button>
        </div>
      )}

      {/* main controls row */}
      <div className="flex items-center gap-1 px-2 pb-2 sm:gap-2 sm:px-4 sm:pb-3">
        {/* left: track information */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 md:w-1/4 md:flex-none">
          {currentTrack ? (
            <>
              <div className="thumb relative h-11 w-11 sm:h-10 sm:w-10">
                <Music className="h-5 w-5" aria-hidden="true" />
                {currentTrack.thumbnail && (
                  <img
                    src={currentTrack.thumbnail}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}
                {isBuffering && (
                  <div className="absolute inset-0 flex items-center justify-center bg-ink/40">
                    <span className="h-4 w-4 animate-spin rounded-pill border-2 border-accent border-t-transparent"></span>
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h4
                    className="truncate font-display text-sm font-medium text-ink"
                    title={currentTrack.title}
                  >
                    {currentTrack.title}
                  </h4>
                  {getSourceBadge()}
                </div>
                <p className="truncate text-xs text-muted" title={currentTrack.artist}>
                  {currentTrack.artist}
                </p>
                <div className="mt-0.5 hidden items-center gap-2 lg:flex">
                  <span className="meta">{currentTrack.source === 'local' ? 'offline copy' : currentTrack.bitrate || 'youtube audio'}</span>
                  {isPlaying && (
                    <span className="flex h-2.5 items-end gap-0.5" aria-hidden="true">
                      <span className="h-2 w-0.5 animate-pulse rounded-pill bg-accent"></span>
                      <span className="h-1 w-0.5 animate-pulse rounded-pill bg-accent delay-100"></span>
                      <span className="h-2.5 w-0.5 animate-pulse rounded-pill bg-accent delay-200"></span>
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => {
                  toggleFavorite(currentTrack);
                  toast.success(isFavorite ? 'removed from favorites' : 'added to favorites');
                }}
                className="icon-btn hidden shrink-0 sm:inline-flex"
                data-active={isFavorite}
                aria-label={isFavorite ? 'unlike track' : 'like track'}
                title={isFavorite ? 'favorited' : 'add to favorites'}
              >
                <Heart className={`h-5 w-5 ${isFavorite ? 'fill-current' : ''}`} />
              </button>
            </>
          ) : (
            <>
              <div className="thumb h-11 w-11 sm:h-10 sm:w-10">
                <Music className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="truncate text-sm text-muted">no track</span>
            </>
          )}
        </div>

        {/* centre: playback controls */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            onClick={toggleShuffle}
            className="icon-btn hidden sm:inline-flex"
            data-active={isShuffled}
            title={isShuffled ? 'shuffle on' : 'shuffle off'}
            aria-label="toggle shuffle"
          >
            <Shuffle className="h-4 w-4" />
          </button>

          <button
            onClick={prevTrack}
            className="icon-btn h-11 w-11 sm:h-10 sm:w-10"
            title="previous track"
            aria-label="previous track"
          >
            <SkipBack className="h-5 w-5" />
          </button>

          <button
            onClick={togglePlay}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-accent text-accent-ink transition-[background-color,transform] duration-150 hover:bg-accent-deep active:scale-95 sm:h-10 sm:w-10"
            title={isPlaying ? 'pause' : 'play'}
            aria-label={isPlaying ? 'pause audio' : 'play audio'}
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </button>

          <button
            onClick={nextTrack}
            className="icon-btn h-11 w-11 sm:h-10 sm:w-10"
            title="next track"
            aria-label="next track"
          >
            <SkipForward className="h-5 w-5" />
          </button>

          <button
            onClick={toggleRepeat}
            className="icon-btn relative hidden sm:inline-flex"
            data-active={repeatMode !== 'off'}
            title={`repeat: ${repeatMode}`}
            aria-label="toggle repeat"
          >
            <Repeat className="h-4 w-4" />
            {repeatMode === 'one' && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-pill bg-accent font-display text-xs font-medium text-accent-ink">
                1
              </span>
            )}
          </button>
        </div>

        {/* right: time, volume and tools */}
        <div className="flex shrink-0 items-center justify-end gap-0.5 sm:gap-1">
          <div className="time mr-1 hidden shrink-0 md:block">
            <span className="text-ink-2">{formatDuration(currentTime)}</span>
            <span className="mx-1">/</span>
            <span>{formatDuration(duration)}</span>
          </div>

          <div className="hidden items-center gap-1 lg:flex">
            <button
              onClick={toggleMute}
              className="icon-btn"
              aria-label={isMuted ? 'unmute' : 'mute'}
              title={isMuted ? 'unmute' : 'mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : volume < 0.5 ? (
                <Volume1 className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-20 cursor-pointer"
              aria-label="volume slider"
            />
          </div>

          {currentTrack && (
            <button
              onClick={() => {
                startDownload(currentTrack);
                toast.info(`downloading "${currentTrack.title}"`);
              }}
              disabled={embedActive}
              className="icon-btn hidden sm:inline-flex"
              title={
                embedActive
                  ? 'downloads need the normal player — turn off mini player to download'
                  : 'download current track'
              }
              aria-label="download current track"
            >
              <Download className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={toggleEqualizerOpen}
            className="icon-btn hidden sm:inline-flex"
            title="equalizer"
            aria-label="equalizer"
          >
            <Sliders className="h-4 w-4" />
          </button>

          <button
            onClick={toggleLyricsOpen}
            className="icon-btn hidden sm:inline-flex"
            title="lyrics"
            aria-label="lyrics"
          >
            <Music2 className="h-4 w-4" />
          </button>

          {/* sleep timer */}
          <div className="relative shrink-0">
            <button
              onClick={() => setSleepMenuOpen((open) => !open)}
              className={`icon-btn ${sleepRemaining !== null ? 'icon-btn-wide' : ''}`}
              data-active={sleepRemaining !== null}
              title={
                sleepRemaining !== null
                  ? `sleep timer: pausing in ${formatDuration(sleepRemaining)}`
                  : 'sleep timer'
              }
              aria-label="sleep timer"
              aria-expanded={sleepMenuOpen}
            >
              <Moon className="h-4 w-4" />
              {sleepRemaining !== null && (
                <span className="time text-ink">{formatDuration(sleepRemaining)}</span>
              )}
            </button>
            {sleepMenuOpen && (
              <div
                className="panel-raised absolute right-0 bottom-full z-40 mb-2 w-44 p-2"
                role="menu"
                aria-label="sleep timer presets"
              >
                <p className="label px-2 pt-1">pause playback in</p>
                {[15, 30, 45, 60].map((minutes) => (
                  <button
                    key={minutes}
                    role="menuitem"
                    className="nav-item"
                    onClick={() => {
                      setSleepTimer(minutes);
                      setSleepMenuOpen(false);
                      toast.info(`sleep timer set — pausing in ${minutes} min`);
                    }}
                  >
                    {minutes} min
                  </button>
                ))}
                <button
                  role="menuitem"
                  className="nav-item"
                  disabled={sleepEndsAt === null}
                  onClick={() => {
                    setSleepTimer(null);
                    setSleepMenuOpen(false);
                    toast.info('sleep timer off');
                  }}
                >
                  off
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => void toggleMiniWindow()}
            className="icon-btn shrink-0"
            data-active={miniWindow}
            title={miniWindow ? 'restore window' : 'mini window (always on top)'}
            aria-label={miniWindow ? 'restore window' : 'mini window'}
          >
            <PictureInPicture2 className="h-4 w-4" />
          </button>

          <button
            onClick={toggleQueueOpen}
            className="icon-btn relative h-11 w-11 sm:h-10 sm:w-10"
            data-active={isQueueOpen}
            title="toggle queue"
            aria-label="toggle queue"
          >
            <ListMusic className="h-5 w-5" />
            {queue.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-pill bg-accent px-0.5 font-display text-xs font-medium text-accent-ink">
                {queue.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </footer>
  );
};
