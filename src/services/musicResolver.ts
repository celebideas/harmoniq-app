import { Song, SongPrediction, UserPlaylist } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';

/**
 * Extracts YouTube video ID from various URL formats or raw 11-char ID
 */
export function extractYouTubeVideoId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();

  // youtu.be/<id>
  const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch) return shortMatch[1];

  // watch?v=<id>
  const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch) return watchMatch[1];

  // embed/<id> or shorts/<id>
  const embedMatch = trimmed.match(/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch) return embedMatch[1];

  // Exactly 11 chars alphanumeric/underscore/dash
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Clean up title from YouTube noise
 */
function cleanSongTitle(rawTitle: string): { artist: string; title: string } {
  let cleaned = rawTitle
    .replace(/\(Official.*?\)/gi, '')
    .replace(/\[Official.*?\]/gi, '')
    .replace(/\(Video.*?\)/gi, '')
    .replace(/\[Video.*?\]/gi, '')
    .replace(/\(Audio.*?\)/gi, '')
    .replace(/\[Audio.*?\]/gi, '')
    .replace(/\(Lyric.*?\)/gi, '')
    .replace(/\[Lyric.*?\]/gi, '')
    .replace(/\(Visualizer.*?\)/gi, '')
    .replace(/\[Visualizer.*?\]/gi, '')
    .replace(/4K Remaster(?:ed)?/gi, '')
    .replace(/HD/gi, '')
    .replace(/HQ/gi, '')
    .trim();

  if (cleaned.includes(' - ')) {
    const parts = cleaned.split(' - ');
    const artist = parts[0].trim();
    const title = parts.slice(1).join(' - ').trim();
    return { artist, title };
  } else if (cleaned.includes(': ')) {
    const parts = cleaned.split(': ');
    const artist = parts[0].trim();
    const title = parts.slice(1).join(': ').trim();
    return { artist, title };
  }

  return { artist: 'Bilinmeyen Sanatçı', title: cleaned || rawTitle };
}

export interface ITunesAudioResult {
  audioUrl?: string;
  coverUrl?: string;
  artist?: string;
  title?: string;
  album?: string;
  durationSeconds?: number;
  genre?: string;
  isExplicit?: boolean;
}

// Module-level in-memory audio resolution caches for 0ms repeat & prefetched playback
const ytIdCache = new Map<string, string | null>();
const appleAudioCache = new Map<string, ITunesAudioResult | null>();
const ytInFlight = new Map<string, Promise<string | null>>();
const appleInFlight = new Map<string, Promise<ITunesAudioResult | null>>();

function buildTrackCacheKey(artist: string, title: string): string {
  return `${(artist || '').trim().toLowerCase()}::${(title || '').trim().toLowerCase()}`;
}

export function getCachedYouTubeVideoId(artist: string, title: string): string | null | undefined {
  const key = buildTrackCacheKey(artist, title);
  return ytIdCache.has(key) ? ytIdCache.get(key) : undefined;
}

export function getCachedAppleAudio(artist: string, title: string): ITunesAudioResult | null | undefined {
  const key = buildTrackCacheKey(artist, title);
  if (appleAudioCache.has(key)) return appleAudioCache.get(key);
  const queryKey = `${artist} ${title}`.trim().toLowerCase();
  return appleAudioCache.has(queryKey) ? appleAudioCache.get(queryKey) : undefined;
}

/**
 * Fetch YouTube Video ID via backend search endpoint with 0ms in-memory cache and 2.5s timeout.
 * Ensures songs stream their FULL complete version without hanging track switches.
 */
export async function fetchYouTubeVideoIdForSong(artist: string, title: string): Promise<string | null> {
  const query = `${artist} ${title}`.trim();
  if (!query) return null;

  const cacheKey = buildTrackCacheKey(artist, title);
  if (ytIdCache.has(cacheKey)) {
    return ytIdCache.get(cacheKey) ?? null;
  }

  const existingPromise = ytInFlight.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<string | null> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`/api/youtube-search?q=${encodeURIComponent(query)}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const videoId: string | null = data.videoId || null;
        ytIdCache.set(cacheKey, videoId);
        return videoId;
      }
      ytIdCache.set(cacheKey, null);
    } catch (err: any) {
      // Only cache non-abort failures; allow retry later if timed out or transiently aborted
      if (err?.name !== 'AbortError') {
        ytIdCache.set(cacheKey, null);
      }
      console.info(
        '[ListenHub] YouTube search fallback triggered:',
        err?.name === 'AbortError' ? 'timeout (2.5s)' : err?.message
      );
    } finally {
      clearTimeout(timeoutId);
      ytInFlight.delete(cacheKey);
    }
    return null;
  })();

  ytInFlight.set(cacheKey, task);
  return task;
}

/**
 * Search iTunes Store for authentic song metadata, album artwork and explicit status
 * Uses in-memory cache keyed by normalized query / track key for 0ms repeat lookups.
 */
export async function searchITunesAudio(
  query: string,
  allowExplicit: boolean = true,
  cacheKeyOverride?: string
): Promise<ITunesAudioResult | null> {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return null;

  const primaryKey = cacheKeyOverride ? cacheKeyOverride.toLowerCase() : normalizedQuery;
  if (appleAudioCache.has(primaryKey)) {
    return appleAudioCache.get(primaryKey) ?? null;
  }
  if (appleAudioCache.has(normalizedQuery)) {
    const cached = appleAudioCache.get(normalizedQuery) ?? null;
    if (cacheKeyOverride) appleAudioCache.set(primaryKey, cached);
    return cached;
  }

  const inFlightKey = `${primaryKey}::${allowExplicit ? '1' : '0'}`;
  const existingPromise = appleInFlight.get(inFlightKey);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<ITunesAudioResult | null> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    try {
      // 1. Try global or Turkish store
      let url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=6`;
      let res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=TR&entity=song&limit=6`;
        res = await fetch(url, { signal: controller.signal });
      }

      if (!res.ok) {
        appleAudioCache.set(primaryKey, null);
        return null;
      }
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        // Prioritize explicit (original studio) track if allowed; otherwise prefer non-explicit
        let item = data.results[0];
        if (allowExplicit) {
          const explicitMatch = data.results.find((r: any) => r.trackExplicitness === 'explicit');
          if (explicitMatch) item = explicitMatch;
        } else {
          const cleanMatch = data.results.find((r: any) => r.trackExplicitness !== 'explicit');
          if (cleanMatch) item = cleanMatch;
        }

        const isExplicit = item.trackExplicitness === 'explicit';
        const resolvedTitle = allowExplicit || !item.trackCensoredName ? item.trackName : item.trackCensoredName;

        const artwork = item.artworkUrl100
          ? item.artworkUrl100.replace('100x100bb', '600x600bb')
          : undefined;

        const result: ITunesAudioResult = {
          audioUrl: item.previewUrl,
          coverUrl: artwork,
          artist: item.artistName,
          title: resolvedTitle,
          album: item.collectionName || 'Single',
          durationSeconds: Math.round((item.trackTimeMillis || 240000) / 1000),
          genre: item.primaryGenreName || 'Hip-Hop / Rock / Pop',
          isExplicit,
        };
        appleAudioCache.set(primaryKey, result);
        appleAudioCache.set(normalizedQuery, result);
        return result;
      }
      appleAudioCache.set(primaryKey, null);
    } catch (err: any) {
      console.info('[ListenHub Sync Diagnostic] searchITunesAudio exception:', {
        query,
        message: err?.message,
      });
    } finally {
      clearTimeout(timeoutId);
      appleInFlight.delete(inFlightKey);
    }
    return null;
  })();

  appleInFlight.set(inFlightKey, task);
  return task;
}

/**
 * Resolve a song's playable audio source with 0ms memory cache hit and parallel YouTube + Apple Music race.
 * Whichever returns a valid playable source first wins immediately, while both populate caches.
 */
export async function resolvePlayableAudioParallel(song: Song): Promise<Song> {
  if (!song) return song;
  if (song.youtubeVideoId) return song;

  const artist = (song.artist || '').trim();
  const title = (song.title || '').trim();
  if (!artist || !title) return song;

  const trackKey = buildTrackCacheKey(artist, title);

  // 1. Instant 0ms memory cache check
  const cachedYt = ytIdCache.get(trackKey);
  if (cachedYt) {
    return { ...song, youtubeVideoId: cachedYt };
  }
  const cachedApple = getCachedAppleAudio(artist, title);
  if (song.audioUrl || cachedApple?.audioUrl) {
    // Kick off YouTube lookup silently in background if not yet cached, without blocking playback
    if (!ytIdCache.has(trackKey)) {
      void fetchYouTubeVideoIdForSong(artist, title);
    }
    return {
      ...song,
      audioUrl: song.audioUrl || cachedApple?.audioUrl,
      coverUrl: song.coverUrl || cachedApple?.coverUrl,
    };
  }

  // 2. Both youtubeVideoId and audioUrl missing: launch YouTube & Apple Music in PARALLEL!
  const ytPromise = fetchYouTubeVideoIdForSong(artist, title).then((ytId) =>
    ytId ? ({ kind: 'yt' as const, ytId }) : null
  );
  const applePromise = searchITunesAudio(`${artist} ${title}`, true, trackKey).then((apple) =>
    apple?.audioUrl ? ({ kind: 'apple' as const, apple }) : null
  );

  // Race for the FIRST valid non-null playable source
  const winner = await new Promise<
    { kind: 'yt'; ytId: string } | { kind: 'apple'; apple: ITunesAudioResult } | null
  >((resolve) => {
    let settled = false;
    let remaining = 2;

    const handleResult = (
      res: { kind: 'yt'; ytId: string } | { kind: 'apple'; apple: ITunesAudioResult } | null
    ) => {
      if (settled) return;
      if (res) {
        settled = true;
        resolve(res);
        return;
      }
      remaining -= 1;
      if (remaining === 0) {
        settled = true;
        resolve(null);
      }
    };

    ytPromise.then(handleResult).catch(() => handleResult(null));
    applePromise.then(handleResult).catch(() => handleResult(null));
  });

  if (winner?.kind === 'yt') {
    return { ...song, youtubeVideoId: winner.ytId };
  }
  if (winner?.kind === 'apple') {
    return {
      ...song,
      audioUrl: winner.apple.audioUrl,
      coverUrl: song.coverUrl || winner.apple.coverUrl,
    };
  }
  return song;
}

/**
 * Silently warms ytIdCache and appleAudioCache for upcoming queue tracks.
 */
export function prefetchTrackAudioSources(song: Song | null): void {
  if (!song || !song.artist || !song.title) return;
  const trackKey = buildTrackCacheKey(song.artist, song.title);

  if (!song.youtubeVideoId && !ytIdCache.has(trackKey)) {
    void fetchYouTubeVideoIdForSong(song.artist, song.title);
  }
  if (!song.audioUrl && !appleAudioCache.has(trackKey)) {
    void searchITunesAudio(`${song.artist} ${song.title}`, true, trackKey);
  }
}

/**
 * Live catalog search returning complete playable Song objects
 * Merges Apple Music/iTunes global & TR catalogs and supports YouTube URLs.
 */
export async function searchTracks(
  query: string,
  limit: number = 12,
  allowExplicit: boolean = true
): Promise<Song[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const results: Song[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (song: Song) => {
    const key = `${song.artist.trim().toLowerCase()}::${song.title.trim().toLowerCase()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    results.push(song);
  };

  // Direct YouTube link support
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    try {
      const resolved = await resolveMusicLinkOrQuery(trimmed, allowExplicit);
      pushUnique(resolved);
    } catch {
      // fallback to catalog search below
    }
  }

  const fetchCatalog = async (countryParam: string) => {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=${limit}${countryParam}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.results) ? data.results : [];
    } catch {
      return [];
    }
  };

  const [trItems, globalItems] = await Promise.all([
    fetchCatalog('&country=TR'),
    fetchCatalog(''),
  ]);

  const combined = [...trItems, ...globalItems];
  const gradients = [
    'from-purple-600 via-fuchsia-700 to-indigo-950',
    'from-indigo-600 via-purple-800 to-zinc-950',
    'from-rose-600 via-pink-800 to-zinc-950',
    'from-emerald-600 via-teal-800 to-zinc-950',
    'from-amber-600 via-orange-800 to-zinc-950',
  ];

  combined.forEach((item: any, idx: number) => {
    if (!item?.trackName || !item?.artistName) return;
    const isExplicit = item.trackExplicitness === 'explicit';
    const resolvedTitle =
      allowExplicit || !item.trackCensoredName ? item.trackName : item.trackCensoredName;
    const artwork = item.artworkUrl100
      ? item.artworkUrl100.replace('100x100bb', '600x600bb')
      : item.artworkUrl60;
    const durationSec = Math.max(30, Math.round((item.trackTimeMillis || 210000) / 1000));
    const releaseYear = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) || 2024 : 2024;

    pushUnique({
      id: `itunes-track-${item.trackId}`,
      title: resolvedTitle,
      artist: item.artistName,
      album: item.collectionName || 'Single',
      genre: item.primaryGenreName || 'Pop',
      rawMediaTitle: `${item.artistName} - ${resolvedTitle}`,
      coverUrl: artwork,
      coverGradient: gradients[idx % gradients.length],
      durationSeconds: durationSec,
      bpm: 112,
      keyNote: 'A Minor',
      releaseYear,
      catalogNumber: `IT-${item.trackId}`,
      soundType: 'indie',
      audioUrl: item.previewUrl,
      isExplicit,
      timelineMarkers: buildDynamicTimelineMarkers(durationSec, item.primaryGenreName),
    });
  });

  return results.slice(0, limit);
}

