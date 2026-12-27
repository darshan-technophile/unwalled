import React, { useEffect, useRef, useState } from 'react';
import { Search, Music, Play, History, X, Copy, ListMusic } from 'lucide-react';
import type { Track } from '../../types/nuclear';
import { TrackRow } from '../TrackRow';
import { usePlayerStore } from '../../store/usePlayerStore';
import {
  useSearchStore,
  type ExhaustedReason,
  type SearchFilter,
} from '../../store/useSearchStore';
import { toast } from 'sonner';
import { fetchSuggestions, isTauri, searchTracks } from '../../services/platform';
import {
  dedupeSuggestions,
  filterRecentSearches,
} from '../../utils/searchHistory';
import {
  parseYouTubeLink,
  trackFromVideoId,
  type YouTubeLink,
} from '../../utils/youtubeLink';

interface SearchViewProps {
  initialQuery?: string;
  onOpenPlaylistModal: (track?: Track) => void;
}

const PAGE = 25;
const MAX_LIMIT = 100;

const FILTERS: { value: SearchFilter; label: string; note: string }[] = [
  {
    value: 'all',
    label: 'all videos',
    note: 'everything youtube returns, regular videos included.',
  },
  {
    value: 'songs',
    label: 'songs',
    note: "nudges youtube with 'official audio' and hides obvious music-video titles. a filter, not magic.",
  },
  {
    value: 'videos',
    label: 'music videos',
    note: "nudges youtube with 'official music video' and hides audio-only uploads. a filter, not magic.",
  },
];

/** Query shaping is the filter; shellbeats search has no type parameter. */
function shapeQuery(query: string, filter: SearchFilter): string {
  if (filter === 'songs') return `${query} official audio`;
  if (filter === 'videos') return `${query} official music video`;
  return query;
}

/** Drop titles that clearly belong to the other side of the filter. */
function applyTitleFilter(tracks: Track[], filter: SearchFilter): Track[] {
  if (filter === 'songs') {
    return tracks.filter(
      (t) => !/\b(official\s+)?(music\s+)?video\b/i.test(t.title),
    );
  }
  if (filter === 'videos') {
    return tracks.filter(
      (t) =>
        !/\b(official\s+audio|audio\s+only|lyrics?\s+video|visualizer)\b/i.test(t.title),
    );
  }
  return tracks;
}

