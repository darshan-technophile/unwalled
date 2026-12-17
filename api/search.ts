import ytSearch from 'yt-search';
import play from 'play-dl';

export default async function handler(req: any, res: any) {
  const { q = '', source = 'all', limit = '25' } = req.query;
  const query = String(q).trim();
  const limitNum = Math.min(parseInt(String(limit), 10) || 25, 50);

  const results = { tracks: [], albums: [], artists: [], provider: source };

  if (!query) {
    return res.json(results);
  }

  try {
    // YouTube search
    if (source === 'all' || source === 'youtube') {
      try {
        const ytResults = await (ytSearch as any)({ query, page: 1 });
        const ytTracks = (ytResults?.videos || [])
          .slice(0, source === 'youtube' ? limitNum : 12)
          .map((v: any) => ({
            id: `yt_${v.videoId}`,
            title: v.title,
            artist: v.author?.name || 'YouTube Creator',
            album: 'YouTube Music',
            duration: v.duration?.seconds || 210,
            thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            source: 'youtube',
            sourceId: v.videoId,
            streamUrl: `/api/stream?id=yt_${v.videoId}&source=youtube&sourceId=${v.videoId}&title=${encodeURIComponent(v.title)}&artist=${encodeURIComponent(v.author?.name || '')}`,
            bitrate: '320kbps (Full Master)',
            playCount: v.views || 100000,
          }));
        results.tracks.push(...ytTracks);
      } catch (err) {
        console.warn('YouTube search failed:', err);
      }
    }

    // SoundCloud search
    if (source === 'all' || source === 'soundcloud') {
      try {
        const cid = await play.getFreeClientID();
        const scResp = await fetch(
          `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${cid}&limit=${source === 'soundcloud' ? limitNum : 12}`
        );
        if (scResp.ok) {
          const scData = await scResp.json();
          const scTracks = (scData.collection || []).map((t: any) => {
            const artwork = t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : (t.user?.avatar_url || null);
            return {
              id: `sc_${t.id}`,
              title: t.title,
              artist: t.user?.username || 'SoundCloud Artist',
              album: t.genre || 'SoundCloud Stream',
              duration: Math.round((t.duration || 0) / 1000) || 200,
              thumbnail: artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
              source: 'soundcloud',
              sourceId: String(t.id),
              streamUrl: `/api/stream?id=sc_${t.id}&source=soundcloud&sourceId=${t.id}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.user?.username || '')}`,
              bitrate: '192kbps (SoundCloud HQ)',
              playCount: t.playback_count || 50000,
            };
          });
          results.tracks.push(...scTracks);
        }
      } catch (err) {
        console.warn('SoundCloud search failed:', err);
      }
    }

    return res.json(results);
  } catch (err) {
    console.error('Search error:', err);
    return res.status(500).json({ error: 'Search failed', results });
  }
}
