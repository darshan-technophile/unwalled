/**
 * Pure search-history rules, mirroring Unwalled-mobile's SearchHistoryLogic.
 * No storage, no react — the zustand store wraps these.
 */

export const MAX_RECENT_SEARCHES = 20;

/** Most-recent-first, deduped case-insensitively, capped. Blank is a no-op. */
export function addRecentSearch(
  existing: string[],
  query: string,
  max: number = MAX_RECENT_SEARCHES,
): string[] {
  const q = query.trim();
  if (!q) return existing;
  return [q, ...existing.filter((entry) => entry.toLowerCase() !== q.toLowerCase())].slice(
    0,
    max,
  );
}

export function removeRecentSearch(existing: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  return existing.filter((entry) => entry.toLowerCase() !== q);
}

/** History entries matching the typed text (substring, case-insensitive). */
export function filterRecentSearches(existing: string[], query: string): string[] {
  const q = query.trim();
  if (!q) return existing;
  return existing.filter((entry) => entry.toLowerCase().includes(q.toLowerCase()));
}

/**
 * Autocomplete suggestions worth showing: trimmed, non-empty, not the query
 * itself, not already in the recents on screen, and not repeated.
 */
export function dedupeSuggestions(
  suggestions: string[],
  recentsShown: string[],
  query: string,
): string[] {
  const seen = new Set<string>([
    query.trim().toLowerCase(),
    ...recentsShown.map((entry) => entry.trim().toLowerCase()),
  ]);
  const out: string[] = [];
  for (const suggestion of suggestions) {
    const trimmed = suggestion.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}
