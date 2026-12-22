export interface ResolvedYouTubeTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  rawMediaTitle: string;
  coverGradient: string;
  coverUrl: string;
  durationSeconds: number;
  bpm: number;
  keyNote: string;
  catalogNumber: string;
  releaseYear: number;
  soundType: 'rock';
  youtubeVideoId: string;
  timelineMarkers: { second: number; label: string; emoji: string }[];
}

export interface ResolvedYouTubePlaylist {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  trackCount: number;
  duration: string;
  genre: string;
  source: 'youtube_music';
  isFavorite: boolean;
  updatedAt: string;
  tracks: ResolvedYouTubeTrack[];
}

const YOUTUBE_REQUEST_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
};

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

const DEFAULT_PLAYLIST_COVER =
  'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80';

const FETCH_TIMEOUT_MS = 8000;
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const PLAYLIST_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class TtlLruCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }
}

const searchVideoCache = new TtlLruCache<string | null>(MAX_CACHE_ENTRIES, SEARCH_CACHE_TTL_MS);
const playlistCache = new TtlLruCache<ResolvedYouTubePlaylist>(60, PLAYLIST_CACHE_TTL_MS);

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function extractPlaylistId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const listParam = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (listParam?.[1]) return listParam[1];
  if (/^[a-zA-Z0-9_-]{12,128}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Strictly validates and normalizes user-supplied YouTube channel handles or URLs
 * to prevent Server-Side Request Forgery (SSRF) against arbitrary hosts or internal IPs.
 */
export function buildSafeYouTubeChannelUrls(rawHandle: string): {
  cleanHandle: string;
  urls: string[];
} {
  const trimmed = (rawHandle || '').trim();
  if (!trimmed) {
    return { cleanHandle: '', urls: [] };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Geçersiz YouTube kanal bağlantısı.');
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !ALLOWED_YOUTUBE_HOSTS.has(hostname) ||
      parsed.username ||
      parsed.password ||
      (parsed.port && parsed.port !== '443' && parsed.port !== '80')
    ) {
      throw new Error('Yalnızca resmi YouTube kanal bağlantıları desteklenir.');
    }

    const safePathname = parsed.pathname
      .replace(/\/+$/, '')
      .replace(/\/(playlists|videos|featured|streams|channels)(?:\/.*)?$/i, '');

    if (!safePathname || safePathname === '/') {
      throw new Error('Geçerli bir YouTube kanal yolu belirtilmedi.');
    }

    const baseCanonical = `https://www.youtube.com${safePathname}`;
    const cleanHandle = safePathname.replace(/^\/+/, '').replace(/^@/, '') || 'youtube';
    return {
      cleanHandle,
      urls: [`${baseCanonical}/playlists`, baseCanonical],
    };
  }

  const withoutDomain = trimmed
    .replace(/^(?:www\.|music\.|m\.)?youtube\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/(playlists|videos|featured|streams|channels)(?:\/.*)?$/i, '')
    .replace(/\/+$/, '')
    .replace(/^@+/, '')
    .trim();

  if (
    !withoutDomain ||
    withoutDomain.includes('/') ||
    withoutDomain.includes('..') ||
    /^\.+$/.test(withoutDomain) ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(withoutDomain)
  ) {
    throw new Error('Geçersiz YouTube kullanıcı adı veya kanal kimliği.');
  }

  const cleanHandle = withoutDomain;

  const encoded = encodeURIComponent(cleanHandle);
  const isChannelId = /^UC[a-zA-Z0-9_-]{20,}$/.test(cleanHandle);
  const base = isChannelId
    ? `https://www.youtube.com/channel/${encoded}`
    : `https://www.youtube.com/@${encoded}`;

  return {
    cleanHandle,
    urls: [`${base}/playlists`, base],
  };
}

function extractContinuationToken(item: Record<string, any>): string | null {
  return (
    item?.continuationItemViewModel?.continuationCommand?.innertubeCommand?.continuationCommand
      ?.token ||
    item?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token ||
    null
  );
}

