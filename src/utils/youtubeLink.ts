/**
 * Pure parsing for pasted youtube links. A whole query that is a youtube
 * url becomes a video id and/or a playlist id; anything else is a search.
 */
import type { Track } from '../types/nuclear';

export interface YouTubeLink {
  videoId: string | null;
  playlistId: string | null;
}

// youtube.com / music.youtube.com / youtube-nocookie.com, optional www./m.
const YOUTUBE_HOST =
  /^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:music\.)?youtube(?:-nocookie)?\.com\//i;
const SHORT_HOST = /^(?:https?:\/\/)?youtu\.be\//i;

// Canonical video ids are 11 chars; require the full id, not a truncation.
const VIDEO_ID = '[A-Za-z0-9_-]{11}(?![A-Za-z0-9_-])';

function videoIdFrom(text: string): string | null {
  const patterns = [
    new RegExp(`[?&]v=(${VIDEO_ID})`),
    new RegExp(`/(?:shorts|live|embed|v)/(${VIDEO_ID})`),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function playlistIdFrom(text: string): string | null {
  const match = text.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  // Short ids like WL / LL are account lists, not importable playlists.
  return match[1].length >= 8 ? match[1] : null;
}

/**
 * Parse a pasted link. Returns null for plain search text and non-youtube
 * urls. A watch url with &list= returns both ids: play the video, offer
 * the playlist import.
 */
export function parseYouTubeLink(input: string): YouTubeLink | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;

  if (SHORT_HOST.test(text)) {
    const match = text.match(new RegExp(`youtu\\.be/(${VIDEO_ID})`, 'i'));
    const videoId = match ? match[1] : null;
    const playlistId = playlistIdFrom(text);
    return videoId || playlistId ? { videoId, playlistId } : null;
  }

  if (!YOUTUBE_HOST.test(text)) return null;
  const videoId = videoIdFrom(text);
  const playlistId = playlistIdFrom(text);
  return videoId || playlistId ? { videoId, playlistId } : null;
}

/** A playable track shell for a pasted link; the daemon resolves the rest. */
export function trackFromVideoId(videoId: string): Track {
  return {
    id: `yt_${videoId}`,
    title: 'youtube link',
    artist: 'youtube',
    duration: 0,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    source: 'youtube',
    sourceId: videoId,
  };
}
