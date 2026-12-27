import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { usePlayerStore } from '../store/usePlayerStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { audioEngine, isEmbedActive } from '../services/audioEngine';
import { videoIdOf } from '../services/platform';

/**
 * Mini player: a youtube embed drives playback instead of the daemon,
 * for tracks the stream resolver cannot get (or when DS just prefers
 * it). Talks to the iframe with the YT postMessage protocol directly —
 * no external API script to load inside the webview. PlayerBar stays
 * the control surface; this panel is only the video + a way out.
 *
 * Unverified on real Tauri/WebKitGTK: iframe playback, autoplay policy
 * and postMessage delivery there need a hardware check.
 */

const YT_ORIGIN = 'https://www.youtube.com';

function command(iframe: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    YT_ORIGIN,
  );
}

export const EmbedPlayer: React.FC = () => {
  const miniPlayerMode = useSettingsStore((s) => s.miniPlayerMode);
  const setMiniPlayerMode = useSettingsStore((s) => s.setMiniPlayerMode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const loadedIdRef = useRef<string>('');
  const readyRef = useRef(false);
  const [visible, setVisible] = useState(true);
  const [src, setSrc] = useState<string | null>(null);

  const active = miniPlayerMode && isEmbedActive(currentTrack);
  const videoId = active && currentTrack ? videoIdOf(currentTrack) : '';

  // Load (or cue) the current video. First load sets the iframe src;
  // later track changes reuse the player via loadVideoById.
  useEffect(() => {
    if (!active || !videoId) return;
    if (loadedIdRef.current === videoId) return;
    const startAt = Math.floor(usePlayerStore.getState().currentTime);
    loadedIdRef.current = videoId;
    if (!readyRef.current) {
      setSrc(
        `${YT_ORIGIN}/embed/${videoId}?enablejsapi=1&autoplay=1&playsinline=1&rel=0` +
          (startAt > 1 ? `&start=${startAt}` : ''),
      );
    } else {
      command(iframeRef.current, 'loadVideoById', [videoId, startAt]);
    }
    if (!usePlayerStore.getState().isPlaying) {
      // loadVideoById autoplays; honour a paused store.
      window.setTimeout(() => command(iframeRef.current, 'pauseVideo'), 600);
    }
  }, [active, videoId]);

  // Leaving embed mode (or landing on a local track): stop the video
  // so it cannot keep playing under the daemon.
  useEffect(() => {
    if (active) return;
    command(iframeRef.current, 'pauseVideo');
    loadedIdRef.current = '';
    readyRef.current = false;
    setSrc(null);
  }, [active]);

  // Register the command surface the engine routes seek/volume/load to.
  useEffect(() => {
    if (!active) return;
    audioEngine.registerEmbed({
      load: (id, startSeconds) => {
        if (!id) return;
        if (loadedIdRef.current === id && startSeconds <= 1) {
          command(iframeRef.current, 'seekTo', [0, true]);
          command(iframeRef.current, 'playVideo');
          return;
        }
        if (loadedIdRef.current === id) return; // effect above owns it
        loadedIdRef.current = id;
        if (readyRef.current) {
          command(iframeRef.current, 'loadVideoById', [id, Math.floor(startSeconds)]);
        } else {
          setSrc(
            `${YT_ORIGIN}/embed/${id}?enablejsapi=1&autoplay=1&playsinline=1&rel=0` +
              (startSeconds > 1 ? `&start=${Math.floor(startSeconds)}` : ''),
          );
        }
      },
      play: () => command(iframeRef.current, 'playVideo'),
      pause: () => command(iframeRef.current, 'pauseVideo'),
      seek: (seconds) => command(iframeRef.current, 'seekTo', [seconds, true]),
      setVolume: (vol, muted) => {
        command(iframeRef.current, 'setVolume', [Math.round(vol * 100)]);
        command(iframeRef.current, muted ? 'mute' : 'unMute');
      },
    });
    return () => audioEngine.registerEmbed(null);
  }, [active]);

  // Play/pause and volume follow the store (PlayerBar, sleep timer,
  // media keys all write there first).
  useEffect(() => {
    if (!active || !readyRef.current) return;
    command(iframeRef.current, isPlaying ? 'playVideo' : 'pauseVideo');
  }, [active, isPlaying]);

  useEffect(() => {
    if (!active || !readyRef.current) return;
    command(iframeRef.current, 'setVolume', [Math.round(volume * 100)]);
    command(iframeRef.current, isMuted ? 'mute' : 'unMute');
  }, [active, volume, isMuted]);

  // Player events: time, duration, state, errors.
  useEffect(() => {
    if (!active) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YT_ORIGIN) return;
      let data: any;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      const store = usePlayerStore.getState();

      if (data.event === 'onReady') {
        readyRef.current = true;
        const { volume: vol, isMuted: muted, isPlaying: playing } = store;
        command(iframeRef.current, 'setVolume', [Math.round(vol * 100)]);
        command(iframeRef.current, muted ? 'mute' : 'unMute');
        if (!playing) command(iframeRef.current, 'pauseVideo');
        return;
      }

      if (data.event === 'infoDelivery' && data.info) {
        const info = data.info;
        if (typeof info.currentTime === 'number') {
          store.setCurrentTime(info.currentTime);
          audioEngine.checkSponsorSegment(info.currentTime, (seconds) =>
            command(iframeRef.current, 'seekTo', [seconds, true]),
          );
        }
        if (typeof info.duration === 'number' && info.duration > 0) {
          store.setDuration(info.duration);
        }
        if (info.playerState === 1) store.setIsBuffering(false);
        // Playing events never flip the store: a user pause is still
        // in flight when they arrive, and the store is the truth.
        return;
      }

      if (data.event === 'onStateChange') {
        // 0 ended, 1 playing, 2 paused, 3 buffering
        if (data.info === 0) {
          audioEngine.handleTrackEnded();
        } else if (data.info === 1) {
          store.setIsBuffering(false);
        } else if (data.info === 2) {
          // Paused inside the iframe itself; reflect it in the bar.
          if (store.isPlaying) store.pause();
        } else if (data.info === 3) {
          store.setIsBuffering(true);
        }
        return;
      }

      if (data.event === 'onError') {
        store.setIsBuffering(false);
        store.pause();
        toast.error(
          `even the mini player got told no. (embed error ${data.info ?? 'unknown'})`,
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active]);

  if (!active || !currentTrack) return null;

  return (
    <div
      className="embed-player panel-raised fixed right-4 bottom-24 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden"
      role="region"
      aria-label="mini player"
    >
      <div className="flex items-center gap-1 px-3 py-1.5">
        <span className="min-w-0 flex-1 truncate text-xs text-muted">
          mini player · {currentTrack.title}
        </span>
        <button
          className="icon-btn h-8 w-8 min-w-8"
          onClick={() => setVisible((v) => !v)}
          title={visible ? 'hide video, keep playing' : 'show video'}
          aria-label={visible ? 'hide mini player video' : 'show mini player video'}
        >
          {visible ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
        <button
          className="icon-btn h-8 w-8 min-w-8"
          onClick={() => setMiniPlayerMode(false)}
          title="back to the normal player"
          aria-label="turn off mini player"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className={visible ? 'aspect-video w-full' : 'h-0 w-full overflow-hidden'}>
        {src && (
          <iframe
            ref={iframeRef}
            src={src}
            title={`youtube mini player: ${currentTrack.title}`}
            className="h-full w-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              // Ask the player to start sending state/time events.
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening', id: 'unwalled-embed' }),
                YT_ORIGIN,
              );
            }}
          />
        )}
      </div>
    </div>
  );
};
