/**
 * Playlist import from the places people actually keep playlists:
 * public Spotify / Apple Music / YouTube links, JSON/CSV/text files
 * (Exportify, Spotify data export, generic shapes, M3U, plain lines),
 * and folders of local files.
 *
 * Ported from Unwalled-mobile (net/PlaylistImport.kt, data/LocalFolder.kt).
 * Link sources are scraped from the public embed/page payloads — no API
 * keys, no accounts. Desktop difference: mobile talks to YouTube's
 * Innertube browse endpoint; here the only fetch is a plain GET
 * (platform.fetchUrlText), so YouTube playlists come from the playlist
 * page's ytInitialData instead, which carries the same renderer shapes.
 *
 * Imported entries are matched to YouTube by search; unmatched tracks
 * are reported as ghosts, never silently dropped or faked.
 */
import type { Track } from '../types/nuclear';

export const MAX_ENTRIES = 200;

export interface ImportEntry {
  title: string;
  artist: string;
  durationSec?: number;
}

/** directTracks is set for YouTube playlists (video ids already known). */
export interface ImportedPlaylist {
  name: string;
  entries: ImportEntry[];
  directTracks?: Track[];
  truncated: boolean;
  /** YouTube entries skipped because the video is private/deleted. */
  skippedUnplayable?: number;
  /** The page carried a continuation: more tracks exist than were handed over. */
  partial?: boolean;
}

export type PlaylistLink =
  | { kind: 'spotify'; spotifyKind: 'playlist' | 'album'; id: string }
  | { kind: 'apple'; url: string }
  | { kind: 'youtube'; id: string };

export class ImportError extends Error {}

export function entryLabel(entry: ImportEntry): string {
  return entry.artist ? `${entry.artist} — ${entry.title}` : entry.title;
}

// ------------------------------------------------------------------ links

/** Pure; unit tested. Null = not a link we speak. */
export function parsePlaylistLink(text: string): PlaylistLink | null {
  const t = text.trim();
  const spotify = t.match(
    /open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?(playlist|album)\/([A-Za-z0-9]+)/,
  );
  if (spotify) {
    return {
      kind: 'spotify',
      spotifyKind: spotify[1] as 'playlist' | 'album',
      id: spotify[2],
    };
  }
  const spotifyUri = t.match(/spotify:(playlist|album):([A-Za-z0-9]+)/);
  if (spotifyUri) {
    return {
      kind: 'spotify',
      spotifyKind: spotifyUri[1] as 'playlist' | 'album',
      id: spotifyUri[2],
    };
  }
  if (t.includes('music.apple.com') && /\/(playlist|album)\//.test(t)) {
    return { kind: 'apple', url: t.split('?')[0].split('#')[0] };
  }
  if (t.includes('youtube.com') || t.includes('youtu.be')) {
    const list = t.match(/[?&]list=([A-Za-z0-9_-]+)/);
    if (list) return { kind: 'youtube', id: list[1] };
  }
  if (/^(PL|OLAK5uy_|RDCLAK5uy_)[A-Za-z0-9_-]{10,}$/.test(t)) {
    return { kind: 'youtube', id: t };
  }
  return null;
}

/**
 * Fetch + parse a playlist link. fetchText is injected
 * (platform.fetchUrlText in the app) so this stays testable and the
 * browser preview can fail honestly instead of pretending.
 */
export async function importFromLink(
  link: PlaylistLink,
  fetchText: (url: string) => Promise<string>,
): Promise<ImportedPlaylist> {
  switch (link.kind) {
    case 'spotify': {
      const html = await fetchText(
        `https://open.spotify.com/embed/${link.spotifyKind}/${link.id}`,
      );
      const parsed = parseSpotifyEmbed(html);
      if (!parsed) {
        throw new ImportError(
          "spotify wouldn't spill the track list. private playlist? " +
            '(embed page had no track data — make it public and retry)',
        );
      }
      return parsed;
    }
    case 'apple': {
      const html = await fetchText(link.url);
      const parsed = parseApplePage(html);
      if (!parsed) {
        throw new ImportError(
          'apple music kept the track list to itself. ' +
            '(no track data in the page — is the playlist public?)',
        );
      }
      return parsed;
    }
    case 'youtube': {
      const html = await fetchText(
        `https://www.youtube.com/playlist?list=${link.id}`,
      );
      const parsed = parseYouTubePlaylistPage(html);
      if (!parsed || parsed.entries.length === 0) {
        throw new ImportError(
          "that youtube playlist came back empty. private? deleted? " +
            "it won't say. (no tracks in the playlist page data)",
        );
      }
      return parsed;
    }
  }
}

