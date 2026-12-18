/**
 * Audio engine: playback is Shellbeats (mpv) via its daemon socket.
 * EQ maps to mpv af filters; there is no analyser feed, so the
 * visualizer honestly shows nothing.
 */
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import {
  onShellbeatsEvent,
  sbPause,
  sbPlay,
  sbResume,
  sbSeek,
  sbSetEq,
  sbStatus,
  sbVolume,
} from './platform';
import type { Track } from '../types/nuclear';

class AudioEngine {
  private poll: ReturnType<typeof setInterval> | null = null;
  private position = 0;
  private hasTrack = false;
  private playToken = 0;
  private initialized = false;

  public init() {
    if (this.initialized) return;
    this.initialized = true;
    void onShellbeatsEvent((event) => {
      if (event?.event !== 'track-ended') return;
      this.hasTrack = false;
      const state = usePlayerStore.getState();
      if (state.repeatMode === 'one' && state.currentTrack) {
        void this.playTrack(state.currentTrack);
        return;
      }
      state.nextTrack();
    }).catch(() => {});
  }

  private startPolling() {
    if (this.poll) return;
    this.poll = setInterval(() => {
      void sbStatus()
        .then((st) => {
          const state = usePlayerStore.getState();
          if (!state.currentTrack) return;
          if (typeof st.position === 'number') {
            this.position = st.position;
            state.setCurrentTime(st.position);
          }
          if (st.duration && st.duration > 0) state.setDuration(st.duration);
          if ((st.position ?? 0) > 0 || (st.duration ?? 0) > 0) {
            state.setIsBuffering(false);
          }
          if (st.has_track === false && this.hasTrack) {
            this.hasTrack = false;
          }
        })
        .catch(() => {});
    }, 500);
  }

  public async playTrack(track: Track) {
    this.init();
    const token = ++this.playToken;
    const state = usePlayerStore.getState();
    state.setPlaybackError(null);
    state.setIsBuffering(true);
    useLibraryStore.getState().addToHistory(track);
    try {
      await sbPlay(track);
      if (token !== this.playToken) return;
      this.hasTrack = true;
      this.position = 0;
      const { volume, isMuted, eqBands } = usePlayerStore.getState();
      await sbVolume(volume, isMuted).catch(() => {});
      await sbSetEq([...eqBands]).catch(() => {});
      this.startPolling();
    } catch (err: any) {
      if (token !== this.playToken) return;
      const current = usePlayerStore.getState();
      current.setIsBuffering(false);
      current.setPlaybackError(
        `shellbeats could not play this track: ${err?.message || err}`,
      );
      current.pause();
    }
  }

  public pause() {
    void sbPause(true).catch(() => {});
  }

  public async resume() {
    this.init();
    const state = usePlayerStore.getState();
    if (!this.hasTrack && state.currentTrack) {
      await this.playTrack(state.currentTrack);
      return;
    }
    await sbResume().catch(() => {});
    this.startPolling();
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    this.position = Math.max(0, seconds);
    void sbSeek(Math.max(0, seconds), true).catch(() => {});
  }

  public setVolume(volume: number, isMuted: boolean) {
    void sbVolume(volume, isMuted).catch(() => {});
  }

  public updateEqGains(gains: [number, number, number, number, number]) {
    void sbSetEq([...gains]).catch(() => {});
  }

  public getCurrentTime(): number {
    return this.position;
  }

  /** No analyser feed from mpv; zeros, never faked. */
  public getVisualizerData(): Uint8Array {
    return new Uint8Array(64);
  }
}

export const audioEngine = new AudioEngine();
