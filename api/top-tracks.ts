import ytSearch from 'yt-search';
import play from 'play-dl';

async function fetchYouTubeTrending(limit: number): Promise<any[]> {
  try {
    const ytResults = await (ytSearch as any)({ query: 'trending music', page: 1 });
    return (ytResults?.videos || []).slice(0, limit).map((v: any) => ({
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
  } catch (e) {
    console.warn('YouTube trending failed:', e);
    return [];
  }
}

async function fetchSoundCloudTrending(limit: number): Promise<any[]> {
  try {
    const cid = await play.getFreeClientID();
    const resp = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=trending&client_id=${cid}&limit=${limit}`
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.collection || []).map((t: any) => {
      const artwork = t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : (t.user?.avatar_url || null);
      return {
        id: `sc_${t.id}`,
        title: t.title,
        artist: t.user?.username || 'SoundCloud Artist',
        album: t.genre || 'SoundCloud Trending',
        duration: Math.round((t.duration || 0) / 1000) || 200,
        thumbnail: artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
        source: 'soundcloud',
        sourceId: String(t.id),
        streamUrl: `/api/stream?id=sc_${t.id}&source=soundcloud&sourceId=${t.id}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.user?.username || '')}`,
        bitrate: '192kbps (SoundCloud HQ)',
        playCount: t.playback_count || 50000,
      };
    });
  } catch (e) {
    console.warn('SoundCloud trending failed:', e);
    return [];
  }
}

export default async function handler(_req: any, res: any) {
  const limitPerSource = 12;
  const tracks: any[] = [];
  try {
    const ytTracks = await fetchYouTubeTrending(limitPerSource);
    tracks.push(...ytTracks);
  } catch (err) {
    console.warn('YouTube trending failed:', err);
  }
  try {
    const scTracks = await fetchSoundCloudTrending(limitPerSource);
    tracks.push(...scTracks);
  } catch (err) {
    console.warn('SoundCloud trending failed:', err);
  }
  if (tracks.length > 0) {
    return res.json({ tracks });
  }
  return res.json({ tracks: [] });
}
