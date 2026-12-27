/**
 * SponsorBlock segment logic, pure and testable. Categories mirror the
 * mobile app (Innertube.sponsorSegments): non-music sections, sponsors,
 * intros and outros. Fetching lives in audioEngine; this file only
 * builds the request URL and interprets the response.
 */

export const SPONSOR_CATEGORIES = [
  'music_offtopic',
  'sponsor',
  'intro',
  'outro',
] as const;

export type SponsorCategory = (typeof SPONSOR_CATEGORIES)[number];

export interface SponsorSegment {
  start: number;
  end: number;
  category: string;
}

/** Human label for the "skipped …" toast, lowercase house copy. */
export function sponsorCategoryLabel(category: string): string {
  switch (category) {
    case 'sponsor':
      return 'sponsor';
    case 'intro':
      return 'intro';
    case 'outro':
      return 'outro';
    case 'music_offtopic':
      return 'non-music section';
    default:
      return 'segment';
  }
}

export function sponsorSegmentsUrl(
  videoId: string,
  categories: readonly string[] = SPONSOR_CATEGORIES,
): string {
  const cats = encodeURIComponent(JSON.stringify([...categories]));
  return `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`;
}

/**
 * Parse the skipSegments API response. Anything malformed is dropped,
 * never guessed at: non-array payloads, missing segment pairs,
 * non-finite numbers and end <= start all yield no segment.
 * Result is sorted by start time.
 */
export function parseSponsorSegments(raw: unknown): SponsorSegment[] {
  if (!Array.isArray(raw)) return [];
  const segments: SponsorSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const pair = (item as { segment?: unknown }).segment;
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const start = Number(pair[0]);
    const end = Number(pair[1]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (start < 0 || end <= start) continue;
    const category = (item as { category?: unknown }).category;
    segments.push({
      start,
      end,
      category: typeof category === 'string' ? category : '',
    });
  }
  return segments.sort((a, b) => a.start - b.start);
}

/**
 * The segment covering `time`, or null. The last half second of a
 * segment does not count (same guard as mobile): by then the skip
 * would land past the end and just cause a stutter.
 */
export function segmentAt(
  segments: readonly SponsorSegment[],
  time: number,
  categories: readonly string[] = SPONSOR_CATEGORIES,
): SponsorSegment | null {
  if (!Number.isFinite(time) || time < 0) return null;
  for (const seg of segments) {
    if (categories.length > 0 && !categories.includes(seg.category)) continue;
    if (time >= seg.start && time < seg.end - 0.5) return seg;
  }
  return null;
}

/** Stable identity for "already skipped this one" bookkeeping. */
export function segmentKey(seg: SponsorSegment): string {
  return `${seg.category}:${seg.start.toFixed(3)}-${seg.end.toFixed(3)}`;
}
