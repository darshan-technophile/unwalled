import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDuration,
  calculateProgress,
  calculateTimeFromProgress,
  getNextTrackIndex,
  getPreviousTrackIndex,
  estimateFileSize,
  shuffleQueue,
} from './audioMath.ts';

test('formatDuration formats seconds into mm:ss and hh:mm:ss properly', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(45), '0:45');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(formatDuration(-10), '0:00');
});

test('calculateProgress accurately computes playback percentage', () => {
  assert.equal(calculateProgress(0, 100), 0);
  assert.equal(calculateProgress(50, 100), 50);
  assert.equal(calculateProgress(120, 100), 100);
  assert.equal(calculateProgress(10, 0), 0);
});

test('calculateTimeFromProgress converts percentage back to seconds', () => {
  assert.equal(calculateTimeFromProgress(50, 200), 100);
  assert.equal(calculateTimeFromProgress(0, 180), 0);
  assert.equal(calculateTimeFromProgress(100, 180), 180);
});

test('getNextTrackIndex handles repeat modes and boundaries', () => {
  // repeat off
  assert.equal(getNextTrackIndex(0, 3, 'off'), 1);
  assert.equal(getNextTrackIndex(1, 3, 'off'), 2);
  assert.equal(getNextTrackIndex(2, 3, 'off'), null);

  // repeat all
  assert.equal(getNextTrackIndex(2, 3, 'all'), 0);

  // repeat one
  assert.equal(getNextTrackIndex(2, 3, 'one'), 2);
});

test('getPreviousTrackIndex restarts track if playing > 3s', () => {
  assert.equal(getPreviousTrackIndex(2, 5, 5), 2);
  assert.equal(getPreviousTrackIndex(2, 1, 5), 1);
  assert.equal(getPreviousTrackIndex(0, 1, 5), 0);
});

test('estimateFileSize gives reasonable MB size', () => {
  assert.equal(estimateFileSize(0), '0.0 MB');
  const size = estimateFileSize(180, 256); // 3 minutes @ 256kbps ~ 5.5MB
  assert.ok(size.includes('MB'));
  assert.ok(parseFloat(size) > 4 && parseFloat(size) < 7);
});

test('shuffleQueue retains current item at index 0', () => {
  const queue = ['trackA', 'trackB', 'trackC', 'trackD'];
  const shuffled = shuffleQueue(queue, 1);
  assert.equal(shuffled[0], 'trackB');
  assert.equal(shuffled.length, 4);
});
