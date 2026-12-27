import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RECENT_SEARCHES,
  addRecentSearch,
  dedupeSuggestions,
  filterRecentSearches,
  removeRecentSearch,
} from './searchHistory.ts';

test('addRecentSearch is most-recent-first and dedupes case-insensitively', () => {
  let history: string[] = [];
  history = addRecentSearch(history, 'arijit singh');
  history = addRecentSearch(history, 'anirudh');
  history = addRecentSearch(history, 'Arijit Singh');
  assert.deepEqual(history, ['Arijit Singh', 'anirudh']);
});

test('addRecentSearch caps at 20 and ignores blank queries', () => {
  let history: string[] = [];
  for (let i = 0; i < 30; i++) history = addRecentSearch(history, `query ${i}`);
  assert.equal(history.length, MAX_RECENT_SEARCHES);
  assert.equal(history[0], 'query 29');
  assert.deepEqual(addRecentSearch(history, '   '), history);
  assert.equal(addRecentSearch([], '  lofi  ')[0], 'lofi');
});

test('removeRecentSearch drops one entry, case-insensitively', () => {
  assert.deepEqual(removeRecentSearch(['lofi', 'phonk'], 'LOFI'), ['phonk']);
  assert.deepEqual(removeRecentSearch(['lofi'], 'jazz'), ['lofi']);
});

test('filterRecentSearches matches substrings, empty query shows all', () => {
  const history = ['Arijit Singh songs', 'lofi beats'];
  assert.deepEqual(filterRecentSearches(history, ''), history);
  assert.deepEqual(filterRecentSearches(history, 'singh'), ['Arijit Singh songs']);
  assert.deepEqual(filterRecentSearches(history, 'zzz'), []);
});

test('dedupeSuggestions drops the query, shown recents, repeats and blanks', () => {
  const out = dedupeSuggestions(
    ['lofi', 'lofi beats', 'Lofi Beats', 'lofi hip hop', '  ', 'lofi chill'],
    ['lofi chill'],
    'lofi',
  );
  assert.deepEqual(out, ['lofi beats', 'lofi hip hop']);
});
