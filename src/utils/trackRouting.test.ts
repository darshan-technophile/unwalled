import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_EXTENSIONS,
  isAudioPath,
  isLocalTrack,
  isValidVideoId,
  parseLocalFileName,
  playbackRoute,
  videoIdOf,
} from './trackRouting.ts';

const VID = 'dQw4w9WgXcQ';

test('isValidVideoId accepts exactly 11 chars of [A-Za-z0-9_-]', () => {
  assert.equal(isValidVideoId(VID), true);
  assert.equal(isValidVideoId('a-b_c123456'), true);
  assert.equal(isValidVideoId(''), false);
  assert.equal(isValidVideoId('dQw4w9WgXc'), false);
  assert.equal(isValidVideoId('dQw4w9WgXcQQ'), false);
  assert.equal(isValidVideoId('local-/home/ds/Music/song.mp3'), false);
  assert.equal(isValidVideoId('has space!!'), false);
  assert.equal(isValidVideoId(undefined), false);
  assert.equal(isValidVideoId(null), false);
});

test('videoIdOf never returns a local id', () => {
  assert.equal(videoIdOf({ id: `yt_${VID}`, sourceId: VID }), VID);
  assert.equal(videoIdOf({ id: `yt_${VID}`, sourceId: '' }), VID);
  assert.equal(videoIdOf({ id: VID, sourceId: '' }), VID);
  assert.equal(
    videoIdOf({ id: 'local-/home/ds/Music/song.mp3', sourceId: '' }),
    '',
  );
  assert.equal(videoIdOf({ id: 'whatever', sourceId: 'nope' }), '');
});

test('playbackRoute prefers the local file even with a videoId', () => {
  assert.deepEqual(
    playbackRoute({
      id: `yt_${VID}`,
      title: 'Song',
      source: 'youtube',
      sourceId: VID,
      localPath: '/home/ds/Music/shellbeats/Song.mp3',
    }),
    { kind: 'local', path: '/home/ds/Music/shellbeats/Song.mp3', title: 'Song' },
  );
});

test('playbackRoute sends a plain local mp3 to the local file, not the daemon play id', () => {
  const route = playbackRoute({
    id: 'local-/home/ds/Music/my song.mp3',
    title: 'my song',
    source: 'local',
    sourceId: '',
    localPath: '/home/ds/Music/my song.mp3',
  });
  assert.deepEqual(route, {
    kind: 'local',
    path: '/home/ds/Music/my song.mp3',
    title: 'my song',
  });
});

test('playbackRoute streams a valid videoId with no local file', () => {
  assert.deepEqual(
    playbackRoute({ id: `yt_${VID}`, title: 'Song', source: 'youtube', sourceId: VID }),
    { kind: 'youtube', videoId: VID, title: 'Song' },
  );
  // local track that lost its path but kept its video id can still stream
  assert.deepEqual(
    playbackRoute({ id: `yt_${VID}`, title: 'Song', source: 'local', sourceId: VID }),
    { kind: 'youtube', videoId: VID, title: 'Song' },
  );
});

test('playbackRoute refuses tracks with no playable source, honestly', () => {
  const local = playbackRoute({
    id: 'local-/gone/song.mp3',
    title: 'song',
    source: 'local',
    sourceId: '',
  });
  assert.equal(local.kind, 'invalid');
  if (local.kind === 'invalid') assert.match(local.reason, /no file path/);

  const junk = playbackRoute({ id: 'x', title: 'x', source: 'youtube', sourceId: 'bad' });
  assert.equal(junk.kind, 'invalid');
  if (junk.kind === 'invalid') assert.match(junk.reason, /no playable source/);
});

test('isLocalTrack covers source and localPath', () => {
  assert.equal(isLocalTrack({ id: 'a', source: 'local' }), true);
  assert.equal(isLocalTrack({ id: 'a', source: 'youtube', localPath: '/x.mp3' }), true);
  assert.equal(isLocalTrack({ id: 'a', source: 'youtube', localPath: '  ' }), false);
  assert.equal(isLocalTrack({ id: 'a', source: 'youtube' }), false);
});

test('isAudioPath is case-insensitive and extension-exact', () => {
  for (const ext of AUDIO_EXTENSIONS) {
    assert.equal(isAudioPath(`/music/song.${ext}`), true, ext);
    assert.equal(isAudioPath(`/music/song.${ext.toUpperCase()}`), true, ext);
  }
  assert.equal(isAudioPath('/music/song.Mp3'), true);
  assert.equal(isAudioPath('/music/cover.jpg'), false);
  assert.equal(isAudioPath('/music/song.mp3.bak'), false);
  assert.equal(isAudioPath('/music/noext'), false);
  assert.equal(isAudioPath('/music/.mp3'), false);
  assert.equal(isAudioPath(''), false);
});

test('parseLocalFileName splits artist and title, strips [videoid]', () => {
  assert.deepEqual(parseLocalFileName(`Artist - Title [${VID}].mp3`), {
    title: 'Title',
    artist: 'Artist',
  });
  assert.deepEqual(parseLocalFileName(`Title_[${VID}].mp3`), {
    title: 'Title',
    artist: 'unknown artist',
  });
  assert.deepEqual(parseLocalFileName('Artist - Title - Remix.flac'), {
    title: 'Title - Remix',
    artist: 'Artist',
  });
  assert.deepEqual(parseLocalFileName('just a song.MP3'), {
    title: 'just a song',
    artist: 'unknown artist',
  });
  assert.deepEqual(parseLocalFileName('/home/ds/Music/Artist - Title [Live].ogg'), {
    title: 'Title [Live]',
    artist: 'Artist',
  });
});