/** Spotify embed page: __NEXT_DATA__ JSON with entity.trackList. Pure. */
export function parseSpotifyEmbed(html: string): ImportedPlaylist | null {
  const raw = html.match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!raw) return null;
  let root: unknown;
  try {
    root = JSON.parse(raw);
  } catch {
    return null;
  }
  const entity = findObjectWithKey(root, 'trackList');
  const trackList = entity?.trackList;
  if (!Array.isArray(trackList)) return null;
  const entries: ImportEntry[] = [];
  for (const el of trackList) {
    if (!isObject(el)) continue;
    const title = asString(el.title)?.trim();
    if (!title) continue;
    entries.push({
      title,
      artist: asString(el.subtitle)?.trim() || '',
      durationSec: Math.floor(asNumber(el.duration) / 1000),
    });
  }
  if (entries.length === 0) return null;
  const name =
    asString(entity?.name) || asString(entity?.title) || 'spotify playlist';
  return cap(name, entries);
}

/**
 * Apple Music page: serialized-server-data holds track-lockup items
 * with title + artistName + duration(ms); JSON-LD gives the playlist
 * name (its track list has no artists, so it's only a fallback). Pure.
 */
export function parseApplePage(html: string): ImportedPlaylist | null {
  const ldRaw = html.match(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  let name: string | null = null;
  let ldRoot: Record<string, unknown> | null = null;
  if (ldRaw) {
    try {
      const parsed: unknown = JSON.parse(ldRaw);
      if (isObject(parsed)) {
        ldRoot = parsed;
        name = asString(parsed.name);
      }
    } catch {
      // name stays null; serialized data may still carry the tracks
    }
  }

  const ssd = html.match(
    /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  if (ssd) {
    try {
      const root: unknown = JSON.parse(unescapeHtml(ssd));
      const entries: ImportEntry[] = [];
      walk(root, (el) => {
        const artist = asString(el.artistName);
        const title = asString(el.title);
        if (artist?.trim() && title?.trim() && 'duration' in el) {
          entries.push({
            title: title.trim(),
            artist: artist.trim(),
            durationSec: Math.floor(asNumber(el.duration) / 1000),
          });
        }
      });
      if (entries.length > 0) {
        return cap(name || 'apple music playlist', entries);
      }
    } catch {
      // fall through to JSON-LD
    }
  }

  // Fallback: JSON-LD track names + ISO durations, no artists.
  const tracks = ldRoot?.track;
  if (!Array.isArray(tracks)) return null;
  const entries: ImportEntry[] = [];
  for (const el of tracks) {
    if (!isObject(el)) continue;
    const title = asString(el.name)?.trim();
    if (!title) continue;
    entries.push({
      title,
      artist: '',
      durationSec: parseIsoDuration(asString(el.duration)),
    });
  }
  if (entries.length === 0) return null;
  return cap(name || 'apple music playlist', entries);
}

/** PT3M28S -> 208. Pure. */
export function parseIsoDuration(text: string | null | undefined): number {
  if (!text?.trim()) return 0;
  const m = text.trim().match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return (
    Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
  );
}

/**
 * YouTube playlist page: ytInitialData carries playlistVideoRenderer
 * items with videoId + title + byline + length, so tracks are built
 * directly — no search matching needed. Pure.
 */
export function parseYouTubePlaylistPage(
  html: string,
): ImportedPlaylist | null {
  const root = extractYtInitialData(html);
  if (!root) return null;

  const tracks: Track[] = [];
  const seen = new Set<string>();
  let skippedUnplayable = 0;
  let partial = false;
  walk(root, (el) => {
    if ('continuationItemRenderer' in el) partial = true;
    for (const key of ['playlistVideoRenderer', 'playlistPanelVideoRenderer']) {
      const r = el[key];
      if (!isObject(r)) continue;
      const videoId = asString(r.videoId);
      if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue;
      if (seen.has(videoId)) continue;
      const title = runsText(r.title)?.trim();
      if (!title) continue;
      seen.add(videoId);
      if (r.isPlayable === false || /^\[(private|deleted) video\]$/i.test(title)) {
        skippedUnplayable++;
        continue;
      }
      const artist = (
        runsText(r.shortBylineText) ||
        runsText(r.longBylineText) ||
        runsText(r.ownerText) ||
        ''
      )
        .replace(/ - Topic$/, '')
        .trim();
      const duration =
        asNumber(r.lengthSeconds) ||
        parseDurationText(runsText(r.lengthText));
      tracks.push({
        id: `yt_${videoId}`,
        title,
        artist: artist || 'youtube creator',
        duration,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        source: 'youtube',
        sourceId: videoId,
      });
    }
  });
  if (tracks.length === 0 && skippedUnplayable === 0) return null;

  const name = youtubePlaylistTitle(root) || 'youtube playlist';
  const capped = tracks.slice(0, MAX_ENTRIES);
  return {
    name: name.trim() || 'youtube playlist',
    entries: capped.map((t) => ({
      title: t.title,
      artist: t.artist,
      durationSec: t.duration,
    })),
    directTracks: capped,
    truncated: tracks.length > MAX_ENTRIES,
    skippedUnplayable,
    partial: partial && tracks.length <= MAX_ENTRIES,
  };
}

function youtubePlaylistTitle(root: unknown): string | null {
  let found: string | null = null;
  walk(root, (el) => {
    if (found) return;
    for (const key of [
      'playlistHeaderRenderer',
      'playlistSidebarPrimaryInfoRenderer',
      'pageHeaderRenderer',
    ]) {
      const header = el[key];
      if (isObject(header)) {
        const title = runsText(header.title)?.trim();
        if (title) {
          found = title;
          return;
        }
      }
    }
  });
  return found;
}

/** Pull the ytInitialData JSON object out of the page with a balanced scan. */
function extractYtInitialData(html: string): unknown | null {
  const marker = html.indexOf('ytInitialData');
  if (marker < 0) return null;
  const start = html.indexOf('{', marker);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ files

/**
 * Parse an uploaded file by content, not extension. fileName only
 * seeds the playlist name. Pure; unit tested.
 */
export function parseImportFile(
  fileName: string,
  content: string,
): ImportedPlaylist {
  const text = content.replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new ImportError('that file is empty. bold choice, but no tracks in it.');
  }
  const fallbackName =
    fileName
      .replace(/\.[^.]*$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'imported playlist';
  let parsed: ImportedPlaylist;
  if (text.startsWith('{') || text.startsWith('[')) {
    parsed = parseJsonFile(text, fallbackName);
  } else if (text.includes('#EXTINF') || text.startsWith('#EXTM3U')) {
    parsed = cap(fallbackName, parseM3u(text));
  } else {
    parsed = parseDelimitedOrLines(text, fallbackName);
  }
  if (parsed.entries.length === 0) {
    throw new ImportError(
      "couldn't find any tracks in that file. " +
        "(supported: exportify csv, spotify export json, " +
        "json/csv with title+artist, m3u, or 'artist - title' lines)",
    );
  }
  return parsed;
}

function parseJsonFile(text: string, fallbackName: string): ImportedPlaylist {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (e) {
    throw new ImportError(
      `that json is doing parkour. (${String((e as Error)?.message || e).slice(0, 120)})`,
    );
  }
  if (isObject(root)) {
    // Spotify data export: {playlists:[{name, items:[{track:{trackName,artistName}}]}]}
    const playlists = root.playlists;
    const first = Array.isArray(playlists) ? playlists[0] : null;
    if (isObject(first)) {
      const items = Array.isArray(first.items) ? first.items : [];
      const entries: ImportEntry[] = [];
      for (const el of items) {
        if (!isObject(el)) continue;
        const track = isObject(el.track) ? el.track : el;
        const entry = entryFromObject(track);
        if (entry) entries.push(entry);
      }
      return cap(asString(first.name) || fallbackName, entries);
    }
    // Generic object wrapping a list: {tracks:[...]} / {items:[...]} / ...
    for (const key of ['tracks', 'items', 'songs', 'playlist']) {
      const arr = root[key];
      if (!Array.isArray(arr)) continue;
      const name =
        asString(root.name) || asString(root.title) || fallbackName;
      const entries = arr
        .map((el) => (isObject(el) ? entryFromObject(el) : null))
        .filter((e): e is ImportEntry => e !== null);
      return cap(name, entries);
    }
    // Single track object.
    const single = entryFromObject(root);
    return cap(fallbackName, single ? [single] : []);
  }
  if (Array.isArray(root)) {
    const entries: ImportEntry[] = [];
    for (const el of root) {
      if (isObject(el)) {
        const entry = entryFromObject(el);
        if (entry) entries.push(entry);
      } else if (typeof el === 'string') {
        const entry = parseArtistTitleLine(el);
        if (entry) entries.push(entry);
      }
    }
    return cap(fallbackName, entries);
  }
  return cap(fallbackName, []);
}

function entryFromObject(o: Record<string, unknown>): ImportEntry | null {
  const str = (...keys: string[]): string | null => {
    for (const k of keys) {
      const v = o[k];
      if (Array.isArray(v)) {
        const joined = v
          .map((item) =>
            isObject(item) ? asString(item.name) : asString(item),
          )
          .filter(Boolean)
          .join(', ');
        if (joined.trim()) return joined;
      } else if (isObject(v)) {
        const name = asString(v.name);
        if (name) return name;
      } else {
        const s = asString(v);
        if (s?.trim()) return s;
      }
    }
    return null;
  };
  const title = str('trackName', 'title', 'name', 'track', 'song')?.trim();
  if (!title) return null;
  const artist =
    str('artistName', 'artist', 'artists', 'artistNames', 'by')?.trim() || '';
  return { title, artist, durationSec: durationFromObject(o) };
}

function durationFromObject(o: Record<string, unknown>): number {
  for (const k of ['durationMs', 'duration_ms', 'durationInMillis']) {
    const n = asNumber(o[k]);
    if (n > 0) return Math.floor(n / 1000);
  }
  for (const k of ['durationSec', 'duration_seconds', 'duration']) {
    const v = o[k];
    const n = asNumber(v);
    if (n > 0) return n > 3600 ? Math.floor(n / 1000) : n;
    const s = asString(v);
    if (s) {
      const iso = parseIsoDuration(s);
      if (iso > 0) return iso;
      const colon = parseDurationText(s);
      if (colon > 0) return colon;
    }
  }
  return 0;
}

function parseM3u(text: string): ImportEntry[] {
  const entries: ImportEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith('#EXTINF')) continue;
    const afterColon = t.slice(t.indexOf(':') + 1);
    const comma = afterColon.indexOf(',');
    const dur = comma >= 0 ? Number(afterColon.slice(0, comma).trim()) : 0;
    const label = comma >= 0 ? afterColon.slice(comma + 1).trim() : '';
    const entry = parseArtistTitleLine(label);
    if (entry) {
      entries.push({
        ...entry,
        durationSec: dur > 0 ? dur : entry.durationSec,
      });
    }
  }
  if (entries.length === 0) {
    // M3U without EXTINF: bare paths/urls carry no metadata worth guessing.
    return parsePlainLines(text);
  }
  return entries;
}

function parseDelimitedOrLines(
  text: string,
  fallbackName: string,
): ImportedPlaylist {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return cap(fallbackName, []);
  const first = lines[0];
  const delimiter =
    first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows = parseCsvRows(text, delimiter).filter((r) =>
    r.some((c) => c.trim()),
  );
  if (rows.length === 0) return cap(fallbackName, parsePlainLines(text));
  const header = rows[0].map((c) => c.trim().toLowerCase());
  const titleIdx = header.findIndex((h) =>
    ['track name', 'title', 'name', 'song', 'track', 'trackname'].includes(h),
  );
  const artistIdx = header.findIndex((h) =>
    ['artist name(s)', 'artist name', 'artist', 'artists', 'artistname'].includes(h),
  );
  if (titleIdx >= 0) {
    const durationIdx = header.findIndex((h) => h.includes('duration'));
    const entries: ImportEntry[] = [];
    for (const row of rows.slice(1)) {
      const title = row[titleIdx]?.trim();
      if (!title) continue;
      entries.push({
        title,
        artist: artistIdx >= 0 ? row[artistIdx]?.trim() || '' : '',
        durationSec:
          durationIdx >= 0
            ? parseDurationCell(row[durationIdx], header[durationIdx])
            : 0,
      });
    }
    return cap(fallbackName, entries);
  }
  // No recognisable header. Two+ columns with commas = title,artist
  // (only if most rows have 2+ cells and it doesn't look like prose).
  const multiCol = rows.filter((r) => r.length >= 2).length;
  // 'artist - title' lines can contain commas ("earth, wind & fire - …");
  // if most lines carry the dash separator, they're plain lines, not csv.
  const dashLines = lines.filter((l) => / [-–—] /.test(l)).length;
  if (
    delimiter === ',' &&
    rows.length > 1 &&
    dashLines < Math.ceil((lines.length * 2) / 3) &&
    multiCol >= Math.max(1, Math.floor((rows.length * 2) / 3))
  ) {
    const entries: ImportEntry[] = [];
    for (const row of rows) {
      const title = row[0]?.trim();
      if (!title) continue;
      entries.push({ title, artist: row[1]?.trim() || '' });
    }
    if (entries.length > 0) return cap(fallbackName, entries);
  }
  return cap(fallbackName, parsePlainLines(text));
}

function parseDurationCell(
  cell: string | undefined,
  header: string,
): number {
  const v = cell?.trim();
  if (!v) return 0;
  const n = Number(v);
  if (Number.isFinite(n)) {
    return header.includes('ms') || n > 3600 ? Math.floor(n / 1000) : n;
  }
  return parseDurationText(v);
}

/** RFC4180-ish rows: quoted cells may hold delimiters and newlines. Pure. */
export function parseCsvRows(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += c;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

/** Single-line CSV split with quoted cells. Pure. */
export function splitCsvLine(line: string, delimiter = ','): string[] {
  return parseCsvRows(line, delimiter)[0] ?? [];
}

function parsePlainLines(text: string): ImportEntry[] {
  const entries: ImportEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const entry = parseArtistTitleLine(line.trim());
    if (entry) entries.push(entry);
  }
  return entries;
}

/** "Artist - Title" (also en/em dash). Bare title lines pass through. */
export function parseArtistTitleLine(line: string): ImportEntry | null {
  const t = line.trim().replace(/^[-•*\s]+/, '');
  if (!t || t.startsWith('#') || /^https?:\/\//.test(t)) return null;
  for (const sep of [' - ', ' – ', ' — ']) {
    const idx = t.indexOf(sep);
    if (idx > 0) {
      const artist = t.slice(0, idx).trim();
      const title = t.slice(idx + sep.length).trim();
      if (title) return { title, artist };
    }
  }
  return { title: t, artist: '' };
}

/** "3:45" / "1:02:03" -> seconds. Pure. */
export function parseDurationText(text: string | null | undefined): number {
  const t = text?.trim();
  if (!t) return 0;
  const parts = t.split(':').map((p) => Number(p.trim()));
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

// ---------------------------------------------------------------- folders

export interface ScannedFile {
  path: string;
  name: string;
  title: string;
  artist: string;
  size: number;
}

/**
 * A scanned local file as a playable local track. Title/artist fall
 * back to "artist - title" filename splitting (mobile LocalFolder).
 */
export function localTrackFromScan(file: ScannedFile): Track {
  let title = file.title?.trim() || '';
  let artist = file.artist?.trim() || '';
  // platform.scanFolder defaults a missing title to the file name and a
  // missing artist to 'unknown artist'; treat both as "no metadata".
  if (!title || title === file.name) {
    title = file.name.replace(/\.[^.]+$/, '');
  }
  if ((!artist || artist === 'unknown artist') && title.includes(' - ')) {
    const split = title.indexOf(' - ');
    artist = title.slice(0, split).trim();
    title = title.slice(split + 3).trim();
  }
  return {
    id: `local-${file.path}`,
    title: title || file.name,
    artist: artist || 'unknown artist',
    duration: 0,
    thumbnail: '',
    source: 'local',
    sourceId: '',
    localPath: file.path,
  };
}

/** Playlist name seed from a folder path (handles ~ and trailing /). */
export function folderNameFromPath(path: string): string {
  const clean = path.trim().replace(/\/+$/, '');
  const base = clean.split('/').filter(Boolean).pop() || '';
  return base === '~' || !base ? 'local folder' : base;
}

// --------------------------------------------------------------- matching

export interface MatchProgress {
  done: number;
  total: number;
  current: ImportEntry;
}

export interface MatchResult {
  matched: Track[];
  /** Ghosts: entries with no match (or never reached after cancel). */
  unmatched: ImportEntry[];
  cancelled: boolean;
  searchFailures: number;
  truncated: boolean;
}

/** Prefer a result whose duration is within ~10s; else first. Pure. */
export function pickBest(entry: ImportEntry, results: Track[]): Track | null {
  if (results.length === 0) return null;
  if (entry.durationSec && entry.durationSec > 0) {
    const close = results.find(
      (t) =>
        t.duration > 0 && Math.abs(t.duration - entry.durationSec!) <= 10,
    );
    if (close) return close;
  }
  return results[0];
}

/**
 * Match entries to YouTube tracks by search, small concurrency,
 * input order preserved. searchFn is injected for tests. Cancellable
 * via an AbortSignal or any {aborted} flag object. Caps at 200.
 */
export async function matchTracks(
  items: ImportEntry[],
  searchFn: (query: string, limit: number) => Promise<Track[]>,
  options: {
    onProgress?: (progress: MatchProgress) => void;
    signal?: { aborted: boolean };
    concurrency?: number;
  } = {},
): Promise<MatchResult> {
  const entries = items.slice(0, MAX_ENTRIES);
  const truncated = items.length > MAX_ENTRIES;
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 3, 3));
  const results: (Track | null)[] = new Array(entries.length).fill(null);
  const reached: boolean[] = new Array(entries.length).fill(false);
  let failures = 0;
  let done = 0;
  let next = 0;
  let cancelled = false;

  async function worker(): Promise<void> {
    for (;;) {
      if (options.signal?.aborted) {
        cancelled = true;
        return;
      }
      const index = next++;
      if (index >= entries.length) return;
      const entry = entries[index];
      options.onProgress?.({ done, total: entries.length, current: entry });
      const query = [entry.artist, entry.title].filter(Boolean).join(' ');
      let found: Track[] = [];
      try {
        found = await searchFn(query, 10);
      } catch {
        failures++;
      }
      reached[index] = true;
      results[index] = pickBest(entry, found);
      done++;
      options.onProgress?.({ done, total: entries.length, current: entry });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, entries.length) }, worker),
  );
  if (options.signal?.aborted) cancelled = true;

  const matched: Track[] = [];
  const unmatched: ImportEntry[] = [];
  const seen = new Set<string>();
  entries.forEach((entry, i) => {
    const track = results[i];
    if (!reached[i] || !track) {
      unmatched.push(entry);
    } else if (!seen.has(track.id)) {
      // duplicate id: already in the playlist, not "unmatched"
      seen.add(track.id);
      matched.push(track);
    }
  });
  return { matched, unmatched, cancelled, searchFailures: failures, truncated };
}

