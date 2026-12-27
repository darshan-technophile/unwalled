import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '../types/nuclear';
import {
  addRecentSearch,
  removeRecentSearch,
} from '../utils/searchHistory';

export type SearchFilter = 'all' | 'songs' | 'videos';

export type ExhaustedReason = 'end' | 'cap' | null;

interface LastSearch {
  query: string;
  filter: SearchFilter;
  results: Track[];
  limit: number;
  exhausted: boolean;
  exhaustedReason: ExhaustedReason;
}

interface SearchState {
  /** Persisted: last 20 submitted searches, most recent first. */
  recentSearches: string[];
  /** Persisted so the header input survives a restart. */
  lastQuery: string;
  /** Persisted filter tab. */
  filter: SearchFilter;
  /**
   * In-memory only (not persisted): the last results, so switching tabs
   * and coming back does not throw the search away or refetch it.
   * Null means nothing has loaded yet.
   */
  lastResults: Track[] | null;
  /** The query lastResults actually belong to (recordSearch moves lastQuery first). */
  lastResultsQuery: string;
  /** The filter lastResults were fetched with; restore only on a match. */
  lastResultsFilter: SearchFilter;
  /**
   * The initialQuery SearchView last mounted with. App keeps its own
   * searchQuery, which goes stale when the user searches inside the view;
   * this marker lets a tab-switch return tell "same mount, diverged query"
   * apart from a fresh external search. Cleared by header/chip submits.
   */
  retainedMarker: string | null;
  lastLimit: number;
  exhausted: boolean;
  exhaustedReason: ExhaustedReason;

  addRecent: (query: string) => void;
  removeRecent: (query: string) => void;
  clearRecents: () => void;
  /** A submitted search: remember it and make it the current query. */
  recordSearch: (query: string) => void;
  setFilter: (filter: SearchFilter) => void;
  setLastSearch: (search: LastSearch) => void;
  setRetainedMarker: (initialQuery: string | null) => void;
}

export const useSearchStore = create<SearchState>()(
  persist(
    (set) => ({
      recentSearches: [],
      lastQuery: '',
      filter: 'all',
      lastResults: null,
      lastResultsQuery: '',
      lastResultsFilter: 'all',
      retainedMarker: null,
      lastLimit: 25,
      exhausted: false,
      exhaustedReason: null,

      addRecent: (query) =>
        set((state) => ({ recentSearches: addRecentSearch(state.recentSearches, query) })),
      removeRecent: (query) =>
        set((state) => ({
          recentSearches: removeRecentSearch(state.recentSearches, query),
        })),
      clearRecents: () => set({ recentSearches: [] }),
      recordSearch: (query) =>
        set((state) => ({
          recentSearches: addRecentSearch(state.recentSearches, query),
          lastQuery: query.trim(),
        })),
      setFilter: (filter) => set({ filter }),
      setLastSearch: ({ query, filter, results, limit, exhausted, exhaustedReason }) =>
        set({
          lastQuery: query,
          lastResults: results,
          lastResultsQuery: query,
          lastResultsFilter: filter,
          lastLimit: limit,
          exhausted,
          exhaustedReason,
        }),
      setRetainedMarker: (initialQuery) => set({ retainedMarker: initialQuery }),
    }),
    {
      name: 'unwalled-search',
      // Results stay in memory only; recents, query and filter persist.
      partialize: (state) => ({
        recentSearches: state.recentSearches,
        lastQuery: state.lastQuery,
        filter: state.filter,
      }),
    },
  ),
);