export function parseTrackFromYouTubeItem(
  item: Record<string, any>,
  playlistId: string,
  idx: number,
  playlistTitle: string,
  defaultCover: string
): ResolvedYouTubeTrack | null {
  let videoId = '';
  let rawTitle = '';
  let channel = '';
  let trackCover = defaultCover;
  let lengthSec = 210;

  if (item?.playlistVideoRenderer) {
    const pvr = item.playlistVideoRenderer;
    videoId = pvr.videoId || '';
    rawTitle = pvr.title?.runs?.[0]?.text || pvr.title?.simpleText || '';
    channel = pvr.shortBylineText?.runs?.[0]?.text || 'YouTube Music';
    const thumbs = pvr.thumbnail?.thumbnails;
    if (Array.isArray(thumbs) && thumbs.length > 0) {
      trackCover = thumbs[thumbs.length - 1].url || defaultCover;
    }
    lengthSec = parseInt(pvr.lengthSeconds || '210', 10);
  } else if (item?.lockupViewModel) {
    const lvm = item.lockupViewModel;
    videoId = lvm.contentId || '';
    rawTitle =
      lvm.metadata?.lockupMetadataViewModel?.title?.content ||
      lvm.rendererContext?.accessibilityContext?.label ||
      '';
    const subDesc =
      lvm.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows;
    if (subDesc?.[0]?.elements?.[0]?.text?.content) {
      channel = subDesc[0].elements[0].text.content;
    }
    const thumbs = lvm.contentImage?.thumbnailViewModel?.image?.sources;
    if (Array.isArray(thumbs) && thumbs.length > 0) {
      trackCover = thumbs[thumbs.length - 1].url || defaultCover;
    }
  }

  if (
    !videoId ||
    !/^[a-zA-Z0-9_-]{11}$/.test(videoId) ||
    rawTitle === '[Deleted video]' ||
    rawTitle === '[Private video]'
  ) {
    return null;
  }

  const parts = rawTitle.split(/\s*[-–—:]\s*/);
  const artist =
    parts.length >= 2
      ? parts[0].trim()
      : channel
      ? channel.replace(/ - Topic$/, '').trim()
      : 'YouTube Music';
  const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : rawTitle;

  return {
    id: `yt-sync-${playlistId}-${idx}-${videoId}`,
    title: title
      .replace(
        /\s*[([](official\s*video|official\s*audio|4k|hd|remastered|lyrics|klip|video|audio|canlı|live)[)\]]/gi,
        ''
      )
      .trim(),
    artist: artist || 'YouTube Music',
    album: playlistTitle,
    genre: 'YouTube Music Senkron',
    rawMediaTitle: rawTitle,
    coverGradient: 'from-red-900 to-neutral-950',
    coverUrl: trackCover,
    durationSeconds: Number.isNaN(lengthSec) || lengthSec <= 0 ? 210 : lengthSec,
    bpm: 115,
    keyNote: 'A',
    catalogNumber: `YTM-${videoId}`,
    releaseYear: new Date().getFullYear(),
    soundType: 'rock',
    youtubeVideoId: videoId,
    timelineMarkers: [
      { second: 15, label: 'Giriş', emoji: '⚡' },
      { second: 60, label: 'Nakarat', emoji: '🔥' },
      { second: 120, label: 'Vokal', emoji: '✨' },
    ],
  };
}

export async function resolveYouTubeSearchVideoId(rawQuery: string): Promise<string | null> {
  const q = rawQuery.trim().slice(0, 200);
  if (!q) return null;

  const cacheKey = q.toLowerCase();
  const cached = searchVideoCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const ytRes = await fetchWithTimeout(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    { headers: YOUTUBE_REQUEST_HEADERS }
  );
  if (!ytRes.ok) {
    return null;
  }

  const text = await ytRes.text();
  const match = text.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
  const videoId = match?.[1] ?? null;
  searchVideoCache.set(cacheKey, videoId);
  return videoId;
}

