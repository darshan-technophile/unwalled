/**
 * Audio Engine singleton for HTML5 Audio + Web Audio API integration:
 * - Equalizer (5 biquad filters)
 * - Frequency Analyser (FFT visualizer)
 * - Seamless playback, time updates, and stream failover
 */

import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import type { Track } from '../types/nuclear';

class AudioEngine {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private isInitialized = false;
  private lastSynthTime = 0;
  private synthBars = new Uint8Array(64);

  public init() {
    if (this.audio) return;

    this.audio = new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';

    // Hook events
    this.audio.addEventListener('timeupdate', () => {
      if (this.audio) {
        usePlayerStore.getState().setCurrentTime(this.audio.currentTime);
      }
    });

    this.audio.addEventListener('durationchange', () => {
      if (this.audio && !isNaN(this.audio.duration) && isFinite(this.audio.duration) && this.audio.duration > 40) {
        usePlayerStore.getState().setDuration(this.audio.duration);
      }
    });

    this.audio.addEventListener('waiting', () => {
      usePlayerStore.getState().setIsBuffering(true);
    });

    this.audio.addEventListener('playing', () => {
      usePlayerStore.getState().setIsBuffering(false);
      this.ensureWebAudio();
    });

    this.audio.addEventListener('pause', () => {
      usePlayerStore.getState().pause();
    });

    this.audio.addEventListener('ended', () => {
      usePlayerStore.getState().nextTrack();
    });

    this.audio.addEventListener('error', (e) => {
      console.warn('Audio playback error, attempting fallback stream...', e);
      usePlayerStore.getState().setIsBuffering(false);
      const currentTrack = usePlayerStore.getState().currentTrack;
      if (currentTrack && this.audio && !this.audio.src.includes('fallback=1')) {
        const fallbackUrl = `/api/stream?id=${encodeURIComponent(currentTrack.id)}&source=${currentTrack.source}&fallback=1`;
        this.audio.src = fallbackUrl;
        this.audio.play().catch(() => {});
      }
    });

    // Always bootstrap Web Audio so the visualizer works for both HTML5 and YouTube tracks
    this.ensureWebAudio();
  }

  private ensureWebAudio() {
    if (this.isInitialized) {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      return;
    }

    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return;

      this.audioCtx = new AudioCtxClass();

      if (this.audio) {
        this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      }

      // Create Analyser
      this.analyserNode = this.audioCtx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.8;

      if (this.sourceNode) {
        // Create 5-band EQ
        const freqs = [60, 230, 910, 3600, 14000];
        const types: BiquadFilterType[] = ['lowshelf', 'peaking', 'peaking', 'peaking', 'highshelf'];

        let prevNode: AudioNode = this.sourceNode;
        this.eqFilters = freqs.map((freq, i) => {
          const filter = this.audioCtx!.createBiquadFilter();
          filter.type = types[i];
          filter.frequency.value = freq;
          filter.gain.value = 0;
          prevNode.connect(filter);
          prevNode = filter;
          return filter;
        });

        prevNode.connect(this.analyserNode);
      }

      this.analyserNode.connect(this.audioCtx.destination);
      this.isInitialized = true;
    } catch (err) {
      console.warn('Web Audio API not supported or blocked by CORS:', err);
    }
  }

  public setVolume(volume: number, isMuted: boolean) {
    if (this.audio) {
      this.audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
    }
  }

  public seek(seconds: number) {
    if (this.audio && !isNaN(seconds)) {
      this.audio.currentTime = seconds;
    }
  }

  public async playTrack(track: Track) {
    this.init();
    if (!this.audio) return;

    // Record in history
    useLibraryStore.getState().addToHistory(track);

    // Stream URL resolution: guarantee full-length master track streaming (never 30s preview)
    let streamUrl = track.streamUrl;
    if (!streamUrl || !streamUrl.startsWith('/api/stream') || streamUrl.includes('preview') || streamUrl.includes('dzcdn.net') || streamUrl.includes('apple.com')) {
      streamUrl = `/api/stream?id=${encodeURIComponent(track.id)}&source=${encodeURIComponent(track.source || 'audius')}&sourceId=${encodeURIComponent(track.sourceId || track.id)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
    }

    this.audio.src = streamUrl;
    this.audio.currentTime = 0;

    const volume = usePlayerStore.getState().volume;
    const isMuted = usePlayerStore.getState().isMuted;
    this.audio.volume = isMuted ? 0 : volume;

    try {
      await this.audio.play();
      this.ensureWebAudio();
    } catch (err) {
      console.warn('Play was prevented or awaiting user gesture:', err);
    }
  }

  public pause() {
    if (this.audio) {
      this.audio.pause();
    }
  }

  public async resume() {
    if (this.audio) {
      try {
        await this.audio.play();
        this.ensureWebAudio();
      } catch (err) {
        console.warn('Resume error:', err);
      }
    }
  }

  public updateEqGains(gains: [number, number, number, number, number]) {
    if (!this.eqFilters.length) return;
    gains.forEach((gain, i) => {
      if (this.eqFilters[i]) {
        this.eqFilters[i].gain.setValueAtTime(gain, this.audioCtx ? this.audioCtx.currentTime : 0);
      }
    });
  }

  public getVisualizerData(): Uint8Array {
    const length = this.analyserNode ? this.analyserNode.frequencyBinCount : 64;
    const dataArray = new Uint8Array(length);

    const currentTrack = usePlayerStore.getState().currentTrack;
    const isYoutube = currentTrack?.source === 'youtube';
    const isPlaying = usePlayerStore.getState().isPlaying;

    if (isYoutube || !this.analyserNode) {
      // Synthetic animated FFT for YouTube tracks (iframe audio not accessible via CORS)
      const now = Date.now();
      const dt = now - this.lastSynthTime;
      this.lastSynthTime = now;

      for (let i = 0; i < length; i++) {
        const base = Math.sin(now / 300 + i * 0.5) * 60 + 100;
        const variation = Math.sin(now / 200 + i * 1.2) * 40;
        const energy = isPlaying ? base + variation : 30;
        dataArray[i] = Math.max(0, Math.min(255, energy));
      }
    } else {
      this.analyserNode.getByteFrequencyData(dataArray);
    }

    return dataArray;
  }
}

export const audioEngine = new AudioEngine();
