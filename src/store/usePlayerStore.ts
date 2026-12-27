import { create } from 'zustand';
import type { Track, QueueItem, RepeatMode } from '../types/nuclear';
import { getNextTrackIndex, getPreviousTrackIndex, shuffleQueue } from '../utils/audioMath';

interface PlayerState {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeatMode: RepeatMode;
  isShuffled: boolean;
  queue: QueueItem[];
  currentIndex: number;
  isBuffering: boolean;
  playbackError: string | null;
  /** Epoch ms when the sleep timer pauses playback, or null when off. */
  sleepEndsAt: number | null;

  // UI Panels
  isQueueOpen: boolean;
  isLyricsOpen: boolean;
  isVisualizerOpen: boolean;
  isEqualizerOpen: boolean;

  // Equalizer gains in dB for [60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz]
  eqBands: [number, number, number, number, number];
  eqPreset: string;

  // Actions
  playTrack: (track: Track, newQueue?: Track[]) => void;
  togglePlay: () => void;
  pause: () => void;
  resume: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleRepeat: () => void;
  toggleShuffle: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  addToQueue: (track: Track) => void;
  addToQueueNext: (track: Track) => void;
  removeFromQueue: (queueId: string) => void;
  clearQueue: () => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setIsBuffering: (buffering: boolean) => void;
  setPlaybackError: (error: string | null) => void;
  /** Minutes from now, or null to cancel. Engine enforces the pause. */
  setSleepTimer: (minutes: number | null) => void;
  /**
   * Append autoplay-related tracks and advance to the first of them.
   * Returns false (changing nothing) when there is nothing to add.
   */
  appendAutoplay: (tracks: Track[]) => boolean;
  
  // Panels
  toggleQueueOpen: () => void;
  toggleLyricsOpen: () => void;
  toggleVisualizerOpen: () => void;
  toggleEqualizerOpen: () => void;
  setEqBand: (index: 0 | 1 | 2 | 3 | 4, val: number) => void;
  setEqPreset: (preset: string) => void;
}

