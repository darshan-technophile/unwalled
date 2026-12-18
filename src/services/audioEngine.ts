/**
 * Audio engine: one HTML5 audio element for every track.
 *
 * YouTube tracks stream same-origin from /api/stream on the web (the
 * native `unwalled` protocol in the Tauri app), and downloaded tracks
 * play from an IndexedDB blob on the web or the saved file in the app,
 * so the Web Audio graph (5-band EQ, analyser) applies to everything.
 * crossOrigin is set so those protocol responses are CORS-clean for
 * the Web Audio graph instead of tainting it into silence; the native
 * protocol handlers must answer with Access-Control-Allow-Origin.
 */
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { downloadStore } from './downloadStore';
import { isTauri, localFileUrl, streamUrlFor, tauriStreamUrl } from './platform';
import type { Track } from '../types/nuclear';

class AudioEngine {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private isInitialized = false;
  private playToken = 0;
  private objectUrl: string | null = null;
  private currentSrcKey = '';

  public init() {
    if (this.audio) return;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';

    this.audio.addEventListener('timeupdate', () => {
      if (this.audio) usePlayerStore.getState().setCurrentTime(this.audio.currentTime);
    });
    this.audio.addEventListener('durationchange', () => {
      if (this.audio && Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        usePlayerStore.getState().setDuration(this.audio.duration);
      }
    });
    this.audio.addEventListener('waiting', () => {
      usePlayerStore.getState().setIsBuffering(true);
    });
    this.audio.addEventListener('playing', () => {
      usePlayerStore.getState().setIsBuffering(false);
      usePlayerStore.getState().setPlaybackError(null);
      this.ensureWebAudio();
    });
    this.audio.addEventListener('pause', () => {
      if (this.audio && !this.audio.ended) usePlayerStore.getState().pause();
    });
    this.audio.addEventListener('ended', () => {
      const state = usePlayerStore.getState();
      if (state.repeatMode === 'one' && this.audio) {
        this.audio.currentTime = 0;
        this.audio.play().catch(() => {});
        return;
      }
      state.nextTrack();
    });
    this.audio.addEventListener('error', () => {
      if (!this.audio?.src) return;
      const state = usePlayerStore.getState();
      if (!state.currentTrack) return;
      const mediaError = this.audio.error;
      const src = this.audio.src;
      state.setIsBuffering(false);
      state.pause();
      void this.describeStreamFailure(src, mediaError).then((detail) => {
        const current = usePlayerStore.getState();
        if (current.currentTrack) current.setPlaybackError(detail);
      });
    });
  }

