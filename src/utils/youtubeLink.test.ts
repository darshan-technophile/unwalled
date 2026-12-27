import test from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTubeLink, trackFromVideoId } from './youtubeLink.ts';

const ID = 'dQw4w9WgXcQ';
const PLAYLIST = 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';

test('parses watch urls on youtube, music and mobile hosts', () => {
  assert.deepEqual(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&t=10s`), {
    videoId: ID,
    playlistId: null,
  });
  assert.deepEqual(parseYouTubeLink(`https://music.youtube.com/watch?v=${ID}`), {
    videoId: ID,
    playlistId: null,
  });
  assert.deepEqual(parseYouTubeLink(`https://m.youtube.com/watch?v=${ID}`), {
    videoId: ID,
    playlistId: null,
  });
  assert.deepEqual(parseYouTubeLink(`youtube.com/watch?v=${ID}`), {
    videoId: ID,
    playlistId: null,
  });
});

test('parses short, shorts, live and embed urls', () => {
  assert.equal(parseYouTubeLink(`https://youtu.be/${ID}?si=abc`)?.videoId, ID);
  assert.equal(parseYouTubeLink(`https://www.youtube.com/shorts/${ID}`)?.videoId, ID);
  assert.equal(parseYouTubeLink(`https://www.youtube.com/live/${ID}`)?.videoId, ID);
  assert.equal(parseYouTubeLink(`https://www.youtube.com/embed/${ID}`)?.videoId, ID);
});

test('parses playlist urls, and watch urls carrying a playlist', () => {
  assert.deepEqual(parseYouTubeLink(`https://www.youtube.com/playlist?list=${PLAYLIST}`), {
    videoId: null,
    playlistId: PLAYLIST,
  });
  assert.deepEqual(
    parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=${PLAYLIST}&index=3`),
    { videoId: ID, playlistId: PLAYLIST },
  );
  assert.deepEqual(parseYouTubeLink(`https://youtu.be/${ID}?list=${PLAYLIST}`), {
    videoId: ID,
    playlistId: PLAYLIST,
  });
});

test('account lists like WL are not importable playlists', () => {
  assert.deepEqual(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=WL`), {
    videoId: ID,
    playlistId: null,
  });
});

test('plain searches and other sites are not links', () => {
  assert.equal(parseYouTubeLink('just some search words'), null);
  assert.equal(parseYouTubeLink('lofi'), null);
  assert.equal(parseYouTubeLink(ID), null);
  assert.equal(parseYouTubeLink(`https://example.com/watch?v=${ID}`), null);
  assert.equal(parseYouTubeLink('https://www.youtube.com/@somechannel'), null);
  assert.equal(parseYouTubeLink(`check this https://youtu.be/${ID}`), null);
  assert.equal(parseYouTubeLink('https://youtu.be/short'), null);
  assert.equal(parseYouTubeLink(''), null);
});

test('trackFromVideoId builds a playable youtube track shell', () => {
  const track = trackFromVideoId(ID);
  assert.equal(track.id, `yt_${ID}`);
  assert.equal(track.sourceId, ID);
  assert.equal(track.source, 'youtube');
  assert.ok(track.thumbnail.includes(ID));
});