// ---------------------------------------------------------------- helpers

function cap(name: string, entries: ImportEntry[]): ImportedPlaylist {
  return {
    name: name.trim() || 'imported playlist',
    entries: entries.slice(0, MAX_ENTRIES),
    truncated: entries.length > MAX_ENTRIES,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function asNumber(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function findObjectWithKey(
  el: unknown,
  key: string,
): Record<string, unknown> | null {
  if (isObject(el)) {
    if (Array.isArray(el[key])) return el;
    for (const value of Object.values(el)) {
      const found = findObjectWithKey(value, key);
      if (found) return found;
    }
  } else if (Array.isArray(el)) {
    for (const item of el) {
      const found = findObjectWithKey(item, key);
      if (found) return found;
    }
  }
  return null;
}

function walk(el: unknown, visit: (obj: Record<string, unknown>) => void): void {
  if (isObject(el)) {
    visit(el);
    for (const value of Object.values(el)) walk(value, visit);
  } else if (Array.isArray(el)) {
    for (const item of el) walk(item, visit);
  }
}

/** YouTube text node: {simpleText} or {runs:[{text}]}. */
function runsText(node: unknown): string | null {
  if (!isObject(node)) return null;
  const simple = asString(node.simpleText);
  if (simple) return simple;
  if (Array.isArray(node.runs)) {
    const joined = node.runs
      .map((r) => (isObject(r) ? asString(r.text) || '' : ''))
      .join('');
    return joined || null;
  }
  return null;
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'");
}