/**
 * Real-time Predictions / Autocomplete
 * Supports:
 * 1) Artist Profile Detection (e.g. "Joyner Lucas" -> returns Artist Profile Card + top predicted tracks)
 * 2) Song Predictions with Explicit [E] badges
 * 3) Direct URL detection
 */
export async function getSongPredictions(
  query: string,
  allowExplicit: boolean = true
): Promise<SongPrediction[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const results: SongPrediction[] = [];

  // 1. Check if it's a URL
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId || trimmed.includes('youtube.com') || trimmed.includes('youtu.be') || trimmed.includes('music.youtube')) {
    results.push({
      id: `yt-predict-${ytId || 'link'}`,
      title: 'YouTube Music Canlı Bağlantısı',
      artist: ytId ? `ID: ${ytId} (Canlı Odaya Bağla)` : 'Yapıştırılan linki canlı odaya bağla',
      album: 'YouTube Music Akışı',
      coverUrl: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined,
      source: 'youtube',
      youtubeVideoId: ytId || undefined,
    });
  }

  // 2. Check for Artist Profile via iTunes musicArtist
  try {
    const artistRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=musicArtist&limit=1`
    );
    if (artistRes.ok) {
      const artistData = await artistRes.json();
      if (artistData.results && artistData.results.length > 0) {
        const a = artistData.results[0];
        // Only show artist profile if search query strongly matches artist name
        if (
          a.artistName.toLowerCase().includes(trimmed.toLowerCase()) ||
          trimmed.toLowerCase().includes(a.artistName.toLowerCase())
        ) {
          results.push({
            id: `artist-${a.artistId}`,
            title: a.artistName,
            artist: `Sanatçı Profili · ${a.primaryGenreName || 'Müzik'}`,
            album: 'Tüm Hitleri & Canlı Sanatçı Radyosu',
            isArtistProfile: true,
            genre: a.primaryGenreName,
            source: 'artist',
          });
        }
      }
    }
  } catch (e: any) {
    console.info('[ListenHub Sync Diagnostic] Artist prediction exception:', {
      query: trimmed,
      message: e?.message,
    });
  }

  // 3. Quick check against local sample songs
  const matchedSamples = SAMPLE_SONGS.filter(
    (s) =>
      s.title.toLowerCase().includes(trimmed.toLowerCase()) ||
      s.artist.toLowerCase().includes(trimmed.toLowerCase())
  );
  matchedSamples.forEach((s) => {
    results.push({
      id: s.id,
      title: s.title,
      artist: s.artist,
      album: s.album,
      coverUrl: s.coverUrl,
      previewUrl: s.audioUrl,
      isExplicit: false,
      durationSeconds: s.durationSeconds,
      genre: s.genre,
      source: 'preset',
    });
  });

  // 4. Query iTunes API for song suggestions with explicit metadata
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=6`
    );
    if (res.ok) {
      const data = await res.json();
      if (data.results) {
        data.results.forEach((item: any) => {
          const isExplicit = item.trackExplicitness === 'explicit';
          const title = allowExplicit || !item.trackCensoredName ? item.trackName : item.trackCensoredName;
          const artwork = item.artworkUrl100
            ? item.artworkUrl100.replace('100x100bb', '600x600bb')
            : item.artworkUrl60;

          // Deduplicate
          if (
            !results.some(
              (r) =>
                r.title.toLowerCase() === title.toLowerCase() &&
                r.artist.toLowerCase() === item.artistName.toLowerCase()
            )
          ) {
            results.push({
              id: `itunes-${item.trackId}`,
              title,
              artist: item.artistName,
              album: item.collectionName || 'Single',
              coverUrl: artwork,
              previewUrl: item.previewUrl,
              isExplicit,
              durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
              genre: item.primaryGenreName,
              source: 'apple_music',
            });
          }
        });
      }
    }
  } catch (err: any) {
    console.info('[ListenHub Sync Diagnostic] Prediction search exception:', {
      query: trimmed,
      message: err?.message,
    });
  }

  return results.slice(0, 7);
}

/**
 * Primary resolver that takes any YouTube / YouTube Music URL,
 * Spotify link, Direct MP3/M4A audio link, or Song Title/Artist,
 * and produces a fully playable Song entity.
 * Automatically resolves FULL YouTube audio/video stream (NO 30s demo!).
 */