export const EQ_PRESETS: Record<string, [number, number, number, number, number]> = {
  'Flat': [0, 0, 0, 0, 0],
  'Bass Boost': [6, 4, 1, 0, 0],
  'Electronic': [4, 2, 0, 3, 5],
  'Rock': [5, 3, -1, 3, 5],
  'Vocal': [-2, 1, 4, 3, 0],
  'unwalled': [5, 2, 0, 4, 6],
};

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.85,
  isMuted: false,
  repeatMode: 'off',
  isShuffled: false,
  queue: [],
  currentIndex: -1,
  isBuffering: false,
  playbackError: null,
  sleepEndsAt: null,

  isQueueOpen: false,
  isLyricsOpen: false,
  isVisualizerOpen: false,
  isEqualizerOpen: false,

  eqBands: [0, 0, 0, 0, 0],
  eqPreset: 'Flat',

  playTrack: (track, newQueue) => {
    const state = get();
    let updatedQueue = [...state.queue];
    let nextIndex = 0;

    if (newQueue && newQueue.length > 0) {
      updatedQueue = newQueue.map((t) => ({
        track: t,
        queueId: `${t.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      nextIndex = updatedQueue.findIndex((item) => item.track.id === track.id);
      if (nextIndex === -1) nextIndex = 0;
    } else {
      // Find if track is already in queue
      const existingIdx = updatedQueue.findIndex((item) => item.track.id === track.id);
      if (existingIdx !== -1) {
        nextIndex = existingIdx;
      } else {
        const newItem: QueueItem = {
          track,
          queueId: `${track.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        };
        updatedQueue.push(newItem);
        nextIndex = updatedQueue.length - 1;
      }
    }

    set({
      currentTrack: track,
      queue: updatedQueue,
      currentIndex: nextIndex,
      isPlaying: true,
      currentTime: 0,
      duration: track.duration || 0,
      isBuffering: true,
      playbackError: null,
    });
  },

  togglePlay: () => {
    const { isPlaying, currentTrack, queue } = get();
    if (!currentTrack && queue.length > 0) {
      get().playTrack(queue[0].track);
      return;
    }
    set({ isPlaying: !isPlaying });
  },

  pause: () => set({ isPlaying: false }),
  resume: () => set({ isPlaying: true }),

  seek: (seconds) => {
    set({ currentTime: seconds });
  },

  setVolume: (volume) => {
    set({ volume: Math.max(0, Math.min(1, volume)), isMuted: false });
  },

  toggleMute: () => {
    set((state) => ({ isMuted: !state.isMuted }));
  },

  toggleRepeat: () => {
    set((state) => {
      const modes: RepeatMode[] = ['off', 'all', 'one'];
      const nextIdx = (modes.indexOf(state.repeatMode) + 1) % modes.length;
      return { repeatMode: modes[nextIdx] };
    });
  },

  toggleShuffle: () => {
    set((state) => {
      const willShuffle = !state.isShuffled;
      if (willShuffle && state.queue.length > 1) {
        const shuffled = shuffleQueue(state.queue, state.currentIndex);
        return {
          isShuffled: true,
          queue: shuffled,
          currentIndex: 0,
        };
      }
      return { isShuffled: willShuffle };
    });
  },

  nextTrack: () => {
    const { currentIndex, queue, repeatMode } = get();
    const nextIdx = getNextTrackIndex(currentIndex, queue.length, repeatMode);
    if (nextIdx !== null && queue[nextIdx]) {
      set({
        currentIndex: nextIdx,
        currentTrack: queue[nextIdx].track,
        currentTime: 0,
        isPlaying: true,
        duration: queue[nextIdx].track.duration || 0,
        isBuffering: true,
        playbackError: null,
      });
    } else {
      set({ isPlaying: false });
    }
  },

  prevTrack: () => {
    const { currentIndex, currentTime, queue } = get();
    const prevIdx = getPreviousTrackIndex(currentIndex, currentTime, queue.length);
    if (queue[prevIdx]) {
      set({
        currentIndex: prevIdx,
        currentTrack: queue[prevIdx].track,
        currentTime: 0,
        isPlaying: true,
        duration: queue[prevIdx].track.duration || 0,
        isBuffering: true,
        playbackError: null,
      });
    }
  },

  addToQueue: (track) => {
    const newItem: QueueItem = {
      track,
      queueId: `${track.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    set((state) => ({
      queue: [...state.queue, newItem],
    }));
  },

  addToQueueNext: (track) => {
    const state = get();
    const newItem: QueueItem = {
      track,
      queueId: `${track.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const nextPos = state.currentIndex + 1;
    const newQueue = [...state.queue];
    newQueue.splice(nextPos, 0, newItem);
    set({ queue: newQueue });
  },

  removeFromQueue: (queueId) => {
    set((state) => {
      const itemIndex = state.queue.findIndex((i) => i.queueId === queueId);
      const newQueue = state.queue.filter((i) => i.queueId !== queueId);
      let newCurrentIndex = state.currentIndex;
      if (itemIndex < state.currentIndex) {
        newCurrentIndex = Math.max(0, state.currentIndex - 1);
      } else if (itemIndex === state.currentIndex) {
        // If current track was removed
        newCurrentIndex = Math.min(state.currentIndex, newQueue.length - 1);
      }
      return {
        queue: newQueue,
        currentIndex: newCurrentIndex,
        currentTrack: newQueue[newCurrentIndex]?.track || (newQueue.length === 0 ? null : state.currentTrack),
      };
    });
  },

  clearQueue: () => {
    set({ queue: [], currentIndex: -1, currentTrack: null, isPlaying: false, currentTime: 0 });
  },

  reorderQueue: (fromIndex, toIndex) => {
    set((state) => {
      if (fromIndex < 0 || fromIndex >= state.queue.length || toIndex < 0 || toIndex >= state.queue.length) {
        return state;
      }
      const newQueue = [...state.queue];
      const [moved] = newQueue.splice(fromIndex, 1);
      newQueue.splice(toIndex, 0, moved);

      let newCurrentIdx = state.currentIndex;
      if (state.currentIndex === fromIndex) {
        newCurrentIdx = toIndex;
      } else if (fromIndex < state.currentIndex && toIndex >= state.currentIndex) {
        newCurrentIdx -= 1;
      } else if (fromIndex > state.currentIndex && toIndex <= state.currentIndex) {
        newCurrentIdx += 1;
      }

      return { queue: newQueue, currentIndex: newCurrentIdx };
    });
  },

  setCurrentTime: (currentTime) => set({ currentTime }),
  setDuration: (duration) => {
    if (isNaN(duration) || !isFinite(duration) || duration <= 0) return;
    set({ duration });
  },
  setIsBuffering: (isBuffering) => set({ isBuffering }),
  setPlaybackError: (playbackError) => set({ playbackError }),

  setSleepTimer: (minutes) =>
    set({
      sleepEndsAt:
        minutes !== null && minutes > 0 ? Date.now() + minutes * 60_000 : null,
    }),

  appendAutoplay: (tracks) => {
    if (tracks.length === 0) return false;
    const state = get();
    const items: QueueItem[] = tracks.map((track) => ({
      track,
      queueId: `${track.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const queue = [...state.queue, ...items];
    const nextIndex = state.queue.length;
    set({
      queue,
      currentIndex: nextIndex,
      currentTrack: queue[nextIndex].track,
      currentTime: 0,
      duration: queue[nextIndex].track.duration || 0,
      isPlaying: true,
      isBuffering: true,
      playbackError: null,
    });
    return true;
  },

  toggleQueueOpen: () => set((s) => ({ isQueueOpen: !s.isQueueOpen })),
  toggleLyricsOpen: () => set((s) => ({ isLyricsOpen: !s.isLyricsOpen })),
  toggleVisualizerOpen: () => set((s) => ({ isVisualizerOpen: !s.isVisualizerOpen })),
  toggleEqualizerOpen: () => set((s) => ({ isEqualizerOpen: !s.isEqualizerOpen })),

  setEqBand: (index, val) => {
    set((state) => {
      const bands = [...state.eqBands] as [number, number, number, number, number];
      bands[index] = val;
      return { eqBands: bands, eqPreset: 'Custom' };
    });
  },

  setEqPreset: (preset) => {
    if (EQ_PRESETS[preset]) {
      set({ eqPreset: preset, eqBands: [...EQ_PRESETS[preset]] });
    }
  },
}));