export async function resolveYouTubePlaylist(playlistId: string): Promise<ResolvedYouTubePlaylist> {
  const cached = playlistCache.get(playlistId);
  if (cached) {
    return cached;
  }

  const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  const ytRes = await fetchWithTimeout(ytUrl, { headers: YOUTUBE_REQUEST_HEADERS });
  const html = await ytRes.text();

  let playlistTitle = 'YouTube Music Çalma Listesi';
  let playlistDesc = 'YouTube Music üzerinden senkronize edildi';
  let playlistCover = DEFAULT_PLAYLIST_COVER;
  const tracks: ResolvedYouTubeTrack[] = [];

  const jsonMatch =
    html.match(/var ytInitialData\s*=\s*({[\s\S]+?});<\/script>/) ||
    html.match(/ytInitialData\s*=\s*({[\s\S]+?});/);

  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  const clientVersion =
    html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261022.01.00';

  if (jsonMatch?.[1]) {
    try {
      const data = JSON.parse(jsonMatch[1]);
      if (data.metadata?.playlistMetadataRenderer?.title) {
        playlistTitle = data.metadata.playlistMetadataRenderer.title;
      } else if (data.header?.playlistHeaderRenderer?.title?.simpleText) {
        playlistTitle = data.header.playlistHeaderRenderer.title.simpleText;
      } else if (data.header?.playlistHeaderRenderer?.title?.runs?.[0]?.text) {
        playlistTitle = data.header.playlistHeaderRenderer.title.runs[0].text;
      }

      if (data.metadata?.playlistMetadataRenderer?.description) {
        playlistDesc = data.metadata.playlistMetadataRenderer.description;
      }

      const thumbList =
        data.microformat?.microformatDataRenderer?.thumbnail?.thumbnails ||
        data.header?.playlistHeaderRenderer?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer
          ?.thumbnail?.thumbnails;
      if (Array.isArray(thumbList) && thumbList.length > 0) {
        playlistCover = thumbList[thumbList.length - 1].url || DEFAULT_PLAYLIST_COVER;
      }

      const isr =
        data.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
          ?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer;
      const initialItems: Record<string, any>[] =
        isr?.contents?.[0]?.playlistVideoListRenderer?.contents || isr?.contents || [];

      let continuationToken: string | null = null;
      for (const item of initialItems) {
        const track = parseTrackFromYouTubeItem(
          item,
          playlistId,
          tracks.length,
          playlistTitle,
          playlistCover
        );
        if (track) tracks.push(track);
        const token = extractContinuationToken(item);
        if (token) continuationToken = token;
      }

      let pageCount = 0;
      while (continuationToken && apiKey && pageCount < 40) {
        try {
          const browseRes = await fetchWithTimeout(
            `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                context: { client: { clientName: 'WEB', clientVersion } },
                continuation: continuationToken,
              }),
            }
          );

          if (!browseRes.ok) break;
          const browseData = await browseRes.json();
          const contItems: Record<string, any>[] =
            browseData?.onResponseReceivedActions?.[0]?.appendContinuationItemsAction
              ?.continuationItems || [];
          continuationToken = null;

          for (const it of contItems) {
            const track = parseTrackFromYouTubeItem(
              it,
              playlistId,
              tracks.length,
              playlistTitle,
              playlistCover
            );
            if (track) tracks.push(track);
            const token = extractContinuationToken(it);
            if (token) continuationToken = token;
          }

          pageCount++;
        } catch (contErr) {
          console.warn('Playlist continuation fetch notice:', contErr);
          break;
        }
      }
    } catch (jsonErr) {
      console.warn('ytInitialData parse error:', jsonErr);
    }
  }

  if (tracks.length === 0) {
    const vidMatches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1]);
    const uniqueVids = [...new Set(vidMatches)].slice(0, 100);

    uniqueVids.forEach((vid, idx) => {
      tracks.push({
        id: `yt-sync-${playlistId}-${idx}-${vid}`,
        title: `YouTube Parça #${idx + 1}`,
        artist: playlistTitle,
        album: playlistTitle,
        genre: 'YouTube Music',
        rawMediaTitle: `YouTube Track ${vid}`,
        coverGradient: 'from-red-900 to-neutral-950',
        coverUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        durationSeconds: 210,
        bpm: 115,
        keyNote: 'C',
        catalogNumber: `YTM-${vid}`,
        releaseYear: new Date().getFullYear(),
        soundType: 'rock',
        youtubeVideoId: vid,
        timelineMarkers: [
          { second: 15, label: 'Giriş', emoji: '⚡' },
          { second: 60, label: 'Nakarat', emoji: '🔥' },
        ],
      });
    });
  }

  const totalSeconds = tracks.reduce((acc, t) => acc + (t.durationSeconds || 210), 0);
  const durationMin = Math.round(totalSeconds / 60);
  const durationFormatted =
    durationMin >= 60
      ? `${Math.floor(durationMin / 60)} sa ${durationMin % 60} dk`
      : `${durationMin} dk`;

  const playlist: ResolvedYouTubePlaylist = {
    id: `yt-pl-${playlistId}`,
    title: playlistTitle,
    description: playlistDesc,
    coverUrl: tracks[0]?.coverUrl || playlistCover,
    trackCount: tracks.length,
    duration: durationFormatted,
    genre: 'YouTube Music Hesabım',
    source: 'youtube_music',
    isFavorite: true,
    updatedAt: 'Tam liste içe aktarıldı (Sınırsız)',
    tracks,
  };

  if (tracks.length > 0) {
    playlistCache.set(playlistId, playlist);
  }
  return playlist;
}