function dedupeById(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    if (!t.id || seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

type SearchError = { kind: 'preview' } | { kind: 'failed'; message: string };

export const SearchView: React.FC<SearchViewProps> = ({
  initialQuery = 'Cyberpunk Synthwave',
  onOpenPlaylistModal,
}) => {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const filter = useSearchStore((s) => s.filter);
  const setFilter = useSearchStore((s) => s.setFilter);
  const recentSearches = useSearchStore((s) => s.recentSearches);
  const removeRecent = useSearchStore((s) => s.removeRecent);
  const clearRecents = useSearchStore((s) => s.clearRecents);
  const recordSearch = useSearchStore((s) => s.recordSearch);
  const setLastSearch = useSearchStore((s) => s.setLastSearch);
  const setRetainedMarker = useSearchStore((s) => s.setRetainedMarker);

  // Coming back restores the retained results, no refetch. Two cases: the
  // retained results belong to this initialQuery, or this is the same mount
  // returning after a tab switch and the user had searched something else
  // inside the view (App's searchQuery never heard about that one).
  const [restored] = useState(() => {
    const s = useSearchStore.getState();
    const incoming = initialQuery.trim();
    if (s.lastResults === null || !s.lastResultsQuery) return null;
    if (s.lastResultsFilter !== s.filter) return null;
    if (s.lastResultsQuery === incoming) return { ...s, query: incoming };
    if (s.retainedMarker === incoming && s.lastQuery === s.lastResultsQuery) {
      return { ...s, query: s.lastResultsQuery };
    }
    return null;
  });

  const [searchTerm, setSearchTerm] = useState(restored?.query ?? initialQuery);
  const [activeQuery, setActiveQuery] = useState(restored?.query ?? initialQuery.trim());
  const [tracks, setTracks] = useState<Track[]>(restored?.lastResults ?? []);
  const [limit, setLimit] = useState(restored?.lastLimit ?? PAGE);
  const [exhausted, setExhausted] = useState(restored?.exhausted ?? false);
  const [exhaustedReason, setExhaustedReason] = useState<ExhaustedReason>(
    restored?.exhaustedReason ?? null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<SearchError | null>(null);

  const [panelOpen, setPanelOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const requestRef = useRef(0);
  const activeLink: YouTubeLink | null = parseYouTubeLink(activeQuery);

  const executeSearch = async (
    query: string,
    searchFilter: SearchFilter,
    fetchLimit: number,
    base: Track[] | null,
  ) => {
    const request = ++requestRef.current;
    if (!isTauri()) {
      // Browser preview: no shellbeats daemon to ask. Say so, don't fake it.
      setError({ kind: 'preview' });
      setIsLoading(false);
      setIsLoadingMore(false);
      return;
    }
    if (base === null) {
      setIsLoading(true);
      setError(null);
    } else {
      setIsLoadingMore(true);
    }
    try {
      const raw = await searchTracks(shapeQuery(query, searchFilter), fetchLimit);
      if (request !== requestRef.current) return;
      const seen = new Set((base ?? []).map((t) => t.id));
      const fresh = dedupeById(applyTitleFilter(raw, searchFilter)).filter(
        (t) => !seen.has(t.id),
      );
      const next = [...(base ?? []), ...fresh];

      let nextExhausted = false;
      let reason: ExhaustedReason = null;
      if (raw.length < fetchLimit) {
        // Youtube handed over fewer than we asked for: that is the end.
        nextExhausted = true;
        reason = 'end';
      } else if (base !== null && fresh.length === 0) {
        nextExhausted = true;
        reason = 'end';
      } else if (fetchLimit >= MAX_LIMIT) {
        nextExhausted = true;
        reason = 'cap';
      }

      setTracks(next);
      setLimit(fetchLimit);
      setExhausted(nextExhausted);
      setExhaustedReason(reason);
      setLastSearch({
        query,
        filter: searchFilter,
        results: next,
        limit: fetchLimit,
        exhausted: nextExhausted,
        exhaustedReason: reason,
      });
    } catch (e) {
      if (request !== requestRef.current) return;
      const message = e instanceof Error ? e.message : String(e);
      if (base === null) {
        setError({ kind: 'failed', message });
      } else {
        toast.error('load more tripped. the results you have are still here.');
      }
    } finally {
      if (request === requestRef.current) {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    }
  };

  const applyLink = (query: string, link: YouTubeLink, autoplay: boolean) => {
    requestRef.current++;
    const results = link.videoId ? [trackFromVideoId(link.videoId)] : [];
    setTracks(results);
    setLimit(PAGE);
    setExhausted(true);
    setExhaustedReason('end');
    setError(null);
    setIsLoading(false);
    setIsLoadingMore(false);
    setLastSearch({
      query,
      filter,
      results,
      limit: PAGE,
      exhausted: true,
      exhaustedReason: 'end',
    });
    if (autoplay && link.videoId) {
      if (isTauri()) {
        playTrack(results[0], results);
        toast.success('playing your youtube link');
      } else {
        toast.info('link spotted — playback needs the desktop app, this preview cannot play it');
      }
    }
  };

  const submitQuery = (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;
    setSearchTerm(query);
    setActiveQuery(query);
    setPanelOpen(false);
    const link = parseYouTubeLink(query);
    if (link) {
      // Links play, they don't join the recent searches (same as mobile).
      applyLink(query, link, true);
      return;
    }
    recordSearch(query);
    void executeSearch(query, filter, PAGE, null);
  };

  // First mount: fetch the incoming query unless retained results cover it.
  // A link arriving here was already autoplayed by the header submit, so
  // mounting only shows its row — tab switches never replay it.
  const mountedRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    setRetainedMarker(initialQuery.trim());
    if (restored) return;
    const query = initialQuery.trim();
    if (!query) return;
    const link = parseYouTubeLink(query);
    if (link) {
      applyLink(query, link, false);
    } else {
      void executeSearch(query, filter, PAGE, null);
    }
    // Mount-only: App remounts this view per query via key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autocomplete, debounced. Failure just leaves the recents standing there.
  useEffect(() => {
    const query = searchTerm.trim();
    if (!panelOpen || !query || parseYouTubeLink(query)) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const found = await fetchSuggestions(query);
          if (!cancelled) setSuggestions(found ?? []);
        } catch {
          if (!cancelled) setSuggestions([]);
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, panelOpen]);

  const pickFilter = (next: SearchFilter) => {
    if (next === filter) return;
    setFilter(next);
    const query = activeQuery.trim();
    if (query && !parseYouTubeLink(query)) {
      void executeSearch(query, next, PAGE, null);
    }
  };

  const loadMore = () => {
    if (isLoadingMore || exhausted || activeLink) return;
    const nextLimit = Math.min(MAX_LIMIT, limit + PAGE);
    if (nextLimit <= limit) return;
    void executeSearch(activeQuery, filter, nextLimit, tracks);
  };

  const copyPlaylistLink = async () => {
    try {
      await navigator.clipboard.writeText(activeQuery);
      toast.success('playlist link copied');
    } catch {
      toast.info('copy did not work — select the link and copy it manually');
    }
  };

  const recentsShown = filterRecentSearches(recentSearches, searchTerm);
  const suggestionsShown = dedupeSuggestions(suggestions, recentsShown, searchTerm);
  const showPanel = panelOpen && (recentsShown.length > 0 || suggestionsShown.length > 0);
  const activeFilterNote = FILTERS.find((f) => f.value === filter)?.note;

  const loadMoreArea = !activeLink && !error && (
    <div className="flex flex-col items-center gap-1 pt-2">
      {exhausted ? (
        <p className="meta">
          {exhaustedReason === 'cap'
            ? `stopped at ${MAX_LIMIT} — that's the cap here, youtube may have more.`
            : "that's everything youtube handed over."}
        </p>
      ) : (
        <button
          onClick={loadMore}
          disabled={isLoadingMore || isLoading}
          className="btn h-11 px-5"
        >
          {isLoadingMore ? 'loading more' : 'load more'}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuery(searchTerm);
        }}
        className="flex gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPanelOpen(true);
            }}
            onFocus={() => setPanelOpen(true)}
            onBlur={() => setPanelOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPanelOpen(false);
            }}
            placeholder="search youtube, or paste a link"
            aria-label="search youtube"
            className="field pl-11"
          />
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          {showPanel && (
            <div className="panel-raised hairline absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto border p-2">
              {recentsShown.length > 0 && (
                <>
                  <div className="flex items-center justify-between px-2 pt-1">
                    <span className="meta">recent searches</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={clearRecents}
                      className="btn btn-quiet h-8 min-h-8 px-2 text-xs"
                    >
                      clear all
                    </button>
                  </div>
                  {recentsShown.map((entry) => (
                    <div key={`recent-${entry}`} className="flex items-center">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => submitQuery(entry)}
                        className="nav-item min-w-0 flex-1"
                      >
                        <History className="h-4 w-4 shrink-0" />
                        <span className="truncate">{entry}</span>
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => removeRecent(entry)}
                        aria-label={`remove ${entry} from recent searches`}
                        className="icon-btn h-9 w-9 shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </>
              )}
              {suggestionsShown.length > 0 && (
                <>
                  <div className="px-2 pt-2">
                    <span className="meta">suggestions</span>
                  </div>
                  {suggestionsShown.map((entry) => (
                    <button
                      key={`suggestion-${entry}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => submitQuery(entry)}
                      className="nav-item min-w-0"
                    >
                      <Search className="h-4 w-4 shrink-0" />
                      <span className="truncate">{entry}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
        <button type="submit" className="btn btn-primary min-h-11 shrink-0 sm:min-h-10">
          search
        </button>
      </form>

      <div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="search filter">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => pickFilter(f.value)}
              data-active={filter === f.value}
              aria-pressed={filter === f.value}
              className="pill h-9 whitespace-nowrap"
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="meta mt-2">{activeFilterNote}</p>
      </div>

      {(isLoading || isLoadingMore) && (
        <div className="flex items-center gap-2 text-sm text-accent" role="status">
          <span className="h-2 w-2 animate-ping rounded-pill bg-accent"></span>
          <span>{isLoadingMore ? 'loading more from youtube' : 'searching youtube'}</span>
        </div>
      )}

      {activeLink?.playlistId && (
        <div className="panel p-5">
          <h2 className="flex items-center gap-2 text-lg font-medium">
            <ListMusic className="h-5 w-5 text-accent" />
            playlist link — import it from playlists
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {activeLink.videoId
              ? 'the video below plays right away. to bring in the whole playlist, copy this link and paste it into the import box in playlists.'
              : 'copy this link and paste it into the import box in playlists — it will match the tracks for you.'}
          </p>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              readOnly
              value={activeQuery}
              onFocus={(e) => e.target.select()}
              aria-label="playlist link"
              className="field min-w-0 flex-1"
            />
            <button onClick={copyPlaylistLink} className="btn h-11 shrink-0 px-4">
              <Copy className="h-4 w-4" />
              copy link
            </button>
          </div>
        </div>
      )}

      {error ? (
        <div className="panel p-5">
          <h2 className="text-lg font-medium">search did not load</h2>
          {error.kind === 'preview' ? (
            <p className="mt-1 text-sm text-ink-2">
              this browser preview has no shellbeats to ask, so search is just vibing here.
              the desktop app does the real thing.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-2">
                youtube did not answer. check the connection and try again.
              </p>
              {error.message && <p className="meta mt-2 break-words">{error.message}</p>}
              <button
                onClick={() => void executeSearch(activeQuery, filter, PAGE, null)}
                className="btn mt-4 h-11"
              >
                try again
              </button>
            </>
          )}
        </div>
      ) : isLoading && tracks.length === 0 ? (
        <div className="space-y-2" aria-label="loading search results">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="skeleton h-14" />
          ))}
        </div>
      ) : tracks.length === 0 ? (
        activeLink ? null : (
          <div className="space-y-4">
            <div className="panel p-5">
              <h2 className="text-lg font-medium">no tracks found</h2>
              <p className="mt-1 text-sm text-ink-2">
                {exhausted
                  ? 'nothing on youtube matched that. try another artist, or paste a youtube link above.'
                  : 'the filter hid everything youtube sent back. load more might dig up a match, or try all videos.'}
              </p>
            </div>
            {loadMoreArea}
          </div>
        )
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
              <Music className="h-4 w-4 text-accent" />
              tracks <span className="text-muted">({tracks.length})</span>
            </h3>
            <button
              onClick={() => {
                playTrack(tracks[0], tracks);
                toast.success(`playing ${tracks.length} tracks from search`);
              }}
              className="btn btn-quiet min-h-10"
            >
              <Play className="h-4 w-4 fill-current" />
              play all
            </button>
          </div>
          <div className="hairline rounded-card border p-1.5">
            {tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                allTracks={tracks}
                onAddToPlaylist={onOpenPlaylistModal}
              />
            ))}
          </div>
          {loadMoreArea}
        </div>
      )}
    </div>
  );
};
