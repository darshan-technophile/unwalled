import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePlaylistLink,
  parseSpotifyEmbed,
  parseApplePage,
  parseYouTubePlaylistPage,
  parseImportFile,
  parseArtistTitleLine,
  splitCsvLine,
  matchTracks,
  localTrackFromScan,
  folderNameFromPath,
  MAX_ENTRIES,
  type ImportEntry,
} from './playlistImport.ts';
import type { Track } from '../types/nuclear.ts';

// ------------------------------------------------------------ link parsing

test('parsePlaylistLink recognises spotify playlist/album, intl and uri forms', () => {
  assert.deepEqual(
    parsePlaylistLink('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc'),
    { kind: 'spotify', spotifyKind: 'playlist', id: '37i9dQZF1DXcBWIGoYBM5M' },
  );
  assert.deepEqual(
    parsePlaylistLink('https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy'),
    { kind: 'spotify', spotifyKind: 'album', id: '4aawyAB9vmqN3uQ7FjRGTy' },
  );
  assert.deepEqual(parsePlaylistLink('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M'), {
    kind: 'spotify',
    spotifyKind: 'playlist',
    id: '37i9dQZF1DXcBWIGoYBM5M',
  });
});

test('parsePlaylistLink recognises apple music and strips query', () => {
  assert.deepEqual(
    parsePlaylistLink(
      'https://music.apple.com/us/playlist/todays-hits/pl.123abc?l=en',
    ),
    { kind: 'apple', url: 'https://music.apple.com/us/playlist/todays-hits/pl.123abc' },
  );
  assert.equal(parsePlaylistLink('https://music.apple.com/us/artist/x/123'), null);
});

test('parsePlaylistLink recognises youtube list= and bare playlist ids', () => {
  assert.deepEqual(
    parsePlaylistLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abc'),
    { kind: 'youtube', id: 'PL1234567890abc' },
  );
  assert.deepEqual(
    parsePlaylistLink('https://music.youtube.com/playlist?list=OLAK5uy_abc1234567'),
    { kind: 'youtube', id: 'OLAK5uy_abc1234567' },
  );
  assert.deepEqual(parsePlaylistLink('PL1234567890abc'), {
    kind: 'youtube',
    id: 'PL1234567890abc',
  });
  assert.equal(parsePlaylistLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parsePlaylistLink('not a link at all'), null);
});

// ------------------------------------------------------- spotify extraction

test('parseSpotifyEmbed reads __NEXT_DATA__ entity.trackList', () => {
  const data = {
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              name: 'chill vibes',
              trackList: [
                { title: 'midnight city', subtitle: 'm83', duration: 244000 },
                { title: 'solar sailer', subtitle: 'daft punk', duration: 163000 },
                { subtitle: 'no title, skipped', duration: 1000 },
              ],
            },
          },
        },
      },
    },
  };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
  const parsed = parseSpotifyEmbed(html);
  assert.equal(parsed?.name, 'chill vibes');
  assert.deepEqual(parsed?.entries, [
    { title: 'midnight city', artist: 'm83', durationSec: 244 },
    { title: 'solar sailer', artist: 'daft punk', durationSec: 163 },
  ]);
  assert.equal(parsed?.truncated, false);
});

test('parseSpotifyEmbed returns null when the page has no track data', () => {
  assert.equal(parseSpotifyEmbed('<html><body>login wall</body></html>'), null);
  assert.equal(
    parseSpotifyEmbed('<script id="__NEXT_DATA__">{broken json</script>'),
    null,
  );
});

// --------------------------------------------------------- apple extraction

test('parseApplePage reads serialized-server-data track lockups + json-ld name', () => {
  const ssd = [
    {
      data: {
        sections: [
          {
            items: [
              { title: 'levitating', artistName: 'dua lipa', duration: 203000 },
              { title: 'blinding lights', artistName: 'the weeknd', duration: 202000 },
              { title: 'a header, no duration key', artistName: 'nobody' },
            ],
          },
        ],
      },
    },
  ];
  const ld = { '@type': 'MusicPlaylist', name: "today's hits", track: [] };
  const html =
    `<script type="application/ld+json">${JSON.stringify(ld)}</script>` +
    `<script id="serialized-server-data" type="application/json">${JSON.stringify(ssd)}</script>`;
  const parsed = parseApplePage(html);
  assert.equal(parsed?.name, "today's hits");
  assert.deepEqual(parsed?.entries, [
    { title: 'levitating', artist: 'dua lipa', durationSec: 203 },
    { title: 'blinding lights', artist: 'the weeknd', durationSec: 202 },
  ]);
});

