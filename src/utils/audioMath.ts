/**
 * Core mathematical and utility functions for Unwalled audio player logic
 */

import type { Track } from '../types/nuclear';

export function formatDuration(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hours}:${remMins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function calculateProgress(currentTime: number, duration: number): number {
  if (!duration || duration <= 0) return 0;
  const progress = (currentTime / duration) * 100;
  return Math.min(Math.max(progress, 0), 100);
}

export function calculateTimeFromProgress(percentage: number, duration: number): number {
  if (!duration || duration <= 0) return 0;
  const clamped = Math.min(Math.max(percentage, 0), 100);
  return (clamped / 100) * duration;
}

export function shuffleQueue<T>(array: T[], currentIndex: number): T[] {
  if (array.length <= 1) return [...array];
  
  const currentItem = array[currentIndex];
  const rest = array.filter((_, idx) => idx !== currentIndex);
  
  // Fisher-Yates shuffle
  const shuffled = [...rest];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  
  // Keep current track at the beginning
  return currentItem !== undefined ? [currentItem, ...shuffled] : shuffled;
}

export function getNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  repeatMode: 'off' | 'all' | 'one'
): number | null {
  if (queueLength === 0) return null;
  if (repeatMode === 'one') return currentIndex;
  
  const next = currentIndex + 1;
  if (next < queueLength) {
    return next;
  }
  
  if (repeatMode === 'all') {
    return 0;
  }
  
  return null; // Stop playing at end of queue
}

export function getPreviousTrackIndex(
  currentIndex: number,
  currentTime: number,
  queueLength: number
): number {
  if (queueLength === 0) return 0;
  // If track has been playing for more than 3 seconds, restart current track
  if (currentTime > 3) {
    return currentIndex;
  }
  return currentIndex > 0 ? currentIndex - 1 : 0;
}

export function estimateFileSize(durationSeconds: number, bitrateKbps: number = 256): string {
  if (!durationSeconds || durationSeconds <= 0) return '0.0 MB';
  const bits = durationSeconds * bitrateKbps * 1000;
  const bytes = bits / 8;
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toFixed(1)} MB`;
}

export function filterTracks(tracks: Track[], query: string): Track[] {
  if (!query.trim()) return tracks;
  const q = query.toLowerCase().trim();
  return tracks.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      (t.album && t.album.toLowerCase().includes(q))
  );
}