export async function resolveMusicLinkOrQuery(
  input: string,
  allowExplicit: boolean = true
): Promise<Song> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Lütfen geçerli bir şarkı linki veya parça ismi giriniz.');
  }

  const ytVideoId = extractYouTubeVideoId(trimmed);

  // CASE 1: YouTube / YouTube Music Link or ID
  if (ytVideoId) {
    let ytTitle = 'YouTube Music Parçası';
    let ytAuthor = 'YouTube Music';
    let ytThumb = `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytVideoId}&format=json`;
      const oembedRes = await fetch(oembedUrl);
      if (oembedRes.ok) {
        const oembedData = await oembedRes.json();
        ytTitle = oembedData.title || ytTitle;
        ytAuthor = oembedData.author_name || ytAuthor;
        if (oembedData.thumbnail_url) {
          ytThumb = oembedData.thumbnail_url;
        }
      }
    } catch (e: any) {
      console.info('[ListenHub Sync Diagnostic] YouTube oEmbed exception:', {
        ytVideoId,
        message: e?.message,
      });
    }

    const parsed = cleanSongTitle(ytTitle);
    const resolvedArtist = parsed.artist !== 'Bilinmeyen Sanatçı' ? parsed.artist : ytAuthor;
    const resolvedTitle = parsed.title;

    const songId = `yt-${ytVideoId}`;
    const newSong: Song = {
      id: songId,
      title: resolvedTitle,
      artist: resolvedArtist,
      album: 'YouTube Music Akışı',
      genre: 'YouTube Music',
      rawMediaTitle: ytTitle,
      coverUrl: ytThumb,
      coverGradient: 'from-red-600 via-rose-900 to-black',
      durationSeconds: 245,
      bpm: 118,
      keyNote: 'Am',
      catalogNumber: `YTM-${ytVideoId.substring(0, 6).toUpperCase()}`,
      releaseYear: new Date().getFullYear(),
      soundType: 'rock',
      youtubeVideoId: ytVideoId,
      isExplicit: allowExplicit,
      timelineMarkers: [
        { second: 18, label: 'Giriş', emoji: '⚡' },
        { second: 65, label: 'Vokal / Ritim', emoji: '🎙️' },
        { second: 124, label: 'Nakarat / Zirve', emoji: '🔥' },
        { second: 180, label: 'Solo / Köprü', emoji: '🎸' },
        { second: 220, label: 'Kapanış', emoji: '✨' },
      ],
      lyrics: [
        { second: 0, text: `♪ [${resolvedArtist} - ${resolvedTitle}] ♪` },
        { second: 15, text: 'YouTube Music eşlemesi üzerinden tam sürüm canlı çalınıyor...' },
        { second: 60, text: 'Odadaki dinleyicilerle aynı anda canlı senkrondasınız.' },
        { second: 120, text: '♪ Nakarat ve Ritim Zirvesi ♪' },
        { second: 180, text: '♪ Solo Bölümü ♪' },
      ],
    };

    return newSong;
  }

  // CASE 2: Spotify Track URL (open.spotify.com/track/...)
  if (trimmed.includes('spotify.com/track/')) {
    try {
      const spotRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(trimmed)}`);
      if (spotRes.ok) {
        const spotData = await spotRes.json();
        const spotTitle = spotData.title || 'Spotify Parçası';
        const parsed = cleanSongTitle(spotTitle);
        const itunesMatch = await searchITunesAudio(spotTitle, allowExplicit);

        // Fetch full YouTube stream
        const ytIdMatch = await fetchYouTubeVideoIdForSong(parsed.artist, parsed.title);

        const newSong: Song = {
          id: `spot-${Date.now()}`,
          title: itunesMatch?.title || parsed.title,
          artist: itunesMatch?.artist || parsed.artist,
          album: itunesMatch?.album || 'Spotify Yayını',
          genre: itunesMatch?.genre || 'Pop / Rock',
          rawMediaTitle: spotTitle,
          coverUrl: itunesMatch?.coverUrl || spotData.thumbnail_url,
          coverGradient: 'from-emerald-700 via-teal-900 to-black',
          durationSeconds: itunesMatch?.durationSeconds || 210,
          bpm: 120,
          keyNote: 'C',
          catalogNumber: `SPT-${Date.now().toString().slice(-6)}`,
          releaseYear: new Date().getFullYear(),
          soundType: 'indie',
          youtubeVideoId: ytIdMatch || undefined,
          audioUrl: !ytIdMatch ? itunesMatch?.audioUrl : undefined,
          isExplicit: itunesMatch?.isExplicit ?? allowExplicit,
          timelineMarkers: [
            { second: 20, label: 'Giriş', emoji: '⚡' },
            { second: 70, label: 'Nakarat', emoji: '🔥' },
            { second: 140, label: 'Köprü', emoji: '✨' },
          ],
        };
        return newSong;
      }
    } catch (e: any) {
      console.info('[ListenHub Sync Diagnostic] Spotify oEmbed exception:', {
        input: trimmed,
        message: e?.message,
      });
    }
  }

  // CASE 3: Direct Audio File URL (mp3, m4a, aac, wav, ogg)
  if (
    trimmed.startsWith('http') &&
    (trimmed.includes('.mp3') ||
      trimmed.includes('.m4a') ||
      trimmed.includes('.aac') ||
      trimmed.includes('.wav') ||
      trimmed.includes('.ogg'))
  ) {
    const filename = trimmed.split('/').pop()?.split('?')[0] || 'Ses Dosyası';
    const cleanName = decodeURIComponent(filename).replace(/\.[^/.]+$/, '');
    const parsed = cleanSongTitle(cleanName);

    const newSong: Song = {
      id: `audio-${Date.now()}`,
      title: parsed.title || cleanName,
      artist: parsed.artist || 'Özel Ses Yayını',
      album: 'Doğrudan Akış',
      genre: 'Özel Akış',
      rawMediaTitle: cleanName,
      coverGradient: 'from-indigo-600 via-purple-900 to-neutral-950',
      durationSeconds: 200,
      bpm: 110,
      keyNote: 'Em',
      catalogNumber: `AUD-${Date.now().toString().slice(-6)}`,
      releaseYear: new Date().getFullYear(),
      soundType: 'rock',
      audioUrl: trimmed,
      timelineMarkers: [
        { second: 15, label: 'Başlangıç', emoji: '⚡' },
        { second: 60, label: 'Orta Kısım', emoji: '🔥' },
      ],
    };
    return newSong;
  }

  // CASE 4: Song Name / Artist Text Search (e.g. "Joyner Lucas", "Joyner Lucas Will", "Duman Haberin Yok")
  const itunesMatch = await searchITunesAudio(trimmed, allowExplicit);
  if (itunesMatch && itunesMatch.title) {
    // Resolve full YouTube video so there is NO 30-second demo limit!
    const ytVideo = await fetchYouTubeVideoIdForSong(itunesMatch.artist || '', itunesMatch.title);

    const newSong: Song = {
      id: `song-${Date.now()}`,
      title: itunesMatch.title,
      artist: itunesMatch.artist || 'Sanatçı',
      album: itunesMatch.album || 'Single',
      genre: itunesMatch.genre || 'Hip-Hop / Rock / Pop',
      rawMediaTitle: `${itunesMatch.artist} - ${itunesMatch.title}`,
      coverUrl: itunesMatch.coverUrl,
      coverGradient: 'from-amber-600 via-rose-900 to-neutral-950',
      durationSeconds: itunesMatch.durationSeconds || 240,
      bpm: 116,
      keyNote: 'Dm',
      catalogNumber: `ITN-${Date.now().toString().slice(-6)}`,
      releaseYear: new Date().getFullYear(),
      soundType: 'rock',
      // If YouTube video was resolved, stream FULL length from YouTube!
      youtubeVideoId: ytVideo || undefined,
      audioUrl: !ytVideo ? itunesMatch.audioUrl : undefined,
      isExplicit: itunesMatch.isExplicit ?? allowExplicit,
      timelineMarkers: [
        { second: 22, label: 'Giriş', emoji: '⚡' },
        { second: 75, label: 'Nakarat / Verse', emoji: '🔥' },
        { second: 130, label: 'Ritim / Melodi', emoji: '🎙️' },
        { second: 185, label: 'Kapanış', emoji: '✨' },
      ],
      lyrics: [
        { second: 0, text: `♪ [${itunesMatch.artist} - ${itunesMatch.title}] ♪` },
        { second: 20, text: 'Şarkı canlı akışa bağlandı ve tam sürüm çalıyor.' },
        { second: 75, text: '♪ Nakarat & Beat ♪' },
        { second: 130, text: '♪ Akış Zirvesi ♪' },
      ],
    };
    return newSong;
  }

  // Fallback: search YouTube directly for the raw text query
  let fallbackYtId: string | null = null;
  try {
    fallbackYtId = await fetchYouTubeVideoIdForSong('', trimmed);
  } catch {
    fallbackYtId = null;
  }

  const parsed = cleanSongTitle(trimmed);
  let appleAudioUrl: string | undefined = undefined;
  let appleCoverUrl: string | undefined = undefined;
  let resolvedArtist = parsed.artist;
  let resolvedTitle = parsed.title;
  let resolvedAlbum = 'Canlı Akış';
  let resolvedGenre = 'Müzik Akışı';
  let resolvedDuration = 210;

  // Seamless fallback to Apple Music API if YouTube video was not resolved
  if (!fallbackYtId) {
    try {
      const appleFallback = await searchITunesAudio(parsed.title || trimmed, allowExplicit);
      if (appleFallback) {
        appleAudioUrl = appleFallback.audioUrl;
        appleCoverUrl = appleFallback.coverUrl;
        if (appleFallback.artist) resolvedArtist = appleFallback.artist;
        if (appleFallback.title) resolvedTitle = appleFallback.title;
        if (appleFallback.album) resolvedAlbum = appleFallback.album;
        if (appleFallback.genre) resolvedGenre = appleFallback.genre;
        if (appleFallback.durationSeconds) resolvedDuration = appleFallback.durationSeconds;
      }
    } catch (appleErr) {
      console.info('[ListenHub] Apple Music fallback search notice:', appleErr);
    }
  }

  return {
    id: `custom-${Date.now()}`,
    title: resolvedTitle,
    artist: resolvedArtist,
    album: resolvedAlbum,
    genre: resolvedGenre,
    rawMediaTitle: `${resolvedArtist} - ${resolvedTitle}`,
    coverUrl: appleCoverUrl,
    coverGradient: 'from-emerald-700 via-zinc-900 to-black',
    durationSeconds: resolvedDuration,
    bpm: 115,
    keyNote: 'Am',
    catalogNumber: `CST-${Date.now().toString().slice(-6)}`,
    releaseYear: new Date().getFullYear(),
    soundType: 'rock',
    youtubeVideoId: fallbackYtId || undefined,
    audioUrl: appleAudioUrl,
    isExplicit: allowExplicit,
    timelineMarkers: buildDynamicTimelineMarkers(resolvedDuration, resolvedGenre),
    lyrics: buildSynchronizedLyrics(resolvedArtist, resolvedTitle, resolvedAlbum, resolvedDuration, resolvedGenre),
  };
}

/**
/**
 * Similar Artist & Genre cluster lookup to provide true endless recommendations
 */
const TURKISH_ROCK_ARTISTS = new Set([
  'duman',
  'mor ve ötesi',
  'perdenin ardındakiler',
  'pilli bebek',
  'kurban',
  'redd',
  'model',
  'dolu kadehi ters tut',
  'yüzyüzeyken konuşuruz',
  'adamlar',
  'madrigal',
  'manga',
  'dedublüman',
  'jakuzi',
  'she past away',
  'teoman',
  'şebnem ferah',
  'athena',
  'pentagram',
  'son feci bisiklet',
]);

const ARTIST_CLUSTERS: { [key: string]: string[] } = {
  // Turkish Rap / Hip-Hop
  ezhel: ['Uzi', 'Motive', 'Blok3', 'Lvbel C5', 'Murda', 'Şanışer', 'Ceza', 'Sagopa Kajmer'],
  uzi: ['Motive', 'Blok3', 'Lvbel C5', 'Cakal', 'Reckol', 'Batuflex', 'Ezhel', 'Heijan'],
  motive: ['Uzi', 'Blok3', 'Baneva', 'Lvbel C5', 'Ati242', 'Ezhel', 'Cakal'],
  blok3: ['Uzi', 'Motive', 'Lvbel C5', 'Cakal', 'Batuflex', 'Reckol', 'Sefo'],
  'lvbel c5': ['Blok3', 'Uzi', 'Cakal', 'Reckol', 'Batuflex', 'Motive', 'Sefo'],
  cakal: ['Reckol', 'Lvbel C5', 'Uzi', 'Blok3', 'Batuflex', 'Motive', 'Sefo'],
  sefo: ['Blok3', 'Cakal', 'Lvbel C5', 'Uzi', 'Murda', 'Edis', 'Reynmen'],
  ceza: ['Sagopa Kajmer', 'Şanışer', 'Gazapizm', 'Ezhel', 'Hayki', 'Allame', 'Defkhan'],
  'sagopa kajmer': ['Ceza', 'Kolera', 'Şanışer', 'Gazapizm', 'Ezhel', 'Hayki', 'Allame'],
  gazapizm: ['Şanışer', 'Ceza', 'Ezhel', 'Motive', 'Hey Douglas', 'No.1'],

  // Turkish Rock / Indie / Alternative / Grunge
  duman: ['Mor ve Ötesi', 'Adamlar', 'Teoman', 'Şebnem Ferah', 'Pilli Bebek', 'Kurban', 'Redd', 'Model', 'Athena', 'Madrigal', 'Dedublüman', 'Perdenin Ardındakiler', 'Jakuzi', 'She Past Away'],
  'mor ve ötesi': ['Duman', 'Teoman', 'Şebnem Ferah', 'Kurban', 'Pilli Bebek', 'Redd', 'Athena', 'Model', 'Adamlar', 'Madrigal'],
  'perdenin ardındakiler': ['Madrigal', 'Dedublüman', 'Dolu Kadehi Ters Tut', 'Yüzyüzeyken Konuşuruz', 'Adamlar', 'Duman'],
  'pilli bebek': ['Duman', 'Mor ve Ötesi', 'Kurban', 'Redd', 'Teoman', 'Şebnem Ferah'],
  kurban: ['Mor ve Ötesi', 'Duman', 'Pentagram', 'Şebnem Ferah', 'Pilli Bebek', 'Athena'],
  redd: ['Mor ve Ötesi', 'Duman', 'Teoman', 'Pilli Bebek', 'Model', 'Madrigal'],
  model: ['Şebnem Ferah', 'Teoman', 'Mor ve Ötesi', 'Duman', 'Madrigal', 'Redd'],
  'dolu kadehi ters tut': ['Yüzyüzeyken Konuşuruz', 'Adamlar', 'Madrigal', 'Perdenin Ardındakiler', 'Son Feci Bisiklet', 'Dedublüman'],
  'yüzyüzeyken konuşuruz': ['Dolu Kadehi Ters Tut', 'Adamlar', 'Perdenin Ardındakiler', 'Madrigal', 'Son Feci Bisiklet', 'Jakuzi'],
  adamlar: ['Duman', 'Mor ve Ötesi', 'Madrigal', 'Dolu Kadehi Ters Tut', 'Yüzyüzeyken Konuşuruz', 'Jakuzi'],
  madrigal: ['Perdenin Ardındakiler', 'Dedublüman', 'Adamlar', 'Dolu Kadehi Ters Tut', 'Yüzyüzeyken Konuşuruz', 'Duman'],
  manga: ['Mor ve Ötesi', 'Duman', 'Şebnem Ferah', 'Athena', 'Kurban', 'Model'],
  dedublüman: ['Perdenin Ardındakiler', 'Madrigal', 'Dolu Kadehi Ters Tut', 'Yüzyüzeyken Konuşuruz', 'Duman', 'Teoman'],
  teoman: ['Duman', 'Mor ve Ötesi', 'Şebnem Ferah', 'Pilli Bebek', 'Redd', 'Model'],
  'şebnem ferah': ['Duman', 'Mor ve Ötesi', 'Teoman', 'Model', 'Kurban', 'Redd'],
  athena: ['Duman', 'Mor ve Ötesi', 'Manga', 'Kurban', 'Teoman'],
  pentagram: ['Kurban', 'Şebnem Ferah', 'Duman', 'Mor ve Ötesi'],
  'son feci bisiklet': ['Dolu Kadehi Ters Tut', 'Yüzyüzeyken Konuşuruz', 'Adamlar', 'Madrigal', 'Perdenin Ardındakiler'],
  jakuzi: ['She Past Away', 'Adamlar', 'Madrigal', 'Mor ve Ötesi', 'Duman'],
  'she past away': ['Jakuzi', 'Mor ve Ötesi', 'Duman', 'Kurban', 'Redd'],

  // Turkish Pop / Acoustic / Classic
  tarkan: ['Mabel Matiz', 'Edis', 'Kenan Doğulu', 'Sertab Erener', 'Simge', 'Yalın', 'Murat Boz'],
  'mabel matiz': ['Melike Şahin', 'Sena Şener', 'Emir Can İğrek', 'Köfn', 'Tarkan', 'Zeynep Bastık'],
  simge: ['Zeynep Bastık', 'Edis', 'Mabel Matiz', 'Hande Yener', 'Gülşen', 'Aleyna Tilki'],
  edis: ['Zeynep Bastık', 'Simge', 'Mabel Matiz', 'Tarkan', 'Murat Boz', 'Sefo'],
  'zeynep bastık': ['Edis', 'Simge', 'Emir Can İğrek', 'Mabel Matiz', 'Köfn', 'Can Ozan'],
  'sezen aksu': ['Sertab Erener', 'Ajda Pekkan', 'Yıldız Tilbe', 'Levent Yüksel', 'Nazan Öncel', 'Mabel Matiz'],
  'melike şahin': ['Mabel Matiz', 'Gaye Su Akyol', 'Kalben', 'Sena Şener', 'Melek Mosso', 'Madrigal'],
  'emir can iğrek': ['Madrigal', 'Köfn', 'Sena Şener', 'Mabel Matiz', 'Dolu Kadehi Ters Tut', 'Can Ozan'],
  'barış manço': ['Cem Karaca', 'Erkin Koray', 'Moğollar', 'Selda Bağcan', 'Duman', 'MFÖ'],

  // International Hip-Hop / Rap
  logic: ['Joyner Lucas', 'J. Cole', 'Kendrick Lamar', 'Eminem', 'NF', 'Childish Gambino', 'Big Sean', 'Kid Cudi'],
  'joyner lucas': ['Logic', 'Eminem', 'NF', 'J. Cole', 'Kendrick Lamar', 'Tech N9ne', 'Denzel Curry'],
  eminem: ['Logic', 'Joyner Lucas', '50 Cent', 'Dr. Dre', 'Kendrick Lamar', 'NF', 'J. Cole'],
  'kendrick lamar': ['J. Cole', 'Drake', 'Travis Scott', 'Baby Keem', 'Tyler, The Creator', 'Schoolboy Q', 'Logic'],
  'j. cole': ['Kendrick Lamar', 'Logic', 'Drake', 'JID', 'Joey Bada$$', 'Big Sean', '21 Savage'],
  nf: ['Logic', 'Joyner Lucas', 'Eminem', 'Twenty One Pilots', 'Witt Lowry', 'Ivan B'],
  'travis scott': ['Drake', '21 Savage', 'Future', 'Metro Boomin', 'Playboi Carti', 'Don Toliver', 'Kendrick Lamar'],
  'kanye west': ['Kid Cudi', 'Jay-Z', 'Kendrick Lamar', 'Travis Scott', 'Pusha T', 'Tyler, The Creator'],
  drake: ['The Weeknd', 'Travis Scott', 'Kendrick Lamar', 'Post Malone', '21 Savage', 'J. Cole'],

  // International R&B / Pop / Electronic / Rock / Metal
  'the weeknd': ['Drake', 'Post Malone', 'Kendrick Lamar', 'Travis Scott', 'Bruno Mars', 'Dua Lipa'],
  'post malone': ['The Weeknd', 'Travis Scott', 'Khalid', 'Swae Lee', 'Drake', 'Justin Bieber'],
  'billie eilish': ['Lana Del Rey', 'Lorde', 'Olivia Rodrigo', 'Clairo', 'Gracie Abrams', 'FINNEAS'],
  'lana del rey': ['Billie Eilish', 'Lorde', 'Cigarettes After Sex', 'Mazzy Star', 'Mitski', 'The Neighbourhood'],
  'dua lipa': ['The Weeknd', 'Doja Cat', 'Ariana Grande', 'Bruno Mars', 'Kylie Minogue', 'Charli XCX'],
  'daft punk': ['Justice', 'Kavinsky', 'Disclosure', 'Parcels', 'Tame Impala', 'Gorillaz'],
  'tame impala': ['Pond', 'Unknown Mortal Orchestra', 'MGMT', 'Mac DeMarco', 'Arctic Monkeys', 'Daft Punk'],
  'arctic monkeys': ['The Strokes', 'The Neighbourhood', 'Cage the Elephant', 'Franz Ferdinand', 'Gorillaz'],
  radiohead: ['Thom Yorke', 'Portishead', 'Interpol', 'The Smile', 'Muse', 'Jeff Buckley'],
  'linkin park': ['Deftones', 'Bring Me The Horizon', 'System Of A Down', 'Papa Roach', 'Three Days Grace', 'Evanescence'],
  metallica: ['Megadeth', 'Iron Maiden', 'Slayer', 'Anthrax', 'Black Sabbath', 'Pantera'],
  coldplay: ['Imagine Dragons', 'OneRepublic', 'The Killers', 'Keane', 'Snow Patrol', 'Maroon 5'],
};

export function isTurkishRockContext(artist: string, genre?: string): boolean {
  const key = (artist || '').toLowerCase().trim();
  if (TURKISH_ROCK_ARTISTS.has(key)) return true;
  const g = (genre || '').toLowerCase();
  return g.includes('türkçe rock') || g.includes('turkish rock');
}

export function getSimilarArtistsFor(
  artist: string,
  genre?: string,
  collaboratorHints: string[] = []
): string[] {
  const key = (artist || '').toLowerCase().trim();
  const seen = new Set<string>();
  const merged: string[] = [];

  const pushUnique = (name: string) => {
    const clean = (name || '').trim();
    const lower = clean.toLowerCase();
    if (!clean || lower.length < 2 || lower === key || seen.has(lower)) return;
    seen.add(lower);
    merged.push(clean);
  };

  for (const hint of collaboratorHints) {
    pushUnique(hint);
  }

  const exactCluster = ARTIST_CLUSTERS[key];
  if (exactCluster && exactCluster.length > 0) {
    for (const candidate of exactCluster) {
      pushUnique(candidate);
    }
  }

  if (merged.length > 0) {
    return merged.slice(0, 8);
  }

  const g = (genre || '').toLowerCase();
  if (isTurkishRockContext(artist, genre)) {
    return [
      'Mor ve Ötesi',
      'Duman',
      'Adamlar',
      'Teoman',
      'Şebnem Ferah',
      'Pilli Bebek',
      'Kurban',
      'Redd',
      'Madrigal',
      'Dedublüman',
    ];
  }
  if (g.includes('hip-hop') || g.includes('hip hop') || g.includes('rap') || g.includes('trap')) {
    return ['J. Cole', 'Kendrick Lamar', 'Eminem', 'Joyner Lucas', 'Drake', 'Travis Scott', 'Kid Cudi', '21 Savage'];
  }
  if (g.includes('r&b') || g.includes('soul')) {
    return ['The Weeknd', 'SZA', 'Frank Ocean', 'Brent Faiyaz', 'Daniel Caesar', 'Bruno Mars'];
  }
  if (g.includes('electronic') || g.includes('dance') || g.includes('house') || g.includes('techno') || g.includes('synth')) {
    return ['Daft Punk', 'Disclosure', 'Fred again..', 'RÜFÜS DU SOL', 'Justice', 'Kavinsky'];
  }
  if (g.includes('metal') || g.includes('hard rock')) {
    return ['Linkin Park', 'Metallica', 'Deftones', 'System Of A Down', 'Bring Me The Horizon'];
  }
  if (g.includes('rock') || g.includes('alternative') || g.includes('alternatif') || g.includes('indie') || g.includes('grunge')) {
    return ['Arctic Monkeys', 'The Strokes', 'Tame Impala', 'Radiohead', 'The Neighbourhood', 'Franz Ferdinand'];
  }
  if (g.includes('pop')) {
    return ['The Weeknd', 'Dua Lipa', 'Billie Eilish', 'Bruno Mars', 'Post Malone', 'Harry Styles'];
  }
  return [];
}

export function buildDynamicTimelineMarkers(durationSeconds: number, genre?: string) {
  const dur = durationSeconds || 210;
  const g = (genre || '').toLowerCase();
  const isSynthOrElectronic = g.includes('synth') || g.includes('electronic') || g.includes('pop') || g.includes('hip-hop') || g.includes('rap');
  return [
    { second: Math.round(dur * 0.08), label: 'Giriş Melodisi', emoji: '⚡' },
    { second: Math.round(dur * 0.32), label: 'Nakarat', emoji: '🔥' },
    {
      second: Math.round(dur * 0.62),
      label: isSynthOrElectronic ? 'Synth / Bass Drop' : 'Gitar Solosu',
      emoji: isSynthOrElectronic ? '🎹' : '🎸',
    },
    { second: Math.round(dur * 0.85), label: 'Final Akışı', emoji: '✨' },
  ];
}

export function buildSynchronizedLyrics(artist: string, title: string, album: string, durationSeconds: number, genre?: string) {
  const dur = durationSeconds || 210;
  const g = (genre || '').toLowerCase();
  const isSynth = g.includes('synth') || g.includes('electronic');
  return [
    { second: 0, text: `♪ ${artist} — ${title} (Enstrümantal Giriş) ♪` },
    { second: Math.round(dur * 0.08), text: `⚡ İlk akorlar ve ritim frekansı yükseliyor...` },
    { second: Math.round(dur * 0.20), text: `Gecenin içinden yükselen tanıdık melodi` },
    { second: Math.round(dur * 0.32), text: `🔥 "${title}" nakaratında tüm oda aynı saniyede buluşuyor` },
    { second: Math.round(dur * 0.48), text: `Ritim derinleşiyor, bas ve davul kusursuz akışta` },
    { second: Math.round(dur * 0.62), text: isSynth ? `🎹 Synth & Bass Drop zirve noktası!` : `🎸 Efsane gitar solosu ve rifler yankılanıyor!` },
    { second: Math.round(dur * 0.75), text: `Son nakarat öncesi duygusal köprü geçişi` },
    { second: Math.round(dur * 0.85), text: `✨ Final akışı — ${artist} • ${album || 'Single'}` },
  ];
}

/**
 * Curated Turkish Rock & Alternative Artist & Track Pool to ensure diverse, authentic radio stations
 */
export const TURKISH_ROCK_RADIO_POOL: Array<{
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSeconds: number;
  coverGradient: string;
  bpm: number;
  keyNote: string;
  soundType: 'rock' | 'indie' | 'grunge';
}> = [
  // Duman
  { id: 'dmn-1', title: 'Senden Daha Güzel', artist: 'Duman', album: 'Duman II', genre: 'Türkçe Rock', durationSeconds: 212, coverGradient: 'from-orange-800 via-neutral-900 to-black', bpm: 128, keyNote: 'C', soundType: 'rock' },
  { id: 'dmn-2', title: 'Kırmış Kalbini', artist: 'Duman', album: 'Belki Alışman Lazım', genre: 'Türkçe Rock / Grunge', durationSeconds: 252, coverGradient: 'from-amber-700 via-orange-900 to-neutral-950', bpm: 114, keyNote: 'Dm', soundType: 'grunge' },
  { id: 'dmn-3', title: 'Köprüaltı', artist: 'Duman', album: 'Eski Köprünün Altında', genre: 'Türkçe Rock', durationSeconds: 255, coverGradient: 'from-amber-900 via-zinc-900 to-black', bpm: 118, keyNote: 'Am', soundType: 'rock' },

  // Mor ve Ötesi
  { id: 'mvo-1', title: 'Bir Derdim Var', artist: 'Mor ve Ötesi', album: 'Dünya Yalan Söylüyor', genre: 'Alternatif Rock', durationSeconds: 215, coverGradient: 'from-rose-700 via-indigo-900 to-black', bpm: 110, keyNote: 'Dm', soundType: 'rock' },
  { id: 'mvo-2', title: 'Cambaz', artist: 'Mor ve Ötesi', album: 'Dünya Yalan Söylüyor', genre: 'Alternatif Rock', durationSeconds: 228, coverGradient: 'from-purple-800 via-zinc-900 to-black', bpm: 116, keyNote: 'Em', soundType: 'rock' },
  { id: 'mvo-3', title: 'Deli', artist: 'Mor ve Ötesi', album: 'Başıbozuk', genre: 'Alternatif Rock', durationSeconds: 184, coverGradient: 'from-red-800 via-zinc-900 to-neutral-950', bpm: 130, keyNote: 'Am', soundType: 'rock' },

  // Perdenin Ardındakiler
  { id: 'prd-1', title: 'Anlat Ona', artist: 'Perdenin Ardındakiler', album: 'Anlat Ona', genre: 'Alternatif & Indie', durationSeconds: 224, coverGradient: 'from-indigo-800 via-zinc-900 to-black', bpm: 112, keyNote: 'Em', soundType: 'indie' },
  { id: 'prd-2', title: 'Gökyüzü', artist: 'Perdenin Ardındakiler', album: 'Gökyüzü', genre: 'Alternatif Rock', durationSeconds: 218, coverGradient: 'from-sky-800 via-zinc-900 to-black', bpm: 116, keyNote: 'Am', soundType: 'indie' },

  // Adamlar
  { id: 'adm-1', title: 'Sarhoş', artist: 'Adamlar', album: 'Dünya Günlükleri', genre: 'Indie Rock', durationSeconds: 234, coverGradient: 'from-emerald-800 via-zinc-900 to-black', bpm: 114, keyNote: 'G', soundType: 'indie' },
  { id: 'adm-2', title: 'Rüyalarda Buruşmuşuz', artist: 'Adamlar', album: 'Rüyalarda Buruşmuşuz', genre: 'Indie Rock', durationSeconds: 260, coverGradient: 'from-teal-800 via-zinc-900 to-black', bpm: 112, keyNote: 'Am', soundType: 'indie' },

  // Teoman
  { id: 'teo-1', title: 'Paramparça', artist: 'Teoman', album: 'Onyedi', genre: 'Türkçe Rock', durationSeconds: 288, coverGradient: 'from-stone-700 via-zinc-900 to-black', bpm: 98, keyNote: 'Em', soundType: 'rock' },
  { id: 'teo-2', title: 'Kupa Kızı ve Sinek Valesi', artist: 'Teoman', album: 'Gönülçelen', genre: 'Türkçe Rock', durationSeconds: 292, coverGradient: 'from-zinc-700 via-neutral-900 to-black', bpm: 104, keyNote: 'Am', soundType: 'rock' },

  // Şebnem Ferah
  { id: 'sbn-1', title: 'Sil Baştan', artist: 'Şebnem Ferah', album: 'Kelimeler Yetse', genre: 'Türkçe Rock', durationSeconds: 295, coverGradient: 'from-violet-800 via-zinc-900 to-black', bpm: 92, keyNote: 'Fm', soundType: 'rock' },

  // Pilli Bebek, Kurban, Redd, Model
  { id: 'pil-1', title: 'Bak', artist: 'Pilli Bebek', album: 'Olsun', genre: 'Türkçe Rock', durationSeconds: 248, coverGradient: 'from-amber-800 via-zinc-900 to-black', bpm: 108, keyNote: 'Dm', soundType: 'rock' },
  { id: 'krb-1', title: 'Yalan', artist: 'Kurban', album: 'İnsanlar', genre: 'Alternatif Metal / Rock', durationSeconds: 230, coverGradient: 'from-red-900 via-zinc-900 to-black', bpm: 132, keyNote: 'Em', soundType: 'rock' },
  { id: 'rdd-1', title: 'Nefes Bile Almadan', artist: 'Redd', album: '21', genre: 'Alternatif Rock', durationSeconds: 254, coverGradient: 'from-rose-800 via-zinc-900 to-black', bpm: 120, keyNote: 'Am', soundType: 'rock' },
  { id: 'mdl-1', title: 'Değmesin Ellerimiz', artist: 'Model', album: 'Diğer Masallar', genre: 'Alternatif Rock', durationSeconds: 242, coverGradient: 'from-fuchsia-900 via-zinc-900 to-black', bpm: 118, keyNote: 'Cm', soundType: 'rock' },

  // Athena, Madrigal, Dedublüman, Jakuzi, She Past Away
  { id: 'ath-1', title: 'Kafama Göre', artist: 'Athena', album: 'Altüst', genre: 'Ska / Punk Rock', durationSeconds: 210, coverGradient: 'from-yellow-700 via-amber-950 to-black', bpm: 145, keyNote: 'A', soundType: 'rock' },
  { id: 'mdr-1', title: 'Seni Dert Etmeler', artist: 'Madrigal', album: 'Neogazino', genre: 'Alternatif & Indie', durationSeconds: 188, coverGradient: 'from-purple-800 via-zinc-900 to-black', bpm: 122, keyNote: 'Bm', soundType: 'indie' },
  { id: 'ddb-1', title: 'Belki', artist: 'Dedublüman', album: 'Belki', genre: 'Alternatif Rock', durationSeconds: 216, coverGradient: 'from-slate-800 via-zinc-900 to-black', bpm: 110, keyNote: 'Em', soundType: 'rock' },
  { id: 'jkz-1', title: 'Koca Bir Saçmalık', artist: 'Jakuzi', album: 'Fantezi Müzik', genre: 'Dark Synth / Indie', durationSeconds: 232, coverGradient: 'from-stone-800 via-zinc-900 to-black', bpm: 120, keyNote: 'Am', soundType: 'indie' },
  { id: 'spa-1', title: 'Kasvetli Kutlama', artist: 'She Past Away', album: 'Belirdi Gece', genre: 'Darkwave / Post-Punk', durationSeconds: 246, coverGradient: 'from-zinc-800 via-neutral-950 to-black', bpm: 126, keyNote: 'F#m', soundType: 'indie' },
];

function itunesItemToSong(item: any, allowExplicit: boolean): Song {
  const artistName = (item.artistName || 'Bilinmeyen Sanatçı').trim();
  let itemTitle = (allowExplicit || !item.trackCensoredName ? item.trackName : item.trackCensoredName) || '';
  itemTitle = itemTitle.trim();

  // Strip leading "Artist - " prefix if present in track title
  if (itemTitle.includes(' - ')) {
    const parts = itemTitle.split(' - ');
    if (parts[0].trim().toLowerCase() === artistName.toLowerCase()) {
      itemTitle = parts.slice(1).join(' - ').trim();
    }
  }

  if (!itemTitle) {
    itemTitle = item.collectionName || 'Orijinal Kayıt';
  }

  const artwork = item.artworkUrl100
    ? item.artworkUrl100.replace('100x100bb', '600x600bb')
    : item.artworkUrl60;
  const isExplicit = item.trackExplicitness === 'explicit';
  const duration = Math.round((item.trackTimeMillis || 210000) / 1000);
  const genre = item.primaryGenreName || 'Alternatif';
  const album = item.collectionName || 'Single';

  return {
    id: `radio-${item.trackId}`,
    title: itemTitle,
    artist: artistName,
    album,
    genre,
    rawMediaTitle: `${artistName} - ${itemTitle}`,
    coverUrl: artwork,
    coverGradient: 'from-zinc-800 via-zinc-900 to-neutral-950',
    durationSeconds: duration,
    bpm: 120,
    keyNote: 'Am',
    catalogNumber: `RAD-${item.trackId.toString().slice(-6)}`,
    releaseYear: item.releaseDate ? new Date(item.releaseDate).getFullYear() : new Date().getFullYear(),
    soundType: 'rock',
    audioUrl: item.previewUrl,
    isExplicit,
    timelineMarkers: buildDynamicTimelineMarkers(duration, genre),
    lyrics: buildSynchronizedLyrics(artistName, itemTitle, album, duration, genre),
  };
}

function mergeUniqueITunesItems(primary: any[], extra: any[]): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const item of [...primary, ...extra]) {
    if (!item || !item.trackName || !item.artistName) continue;
    const key = item.trackId
      ? `id:${item.trackId}`
      : `${String(item.artistName).trim().toLowerCase()}::${String(item.trackName).trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function queryITunesSongs(term: string, limit: number = 20): Promise<any[]> {
  try {
    const trUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=TR&entity=song&limit=${limit}`;
    let trResults: any[] = [];
    const res = await fetch(trUrl);
    if (res.ok) {
      const data = await res.json();
      trResults = Array.isArray(data.results) ? data.results : [];
    }
    if (trResults.length >= Math.min(6, limit)) {
      return trResults;
    }
    const usUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=US&entity=song&limit=${limit}`;
    const usRes = await fetch(usUrl);
    if (usRes.ok) {
      const usData = await usRes.json();
      const usResults = Array.isArray(usData.results) ? usData.results : [];
      return mergeUniqueITunesItems(trResults, usResults);
    }
    return trResults;
  } catch (err: any) {
    console.info('[ListenHub Sync Diagnostic] queryITunesSongs exception:', {
      term,
      message: err?.message,
    });
  }
  return [];
}

function extractCollaboratorsFromTracks(tracks: any[], primaryArtist: string): string[] {
  const primaryLower = primaryArtist.trim().toLowerCase();
  const counts = new Map<string, { label: string; count: number }>();
  const addCandidate = (raw: string) => {
    const clean = raw
      .replace(/^\s*(?:with|feat\.?|ft\.?)\s+/i, '')
      .replace(/["'()[\]]/g, '')
      .trim();
    const lower = clean.toLowerCase();
    if (!clean || clean.length < 2 || lower === primaryLower) return;
    if (lower.includes(primaryLower) || primaryLower.includes(lower)) return;
    const prev = counts.get(lower);
    counts.set(lower, { label: prev?.label || clean, count: (prev?.count || 0) + 1 });
  };

  for (const item of tracks) {
    if (!item) continue;
    const artistField = String(item.artistName || '');
    for (const part of artistField.split(/\s*(?:&|,|\bwith\b|\bx\b)\s*/i)) {
      addCandidate(part);
    }
    const titleField = String(item.trackName || '');
    const featMatch = titleField.match(/\((?:feat\.?|ft\.?|with)\s+([^)]+)\)/i);
    if (featMatch && featMatch[1]) {
      for (const part of featMatch[1].split(/\s*(?:&|,|\band\b)\s*/i)) {
        addCandidate(part);
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => entry.label)
    .slice(0, 8);
}

async function lookupITunesArtistCatalog(
  artistName: string,
  limit: number = 35
): Promise<{
  tracks: any[];
  primaryGenre?: string;
  collaborators: string[];
}> {
  try {
    const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&entity=musicArtist&limit=6`;
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) {
      return { tracks: [], collaborators: [] };
    }
    const searchData = await searchRes.json();
    const artists: any[] = Array.isArray(searchData.results) ? searchData.results : [];
    const targetLower = artistName.trim().toLowerCase();
    const matchedArtist =
      artists.find((a) => String(a?.artistName || '').trim().toLowerCase() === targetLower) ||
      artists.find((a) => String(a?.artistName || '').trim().toLowerCase().includes(targetLower)) ||
      artists[0];

    if (!matchedArtist?.artistId) {
      return { tracks: [], collaborators: [] };
    }

    const lookupUrl = `https://itunes.apple.com/lookup?id=${encodeURIComponent(String(matchedArtist.artistId))}&entity=song&limit=${limit}`;
    const lookupRes = await fetch(lookupUrl);
    if (!lookupRes.ok) {
      return {
        tracks: [],
        primaryGenre: matchedArtist.primaryGenreName,
        collaborators: [],
      };
    }
    const lookupData = await lookupRes.json();
    const tracks = (Array.isArray(lookupData.results) ? lookupData.results : []).filter(
      (r: any) => r?.wrapperType === 'track' && r?.trackName && r?.artistName
    );
    return {
      tracks,
      primaryGenre: matchedArtist.primaryGenreName || tracks[0]?.primaryGenreName,
      collaborators: extractCollaboratorsFromTracks(tracks, artistName),
    };
  } catch (err: any) {
    console.info('[ListenHub Sync Diagnostic] lookupITunesArtistCatalog exception:', {
      artistName,
      message: err?.message,
    });
    return { tracks: [], collaborators: [] };
  }
}

function buildTurkishRockPoolSongs(): Song[] {
  return TURKISH_ROCK_RADIO_POOL.map((poolItem) => ({
    id: poolItem.id,
    title: poolItem.title,
    artist: poolItem.artist,
    album: poolItem.album,
    genre: poolItem.genre,
    rawMediaTitle: `${poolItem.artist} - ${poolItem.title}`,
    coverGradient: poolItem.coverGradient,
    durationSeconds: poolItem.durationSeconds,
    bpm: poolItem.bpm,
    keyNote: poolItem.keyNote,
    catalogNumber: `TRK-${poolItem.id.toUpperCase()}`,
    releaseYear: 2023,
    soundType: poolItem.soundType,
    timelineMarkers: buildDynamicTimelineMarkers(poolItem.durationSeconds, poolItem.genre),
    lyrics: buildSynchronizedLyrics(
      poolItem.artist,
      poolItem.title,
      poolItem.album,
      poolItem.durationSeconds,
      poolItem.genre
    ),
  }));
}

/**
 * Generates an authentic, genre-calibrated Artist / Track Radio station.
 * Uses iTunes artistId catalog lookup + real collaborator/genre clustering and NEVER
 * injects Turkish Rock template songs into unrelated artist stations.
 */
export async function generateRadioForSong(
  songOrArtist: Song | string,
  allowExplicit: boolean = true
): Promise<{
  stationName: string;
  description: string;
  tracks: Song[];
}> {
  const artistName = (typeof songOrArtist === 'string' ? songOrArtist : songOrArtist.artist).trim();
  const seedSong = typeof songOrArtist !== 'string' ? songOrArtist : null;
  const lowerSeedArtist = artistName.toLowerCase();

  // Helper that validates an API result so we NEVER include songs by unrelated artists whose trackName happens to match the searched artist name
  const isGenuineMatchForArtist = (item: any, expectedArtist: string) => {
    if (!item || !item.trackName || !item.artistName) return false;
    const itemArtistLower = String(item.artistName).trim().toLowerCase();
    const itemTrackLower = String(item.trackName).trim().toLowerCase();
    const expectedLower = expectedArtist.trim().toLowerCase();
    if (!expectedLower) return false;

    if (itemTrackLower === expectedLower && !itemArtistLower.includes(expectedLower)) {
      return false;
    }
    return itemArtistLower.includes(expectedLower) || expectedLower.includes(itemArtistLower);
  };

  try {
    const [catalog, primaryResults] = await Promise.all([
      lookupITunesArtistCatalog(artistName, 35),
      queryITunesSongs(artistName, 25),
    ]);

    const combinedPrimary = mergeUniqueITunesItems(catalog.tracks, primaryResults);
    const validPrimary = combinedPrimary.filter((item) => isGenuineMatchForArtist(item, artistName));

    const cleanSeedGenre =
      seedSong?.genre &&
      seedSong.genre !== 'Genel' &&
      seedSong.genre !== 'YouTube Music' &&
      seedSong.genre !== 'Spotify Canlı Senkron' &&
      seedSong.genre !== 'YouTube Canlı Senkron' &&
      seedSong.genre !== 'Cihazdan Canlı Senkron'
        ? seedSong.genre
        : undefined;
    const detectedGenre = catalog.primaryGenre || validPrimary[0]?.primaryGenreName || cleanSeedGenre;

    const similarArtists = getSimilarArtistsFor(artistName, detectedGenre, catalog.collaborators);
    const selectedSimilar = similarArtists.slice(0, 3);
    const similarResults =
      selectedSimilar.length > 0
        ? await Promise.all(selectedSimilar.map((sim) => queryITunesSongs(sim, 12)))
        : [];

    const validSimilarLists = similarResults.map((items, idx) =>
      items.filter((item) => isGenuineMatchForArtist(item, selectedSimilar[idx]))
    );

    const seenKeys = new Set<string>();
    const seenIds = new Set<string>();
    const tracks: Song[] = [];

    const pushSong = (song: Song) => {
      if (
        song.title.toLowerCase() === lowerSeedArtist &&
        !song.artist.toLowerCase().includes(lowerSeedArtist)
      ) {
        return;
      }
      const key = `${song.artist.toLowerCase()} - ${song.title.toLowerCase()}`;
      if (!seenKeys.has(key) && !seenIds.has(song.id)) {
        seenKeys.add(key);
        seenIds.add(song.id);
        tracks.push(song);
      }
    };

    const isRealSeedSong = Boolean(
      seedSong &&
        seedSong.title &&
        !seedSong.title.includes('Radyosu') &&
        seedSong.title !== 'Özel Canlı Kayıt'
    );

    if (seedSong && isRealSeedSong) {
      const key = `${seedSong.artist.toLowerCase()} - ${seedSong.title.toLowerCase()}`;
      seenKeys.add(key);
      if (seedSong.id) seenIds.add(seedSong.id);
      tracks.push({
        ...seedSong,
        timelineMarkers: buildDynamicTimelineMarkers(seedSong.durationSeconds, seedSong.genre),
        lyrics:
          seedSong.lyrics && seedSong.lyrics.length >= 8
            ? seedSong.lyrics
            : buildSynchronizedLyrics(
                seedSong.artist,
                seedSong.title,
                seedSong.album,
                seedSong.durationSeconds,
                seedSong.genre
              ),
      });
    }

    const primarySongs = validPrimary.map((item) => itunesItemToSong(item, allowExplicit));
    const simSongLists = validSimilarLists.map((list) =>
      list.map((item) => itunesItemToSong(item, allowExplicit))
    );

    // Start strongly with up to 2 tracks from the requested artist
    let pIdx = 0;
    while (pIdx < primarySongs.length && pIdx < 2) {
      pushSong(primarySongs[pIdx]);
      pIdx += 1;
    }

    // Interleave: [2 primary, 1 sim1, 1 primary, 1 sim2, 1 sim3]
    const sIdx = simSongLists.map(() => 0);
    let hasMore = true;
    while (hasMore && tracks.length < 60) {
      hasMore = false;
      for (let k = 0; k < 2 && pIdx < primarySongs.length; k++) {
        pushSong(primarySongs[pIdx++]);
        hasMore = true;
      }
      if (simSongLists[0] && sIdx[0] < simSongLists[0].length) {
        pushSong(simSongLists[0][sIdx[0]++]);
        hasMore = true;
      }
      if (pIdx < primarySongs.length) {
        pushSong(primarySongs[pIdx++]);
        hasMore = true;
      }
      if (simSongLists[1] && sIdx[1] < simSongLists[1].length) {
        pushSong(simSongLists[1][sIdx[1]++]);
        hasMore = true;
      }
      if (simSongLists[2] && sIdx[2] < simSongLists[2].length) {
        pushSong(simSongLists[2][sIdx[2]++]);
        hasMore = true;
      }
    }

    if (tracks.length === 0 && isTurkishRockContext(artistName, detectedGenre)) {
      const poolSongs = buildTurkishRockPoolSongs();
      return {
        stationName: `${artistName} Radyosu`,
        description: `${artistName} canlı akışı ve benzer Türkçe Rock / Alternatif frekanstaki parçalar.`,
        tracks: poolSongs,
      };
    }

    return {
      stationName: `${artistName} Radyosu`,
      description:
        selectedSimilar.length > 0
          ? `${artistName} ve ilişkili sanatçı havuzundan (${selectedSimilar.join(', ')}) oluşan gerçek radyo akışı (${tracks.length} parça).`
          : `${artistName} kataloğundan oluşan gerçek radyo akışı (${tracks.length} parça).`,
      tracks,
    };
  } catch (err: any) {
    console.info('[ListenHub Sync Diagnostic] generateRadioForSong exception:', {
      artistName,
      message: err?.message,
    });
  }

  if (isTurkishRockContext(artistName, seedSong?.genre)) {
    return {
      stationName: `${artistName} Radyosu`,
      description: `${artistName} canlı akışı ve benzer Türkçe Rock / Alternatif frekanstaki parçalar.`,
      tracks: buildTurkishRockPoolSongs(),
    };
  }

  return {
    stationName: `${artistName} Radyosu`,
    description: `${artistName} için şu an ek parça alınamadı.`,
    tracks: [],
  };
}

export const fetchArtistRadio = generateRadioForSong;

/**
 * Endless Recommendation Stream Provider:
 * Called dynamically as the radio queue approaches its end to append
 * unplayed tracks matching the actual artist/genre without template leakage.
 */
export async function fetchMoreRadioRecommendations(
  seedSong: Song,
  playedTitles: Set<string> | string[] = [],
  allowExplicit: boolean = true
): Promise<Song[]> {
  const playedSet = new Set(
    Array.isArray(playedTitles)
      ? playedTitles.map((t) => t.toLowerCase())
      : Array.from(playedTitles).map((t) => t.toLowerCase())
  );

  const artistName = seedSong.artist;
  const catalog = await lookupITunesArtistCatalog(artistName, 45);
  const detectedGenre = catalog.primaryGenre || seedSong.genre;
  const similarArtists = getSimilarArtistsFor(artistName, detectedGenre, catalog.collaborators);

  const targets: string[] = [];
  if (similarArtists.length > 0) {
    const startIdx = Math.floor(Math.random() * similarArtists.length);
    targets.push(similarArtists[startIdx]);
    if (similarArtists.length > 1) {
      targets.push(similarArtists[(startIdx + 1) % similarArtists.length]);
    }
  }

  const extraResults =
    targets.length > 0
      ? await Promise.all(targets.map((target) => queryITunesSongs(target, 15)))
      : [];

  const moreTracks: Song[] = [];
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  if (seedSong?.id) seenIds.add(seedSong.id);

  const combinedCandidates = mergeUniqueITunesItems(catalog.tracks, extraResults.flat());

  for (const item of combinedCandidates) {
    if (!item?.trackName || !item?.artistName) continue;
    const itemTrackLower = String(item.trackName).trim().toLowerCase();
    const itemArtistLower = String(item.artistName).trim().toLowerCase();
    if (
      targets.some(
        (t) => itemTrackLower === t.toLowerCase() && !itemArtistLower.includes(t.toLowerCase())
      )
    ) {
      continue;
    }
    const song = itunesItemToSong(item, allowExplicit);
    const key = `${song.artist.toLowerCase()} - ${song.title.toLowerCase()}`;
    const simpleTitle = song.title.toLowerCase();

    if (!playedSet.has(simpleTitle) && !playedSet.has(key) && !seenKeys.has(key) && !seenIds.has(song.id)) {
      seenKeys.add(key);
      seenIds.add(song.id);
      moreTracks.push(song);
    }
  }

  if (moreTracks.length === 0 && isTurkishRockContext(artistName, detectedGenre)) {
    for (const poolItem of buildTurkishRockPoolSongs()) {
      const key = `${poolItem.artist.toLowerCase()} - ${poolItem.title.toLowerCase()}`;
      if (
        !playedSet.has(poolItem.title.toLowerCase()) &&
        !playedSet.has(key) &&
        !seenKeys.has(key) &&
        !seenIds.has(poolItem.id)
      ) {
        seenKeys.add(key);
        seenIds.add(poolItem.id);
        moreTracks.push(poolItem);
      }
    }
  }

  return moreTracks;
}

/**
 * Extracts YouTube Playlist ID from various URL formats
 */
export function extractPlaylistId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const listParam = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (listParam) return listParam[1];
  if (/^[a-zA-Z0-9_-]{12,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Resolves a YouTube or YouTube Music playlist URL or ID into a full UserPlaylist object
 */
export async function fetchYouTubePlaylistByUrl(
  urlOrId: string,
  onErrorNotice?: (msg: string) => void
): Promise<UserPlaylist | null> {
  try {
    const listId = extractPlaylistId(urlOrId) || urlOrId.trim();
    const res = await fetch(`/api/youtube-playlist?list=${encodeURIComponent(listId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.playlist) {
        return data.playlist as UserPlaylist;
      }
      const emptyMsg = `"${listId}" çalma listesi boş veya gizli olarak ayarlanmış.`;
      if (onErrorNotice) onErrorNotice(emptyMsg);
    } else {
      const errData = await res.json().catch(() => ({}));
      const msg =
        errData?.error ||
        `Çalma listesi alınamadı (HTTP ${res.status}). Lütfen listenin "Herkese Açık" veya "Liste Dışı" olduğundan emin olun.`;
      console.info('[ListenHub Sync Diagnostic] fetchYouTubePlaylistByUrl non-OK:', {
        urlOrId,
        listId,
        status: res.status,
        error: errData,
      });
      if (onErrorNotice) onErrorNotice(msg);
    }
  } catch (err: any) {
    const msg = `Çalma listesi çözümlenirken bağlantı hatası oluştu: ${err?.message || 'Bilinmeyen hata'}`;
    console.info('[ListenHub Sync Diagnostic] fetchYouTubePlaylistByUrl exception:', {
      urlOrId,
      message: err?.message,
      stack: err?.stack,
    });
    if (onErrorNotice) onErrorNotice(msg);
  }
  return null;
}

/**
 * Universal OAuth-free YouTube / YouTube Music Library Importer:
 * Accepts:
 * 1) One or more YouTube / YouTube Music Playlist URLs or IDs (PL..., OLAK5uy_...)
 * 2) A YouTube Channel Handle (@kullaniciadi) or Channel URL (youtube.com/@...)
 * 3) Direct YouTube Music / YouTube Video link
 * Returns discovered playlists, songs, artists, and descriptive Turkish error messages if any step fails.
 */
export async function syncYouTubeLibraryByInput(rawInput: string): Promise<{
  playlists: UserPlaylist[];
  songs: Song[];
  artists: string[];
  errors: string[];
}> {
  const trimmed = rawInput.trim();
  const errors: string[] = [];
  const recordError = (msg: string) => {
    if (msg && !errors.includes(msg)) {
      errors.push(msg);
    }
  };

  if (!trimmed) {
    return {
      playlists: [],
      songs: [],
      artists: [],
      errors: ['Lütfen geçerli bir YouTube Music çalma listesi linki veya @kanal_adi girin.'],
    };
  }

  const playlists: UserPlaylist[] = [];
  const songs: Song[] = [];
  const artistsSet = new Set<string>();
  const seenSongKeys = new Set<string>();

  const addSongsAndArtists = (trackList: Song[]) => {
    for (const t of trackList) {
      const key = t.youtubeVideoId || `${t.artist}-${t.title}`.toLowerCase();
      if (!seenSongKeys.has(key)) {
        seenSongKeys.add(key);
        songs.push(t);
      }
      if (
        t.artist &&
        t.artist !== 'YouTube Music' &&
        t.artist !== 'Bilinmeyen Sanatçı' &&
        t.artist !== 'YouTube'
      ) {
        artistsSet.add(t.artist);
      }
    }
  };

  try {
    // 1. Check if input contains one or more playlist links or IDs
    const tokens = trimmed.split(/[\s,\n]+/).filter(Boolean);
    const playlistIds: string[] = [];
    for (const tok of tokens) {
      const pid = extractPlaylistId(tok);
      if (pid && !playlistIds.includes(pid)) {
        playlistIds.push(pid);
      }
    }

    if (playlistIds.length > 0) {
      const fetched = await Promise.all(
        playlistIds.map((pid) => fetchYouTubePlaylistByUrl(pid, recordError))
      );
      for (const pl of fetched) {
        if (pl && pl.tracks && pl.tracks.length > 0) {
          playlists.push(pl);
          addSongsAndArtists(pl.tracks);
        }
      }
      if (playlists.length === 0 && errors.length === 0) {
        recordError(
          'Girilen çalma listesinde şarkı bulunamadı. YouTube Music uygulamasında listenin gizlilik ayarını "Liste Dışı" veya "Herkese Açık" yapıp tekrar deneyin.'
        );
      }
      return {
        playlists,
        songs,
        artists: Array.from(artistsSet),
        errors,
      };
    }

    // 2. Check if input contains a direct YouTube / YouTube Music video link
    const singleVidId = extractYouTubeVideoId(trimmed);
    if (singleVidId && playlistIds.length === 0) {
      try {
        const song = await resolveMusicLinkOrQuery(trimmed, true);
        if (song) {
          addSongsAndArtists([song]);
          return {
            playlists: [],
            songs,
            artists: Array.from(artistsSet),
            errors,
          };
        }
      } catch (vidErr: any) {
        recordError(`Şarkı bağlantısı çözümlenemedi: ${vidErr?.message || 'Geçersiz video linki'}`);
        console.info('[ListenHub Sync Diagnostic] Video resolve exception in syncYouTubeLibraryByInput:', {
          trimmed,
          message: vidErr?.message,
        });
      }
    }

    // 3. Check if input is a YouTube Channel Handle (@...) or YouTube Channel URL
    try {
      const chRes = await fetch(
        `/api/youtube-channel-sync?handle=${encodeURIComponent(trimmed)}`
      );
      if (chRes.ok) {
        const chData = await chRes.json();
        const chPlaylistIds: string[] = chData.playlistIds || [];
        if (chPlaylistIds.length > 0) {
          const fetched = await Promise.all(
            chPlaylistIds.slice(0, 8).map((pid) => fetchYouTubePlaylistByUrl(pid, recordError))
          );
          for (const pl of fetched) {
            if (pl && pl.tracks && pl.tracks.length > 0) {
              playlists.push(pl);
              addSongsAndArtists(pl.tracks);
            }
          }
        } else {
          recordError(
            `"${trimmed}" kanalında herkese açık çalma listesi bulunamadı. YouTube Music'teki kişisel listeleriniz gizli olabilir; lütfen doğrudan çalma listesi linkini (music.youtube.com/playlist?list=...) kopyalayıp yapıştırın.`
          );
        }
      } else {
        const errData = await chRes.json().catch(() => ({}));
        recordError(
          errData?.error || `"${trimmed}" kanalı taranırken hata oluştu (HTTP ${chRes.status}).`
        );
      }
    } catch (chErr: any) {
      recordError(`Kanal senkronizasyonu sırasında bağlantı hatası: ${chErr?.message || 'Bilinmeyen hata'}`);
      console.info('[ListenHub Sync Diagnostic] Channel sync exception:', {
        trimmed,
        message: chErr?.message,
      });
    }
  } catch (outerErr: any) {
    recordError(`Senkronizasyon işlemi tamamlanamadı: ${outerErr?.message || 'Bilinmeyen hata'}`);
    console.info('[ListenHub Sync Diagnostic] Outer exception in syncYouTubeLibraryByInput:', {
      trimmed,
      message: outerErr?.message,
      stack: outerErr?.stack,
    });
  }

  return {
    playlists,
    songs,
    artists: Array.from(artistsSet),
    errors,
  };
}