  private ensureWebAudio() {
    if (this.isInitialized) {
      if (this.audioCtx?.state === 'suspended') this.audioCtx.resume().catch(() => {});
      return;
    }
    if (!this.audio) return;
    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return;
      this.audioCtx = new AudioCtxClass();
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      this.analyserNode = this.audioCtx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.8;

      const freqs = [60, 230, 910, 3600, 14000];
      const types: BiquadFilterType[] = ['lowshelf', 'peaking', 'peaking', 'peaking', 'highshelf'];
      const gains = usePlayerStore.getState().eqBands;
      let prevNode: AudioNode = this.sourceNode;
      this.eqFilters = freqs.map((freq, i) => {
        const filter = this.audioCtx!.createBiquadFilter();
        filter.type = types[i];
        filter.frequency.value = freq;
        filter.gain.value = gains[i] || 0;
        prevNode.connect(filter);
        prevNode = filter;
        return filter;
      });
      prevNode.connect(this.analyserNode);
      this.analyserNode.connect(this.audioCtx.destination);
      this.isInitialized = true;
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
    } catch (err) {
      console.warn('web audio unavailable:', err);
    }
  }

  public setVolume(volume: number, isMuted: boolean) {
    if (this.audio) this.audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
  }

  public seek(seconds: number) {
    if (!this.audio || !Number.isFinite(seconds)) return;
    const target = Math.max(0, seconds);
    const seekable = this.audio.seekable;
    const ranges: string[] = [];
    for (let i = 0; i < seekable.length; i++) {
      ranges.push(`${seekable.start(i).toFixed(1)}-${seekable.end(i).toFixed(1)}`);
    }
    console.info(
      `[unwalled seek] target=${target.toFixed(1)} duration=${this.audio.duration} seekable=[${ranges.join(',')}] readyState=${this.audio.readyState}`,
    );
    // Clamp into the seekable range when the element reports one;
    // setting currentTime outside it silently resets on WebKitGTK.
    let clamped = target;
    if (seekable.length > 0) {
      clamped = Math.min(target, seekable.end(seekable.length - 1));
    } else if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      clamped = Math.min(target, this.audio.duration);
    }
    this.audio.currentTime = clamped;
  }

  private async resolveSrc(track: Track): Promise<string> {
    if (isTauri()) {
      // A completed download plays from its file on disk, offline.
      const localPath =
        track.localPath ||
        useLibraryStore
          .getState()
          .downloads.find((d) => d.track.id === track.id && d.status === 'completed')
          ?.localPath;
      if (localPath) return localFileUrl(localPath);
      if (track.source === 'local') {
        throw new Error('offline copy missing');
      }
      return tauriStreamUrl(track);
    }
    // A completed download plays from IndexedDB, offline, EQ included.
    try {
      const stored = await downloadStore.get(`dl-${track.id}`);
      if (stored?.blob) {
        if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = URL.createObjectURL(stored.blob);
        return this.objectUrl;
      }
    } catch (err) {
      console.warn('offline copy lookup failed, streaming instead:', err);
    }
    if (track.source === 'local') {
      throw new Error('offline copy missing');
    }
    return streamUrlFor(track);
  }

  public async playTrack(track: Track) {
    this.init();
    if (!this.audio) return;
    const token = ++this.playToken;
    const state = usePlayerStore.getState();
    state.setPlaybackError(null);
    state.setIsBuffering(true);
    useLibraryStore.getState().addToHistory(track);

    let src: string;
    try {
      src = await this.resolveSrc(track);
    } catch {
      if (token !== this.playToken) return;
      state.setIsBuffering(false);
      state.setPlaybackError('the offline copy of this track is missing. download it again.');
      state.pause();
      return;
    }
    if (token !== this.playToken || !this.audio) return;

    this.currentSrcKey = `${track.id}:${src.startsWith('blob:') || src.includes('asset') ? 'offline' : 'stream'}`;
    this.audio.src = src;
    this.audio.currentTime = 0;
    const { volume, isMuted } = usePlayerStore.getState();
    this.audio.volume = isMuted ? 0 : volume;
    this.ensureWebAudio();
    try {
      await this.audio.play();
    } catch (err: any) {
      if (token !== this.playToken) return;
      if (err?.name === 'AbortError') return; // superseded by a newer play
      usePlayerStore.getState().setIsBuffering(false);
      if (err?.name === 'NotAllowedError') {
        usePlayerStore.getState().pause();
      } else {
        const detail = await this.describeStreamFailure(src, this.audio?.error ?? null);
        if (token !== this.playToken) return;
        usePlayerStore.getState().setPlaybackError(detail);
        usePlayerStore.getState().pause();
      }
    }
  }

  /**
   * Turn a media error into a banner that says what actually failed:
   * probe the stream URL with a 2-byte Range request and surface the
   * server's status/detail (resolver errors arrive as plain text).
   */
  private async describeStreamFailure(
    src: string,
    mediaError: MediaError | null,
  ): Promise<string> {
    const generic = 'this track could not be streamed. try again, or skip to the next track.';
    const codes: Record<number, string> = {
      1: 'playback aborted',
      2: 'network error',
      3: 'decode error (codec)',
      4: 'source not supported',
    };
    const mediaNote = mediaError
      ? `media error ${mediaError.code} (${codes[mediaError.code] || 'unknown'})`
      : '';
    if (!src || src.startsWith('blob:')) {
      return mediaNote ? `${generic} [${mediaNote}]` : generic;
    }
    try {
      const resp = await fetch(src, { headers: { Range: 'bytes=0-1' } });
      if (resp.ok || resp.status === 206) {
        return mediaNote
          ? `${generic} [stream server ok, ${mediaNote}]`
          : generic;
      }
      const detail = (await resp.text().catch(() => '')).trim().slice(0, 300);
      return `${generic} [${resp.status}${detail ? `: ${detail}` : ''}]`;
    } catch (err: any) {
      return `${generic} [stream unreachable: ${err?.message || err}${mediaNote ? `, ${mediaNote}` : ''}]`;
    }
  }

  public pause() {
    this.audio?.pause();
  }

  public async resume() {
    this.init();
    if (!this.audio) return;
    const state = usePlayerStore.getState();
    if (!this.audio.src && state.currentTrack) {
      await this.playTrack(state.currentTrack);
      return;
    }
    this.ensureWebAudio();
    try {
      await this.audio.play();
    } catch (err: any) {
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        state.setPlaybackError('playback could not resume. try again, or skip to the next track.');
        state.pause();
      }
    }
  }

  public updateEqGains(gains: [number, number, number, number, number]) {
    this.init();
    this.ensureWebAudio();
    gains.forEach((gain, i) => {
      const filter = this.eqFilters[i];
      if (filter && this.audioCtx) {
        filter.gain.setTargetAtTime(gain, this.audioCtx.currentTime, 0.02);
      }
    });
  }

  public getEqGains(): number[] {
    return this.eqFilters.map((f) => f.gain.value);
  }

  public getCurrentSrc(): string {
    return this.audio?.src || '';
  }

  public getCurrentTime(): number {
    return this.audio?.currentTime || 0;
  }

  public isWebAudioReady(): boolean {
    return this.isInitialized && this.eqFilters.length === 5;
  }

  public getVisualizerData(): Uint8Array {
    const length = this.analyserNode ? this.analyserNode.frequencyBinCount : 64;
    const dataArray = new Uint8Array(length);
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(dataArray);
    }
    return dataArray;
  }
}

export const audioEngine = new AudioEngine();