test('parseApplePage falls back to json-ld tracks with iso durations', () => {
  const ld = {
    '@type': 'MusicPlaylist',
    name: 'workout mix',
    track: [
      { '@type': 'MusicRecording', name: 'stronger', duration: 'PT5M12S' },
      { '@type': 'MusicRecording', name: 'eye of the tiger', duration: 'PT4M5S' },
    ],
  };
  const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const parsed = parseApplePage(html);
  assert.equal(parsed?.name, 'workout mix');
  assert.deepEqual(parsed?.entries, [
    { title: 'stronger', artist: '', durationSec: 312 },
    { title: 'eye of the tiger', artist: '', durationSec: 245 },
  ]);
  assert.equal(parseApplePage('<html>no data</html>'), null);
});

// ------------------------------------------------------- youtube extraction

test('parseYouTubePlaylistPage builds direct tracks from ytInitialData', () => {
  const data = {
    header: {
      playlistHeaderRenderer: { title: { simpleText: 'lofi beats' } },
    },
    contents: {
      playlistVideoListRenderer: {
        contents: [
          {
            playlistVideoRenderer: {
              videoId: 'dQw4w9WgXcQ',
              title: { runs: [{ text: 'never gonna give you up' }] },
              shortBylineText: { runs: [{ text: 'rick astley' }] },
              lengthText: { simpleText: '3:33' },
              isPlayable: true,
            },
          },
          {
            playlistVideoRenderer: {
              videoId: 'abc12345678',
              title: { simpleText: 'topic upload' },
              shortBylineText: { runs: [{ text: 'some artist - Topic' }] },
              lengthSeconds: '245',
              isPlayable: true,
            },
          },
          {
            playlistVideoRenderer: {
              videoId: 'priv1234567',
              title: { simpleText: '[Private video]' },
              isPlayable: false,
            },
          },
          {
            // duplicate of the first, must dedupe
            playlistVideoRenderer: {
              videoId: 'dQw4w9WgXcQ',
              title: { runs: [{ text: 'never gonna give you up' }] },
              isPlayable: true,
            },
          },
        ],
      },
    },
  };
  const html = `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
  const parsed = parseYouTubePlaylistPage(html);
  assert.equal(parsed?.name, 'lofi beats');
  assert.equal(parsed?.skippedUnplayable, 1);
  assert.equal(parsed?.directTracks?.length, 2);
  assert.deepEqual(parsed?.directTracks?.[0], {
    id: 'yt_dQw4w9WgXcQ',
    title: 'never gonna give you up',
    artist: 'rick astley',
    duration: 213,
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    source: 'youtube',
    sourceId: 'dQw4w9WgXcQ',
  });
  assert.equal(parsed?.directTracks?.[1].artist, 'some artist');
  assert.equal(parsed?.directTracks?.[1].duration, 245);
  assert.equal(parsed?.partial, false);
  assert.equal(parseYouTubePlaylistPage('<html>consent wall</html>'), null);

  // A continuation marker means the page withheld the rest of the list.
  const partialData = {
    contents: [
      {
        playlistVideoRenderer: {
          videoId: 'dQw4w9WgXcQ',
          title: { simpleText: 'one' },
          isPlayable: true,
        },
      },
      { continuationItemRenderer: { trigger: 'CONTINUATION_TRIGGER_ON_ITEM_SHOWN' } },
    ],
  };
  const partial = parseYouTubePlaylistPage(
    `<script>var ytInitialData = ${JSON.stringify(partialData)};</script>`,
  );
  assert.equal(partial?.partial, true);
  assert.equal(partial?.directTracks?.length, 1);
});

// ------------------------------------------------------------------- files

test('parseImportFile reads exportify csv with quoted commas', () => {
  const csv = [
    'Track URI,Track Name,Artist Name(s),Album Name,Track Duration (ms)',
    'spotify:track:1,"hello, goodbye","the beatles, someone",magical mystery tour,207000',
    'spotify:track:2,come together,the beatles,abbey road,259000',
  ].join('\n');
  const parsed = parseImportFile('my-playlist.csv', csv);
  assert.equal(parsed.name, 'my playlist');
  assert.deepEqual(parsed.entries, [
    { title: 'hello, goodbye', artist: 'the beatles, someone', durationSec: 207 },
    { title: 'come together', artist: 'the beatles', durationSec: 259 },
  ]);
});

test('splitCsvLine handles escaped quotes', () => {
  assert.deepEqual(splitCsvLine('a,"say ""hi""",c'), ['a', 'say "hi"', 'c']);
});

test('parseImportFile reads spotify data-export json', () => {
  const json = JSON.stringify({
    playlists: [
      {
        name: 'road trip',
        items: [
          { track: { trackName: 'take it easy', artistName: 'eagles' } },
          { track: { trackName: 'go your own way', artistName: 'fleetwood mac' } },
          { localTrack: { trackName: 'ignored shape' } },
        ],
      },
    ],
  });
  const parsed = parseImportFile('Playlist1.json', json);
  assert.equal(parsed.name, 'road trip');
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].title, 'take it easy');
});

test('parseImportFile reads generic json arrays and wrappers', () => {
  const arr = JSON.stringify([
    { title: 'one', artist: 'a' },
    { name: 'two', artists: [{ name: 'b' }, { name: 'c' }] },
    'd - three',
  ]);
  const parsed = parseImportFile('songs.json', arr);
  assert.deepEqual(
    parsed.entries.map((e) => [e.title, e.artist]),
    [
      ['one', 'a'],
      ['two', 'b, c'],
      ['three', 'd'],
    ],
  );

  const wrapped = JSON.stringify({
    name: 'wrapped mix',
    tracks: [{ trackName: 'x', artistName: 'y', durationMs: 180000 }],
  });
  const parsed2 = parseImportFile('whatever.json', wrapped);
  assert.equal(parsed2.name, 'wrapped mix');
  assert.equal(parsed2.entries[0].durationSec, 180);
});

test('parseImportFile reads m3u EXTINF lines', () => {
  const m3u = [
    '#EXTM3U',
    '#EXTINF:213,rick astley - never gonna give you up',
    'https://example.com/a.mp3',
    '#EXTINF:-1,daft punk – around the world',
    '/music/around.mp3',
  ].join('\n');
  const parsed = parseImportFile('mix.m3u', m3u);
  assert.deepEqual(parsed.entries, [
    { title: 'never gonna give you up', artist: 'rick astley', durationSec: 213 },
    { title: 'around the world', artist: 'daft punk', durationSec: undefined },
  ]);
});

test('parseImportFile reads plain artist - title lines, commas included', () => {
  const text = [
    'earth, wind & fire - september',
    'the beatles — come together',
    'just a title',
    '# a comment line',
    'https://example.com/not-a-track',
  ].join('\n');
  const parsed = parseImportFile('list.txt', text);
  assert.deepEqual(
    parsed.entries.map((e) => [e.title, e.artist]),
    [
      ['september', 'earth, wind & fire'],
      ['come together', 'the beatles'],
      ['just a title', ''],
    ],
  );
});

test('parseImportFile rejects empty and trackless files honestly', () => {
  assert.throws(() => parseImportFile('x.txt', '   '), /empty/);
  assert.throws(() => parseImportFile('x.json', '{"nope": true}'), /couldn't find/);
  assert.throws(() => parseImportFile('x.json', '{broken'), /parkour/);
});

test('parseArtistTitleLine splits on dashes and skips junk', () => {
  assert.deepEqual(parseArtistTitleLine('- artist - title'), {
    title: 'title',
    artist: 'artist',
  });
  assert.equal(parseArtistTitleLine('#EXTINF:123,foo'), null);
  assert.equal(parseArtistTitleLine('   '), null);
});

// ---------------------------------------------------------------- matching

function fakeTrack(id: string, duration = 200): Track {
  return {
    id: `yt_${id}`,
    title: `track ${id}`,
    artist: 'someone',
    duration,
    thumbnail: '',
    source: 'youtube',
    sourceId: id,
  };
}

test('matchTracks matches, reports ghosts, dedupes and reports progress', async () => {
  const entries: ImportEntry[] = [
    { title: 'one', artist: 'a' },
    { title: 'missing', artist: 'b' },
    { title: 'one again', artist: 'a' },
  ];
  const progress: number[] = [];
  const result = await matchTracks(
    entries,
    async (query) => {
      if (query.includes('missing')) return [];
      return [fakeTrack('sameid12345')];
    },
    { onProgress: (p) => progress.push(p.done), concurrency: 1 },
  );
  assert.equal(result.matched.length, 1); // deduped by id
  assert.deepEqual(result.unmatched, [{ title: 'missing', artist: 'b' }]);
  assert.equal(result.cancelled, false);
  assert.equal(progress[progress.length - 1], 3);
});

test('matchTracks prefers a duration-close result over the first', async () => {
  const result = await matchTracks(
    [{ title: 'song', artist: 'a', durationSec: 180 }],
    async () => [fakeTrack('longversion', 600), fakeTrack('rightlength', 183)],
  );
  assert.equal(result.matched[0].sourceId, 'rightlength');
});

test('matchTracks caps at 200 and flags truncation', async () => {
  const entries = Array.from({ length: MAX_ENTRIES + 50 }, (_, i) => ({
    title: `song ${i}`,
    artist: 'a',
  }));
  let searches = 0;
  const result = await matchTracks(entries, async () => {
    searches++;
    return [fakeTrack(`id${searches}`.padEnd(11, 'x'))];
  });
  assert.equal(searches, MAX_ENTRIES);
  assert.equal(result.truncated, true);
  assert.equal(result.matched.length, MAX_ENTRIES);
});

test('matchTracks cancellation leaves the rest as ghosts', async () => {
  const entries = Array.from({ length: 10 }, (_, i) => ({
    title: `song ${i}`,
    artist: 'a',
  }));
  const signal = { aborted: false };
  const result = await matchTracks(
    entries,
    async (query) => {
      if (query.includes('song 2')) signal.aborted = true;
      return [fakeTrack(query.replace(/\D/g, '').padStart(11, '0'))];
    },
    { signal, concurrency: 1 },
  );
  assert.equal(result.cancelled, true);
  assert.equal(result.matched.length, 3);
  assert.equal(result.unmatched.length, 7);
});

test('matchTracks counts search failures as ghosts, not crashes', async () => {
  const result = await matchTracks(
    [{ title: 'boom', artist: 'a' }],
    async () => {
      throw new Error('daemon said no');
    },
  );
  assert.equal(result.matched.length, 0);
  assert.equal(result.unmatched.length, 1);
  assert.equal(result.searchFailures, 1);
});

// ----------------------------------------------------------------- folders

test('localTrackFromScan builds a local track with filename fallback', () => {
  assert.deepEqual(
    localTrackFromScan({
      path: '/home/ds/Music/daft punk - around the world.mp3',
      name: 'daft punk - around the world.mp3',
      title: '',
      artist: '',
      size: 123,
    }),
    {
      id: 'local-/home/ds/Music/daft punk - around the world.mp3',
      title: 'around the world',
      artist: 'daft punk',
      duration: 0,
      thumbnail: '',
      source: 'local',
      sourceId: '',
      localPath: '/home/ds/Music/daft punk - around the world.mp3',
    },
  );
  // platform.scanFolder defaults: title = file name, artist = 'unknown artist'
  const defaulted = localTrackFromScan({
    path: '/music/boards of canada - roygbiv.mp3',
    name: 'boards of canada - roygbiv.mp3',
    title: 'boards of canada - roygbiv.mp3',
    artist: 'unknown artist',
    size: 1,
  });
  assert.equal(defaulted.title, 'roygbiv');
  assert.equal(defaulted.artist, 'boards of canada');

  const tagged = localTrackFromScan({
    path: '/music/x.flac',
    name: 'x.flac',
    title: 'real title',
    artist: 'real artist',
    size: 1,
  });
  assert.equal(tagged.title, 'real title');
  assert.equal(tagged.artist, 'real artist');
});

test('folderNameFromPath takes the basename', () => {
  assert.equal(folderNameFromPath('/home/ds/Music/chill/'), 'chill');
  assert.equal(folderNameFromPath('~/Music/chill'), 'chill');
  assert.equal(folderNameFromPath('~'), 'local folder');
  assert.equal(folderNameFromPath('/'), 'local folder');
});