export async function resolveYouTubeChannelPlaylists(rawHandle: string): Promise<{
  channelTitle: string;
  playlistIds: string[];
}> {
  const { cleanHandle, urls } = buildSafeYouTubeChannelUrls(rawHandle);
  const discoveredPlaylistIds = new Set<string>();
  let channelTitle = cleanHandle;

  for (const url of urls) {
    try {
      const pageRes = await fetchWithTimeout(url, { headers: YOUTUBE_REQUEST_HEADERS });
      if (!pageRes.ok) continue;
      const html = await pageRes.text();

      // Verify final response URL also remained on an allowed YouTube domain after redirects
      if (pageRes.url) {
        const finalHost = new URL(pageRes.url).hostname.toLowerCase();
        if (!ALLOWED_YOUTUBE_HOSTS.has(finalHost)) {
          continue;
        }
      }

      const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/);
      if (titleMatch?.[1]) {
        channelTitle = titleMatch[1];
      }

      const plMatches = [
        ...html.matchAll(/"playlistId":"((?:PL|OLAK5uy_|FL|UU)[a-zA-Z0-9_-]{10,})"/g),
      ].map((m) => m[1]);

      for (const pid of plMatches) {
        if (!pid.startsWith('RD')) {
          discoveredPlaylistIds.add(pid);
        }
      }
      if (discoveredPlaylistIds.size > 0) break;
    } catch {
      // Try fallback channel URL
    }
  }

  return {
    channelTitle,
    playlistIds: Array.from(discoveredPlaylistIds).slice(0, 10),
  };
}

export function getQueryParam(req: any, key: string): string {
  const fromQuery = req?.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery.trim();
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') return fromQuery[0].trim();
  if (typeof req?.url === 'string') {
    try {
      return (new URL(req.url, 'http://localhost').searchParams.get(key) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function sendJsonResponse(res: any, statusCode: number, body: unknown): any {
  if (res && typeof res.status === 'function') {
    res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
    return res.status(statusCode).json(body);
  }
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}
