import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSponsorSegments,
  segmentAt,
  segmentKey,
  sponsorCategoryLabel,
  sponsorSegmentsUrl,
  SPONSOR_CATEGORIES,
} from './sponsorblock.ts';

test('parseSponsorSegments reads the api shape and sorts by start', () => {
  const raw = [
    { segment: [120.5, 135], category: 'outro', UUID: 'x' },
    { segment: [0, 12.25], category: 'intro' },
    { segment: [45, 60], category: 'sponsor' },
  ];
  assert.deepEqual(parseSponsorSegments(raw), [
    { start: 0, end: 12.25, category: 'intro' },
    { start: 45, end: 60, category: 'sponsor' },
    { start: 120.5, end: 135, category: 'outro' },
  ]);
});

test('parseSponsorSegments drops malformed entries, never guesses', () => {
  assert.deepEqual(parseSponsorSegments(null), []);
  assert.deepEqual(parseSponsorSegments('nope'), []);
  assert.deepEqual(parseSponsorSegments({ segment: [0, 5] }), []);
  const raw = [
    null,
    'junk',
    {},
    { segment: 'nope', category: 'sponsor' },
    { segment: [10], category: 'sponsor' },
    { segment: ['a', 'b'], category: 'sponsor' },
    { segment: [30, 30], category: 'sponsor' }, // end <= start
    { segment: [40, 20], category: 'sponsor' },
    { segment: [-5, 10], category: 'sponsor' }, // negative start
    { segment: [Number.NaN, 10], category: 'sponsor' },
    { segment: [5, 9] }, // category missing -> kept, empty category
  ];
  assert.deepEqual(parseSponsorSegments(raw), [
    { start: 5, end: 9, category: '' },
  ]);
});

test('segmentAt finds the covering segment with the half-second guard', () => {
  const segments = parseSponsorSegments([
    { segment: [0, 12], category: 'intro' },
    { segment: [45, 60], category: 'sponsor' },
  ]);
  assert.equal(segmentAt(segments, 0)?.category, 'intro');
  assert.equal(segmentAt(segments, 11.4)?.category, 'intro');
  assert.equal(segmentAt(segments, 11.6), null); // inside last 0.5s
  assert.equal(segmentAt(segments, 12), null);
  assert.equal(segmentAt(segments, 30), null);
  assert.equal(segmentAt(segments, 45)?.category, 'sponsor');
  assert.equal(segmentAt(segments, 59.4)?.category, 'sponsor');
  assert.equal(segmentAt(segments, 59.6), null);
  assert.equal(segmentAt(segments, -1), null);
  assert.equal(segmentAt(segments, Number.NaN), null);
  assert.equal(segmentAt([], 10), null);
});

test('segmentAt respects the category filter', () => {
  const segments = parseSponsorSegments([
    { segment: [0, 12], category: 'intro' },
    { segment: [20, 30], category: 'selfpromo' },
  ]);
  // selfpromo is not a mobile category, so the default filter skips it
  assert.equal(segmentAt(segments, 25), null);
  assert.equal(segmentAt(segments, 25, ['selfpromo'])?.category, 'selfpromo');
  assert.equal(segmentAt(segments, 5, ['sponsor']), null);
});

test('categories mirror mobile and labels are lowercase', () => {
  assert.deepEqual([...SPONSOR_CATEGORIES], [
    'music_offtopic',
    'sponsor',
    'intro',
    'outro',
  ]);
  assert.equal(sponsorCategoryLabel('sponsor'), 'sponsor');
  assert.equal(sponsorCategoryLabel('music_offtopic'), 'non-music section');
  assert.equal(sponsorCategoryLabel('whatever'), 'segment');
});

test('sponsorSegmentsUrl encodes video id and categories', () => {
  const url = sponsorSegmentsUrl('dQw4w9WgXcQ');
  assert.ok(url.startsWith('https://sponsor.ajay.app/api/skipSegments?videoID=dQw4w9WgXcQ'));
  assert.ok(url.includes(encodeURIComponent('["music_offtopic","sponsor","intro","outro"]')));
});

test('segmentKey is stable per segment', () => {
  const a = { start: 45, end: 60, category: 'sponsor' };
  assert.equal(segmentKey(a), segmentKey({ ...a }));
  assert.notEqual(segmentKey(a), segmentKey({ ...a, end: 61 }));
});
