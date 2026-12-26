import { Song } from '../types';

export interface CompanionPlatformLink {
  id: 'spotify' | 'youtube_music' | 'apple_music';
  label: string;
  shortLabel: string;
  url: string;
}

const NOISE_SUFFIX_RE =
  /\s*[\(\[](?:official|music|lyric|lyrics|audio|video|hd|hq|4k|remaster(?:ed)?|live|acoustic|explicit|clean|feat\.?|ft\.?|visualizer|mv)[^\)\]]*[\)\]]/gi;

const TRAILING_TAG_RE =
  /\s*[-–|]\s*(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|remastered).*$/i;

const FEAT_TAIL_RE = /\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i;

function normalizeTurkishSegment(raw: string): string {
  return (raw || '')
    .replace(NOISE_SUFFIX_RE, '')
    .replace(TRAILING_TAG_RE, '')
    .replace(FEAT_TAIL_RE, '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Generates a deterministic, platform-independent canonical key for any track
 * so Spotify, YouTube Music, and Apple Music listeners share the exact same
 * Moment Drops (Saniye İzleri) and room presence thread.
 */
export function getCanonicalTrackKey(artist: string, title: string, fallbackId?: string): string {
  const normArtist = normalizeTurkishSegment(artist);
  const normTitle = normalizeTurkishSegment(title);

  if (normArtist && normTitle) {
    return `${normArtist}::${normTitle}`;
  }
  if (normTitle) {
    return `track::${normTitle}`;
  }
  return fallbackId ? `id::${fallbackId}` : 'track::unknown';
}

export function getSongCanonicalKey(song: Pick<Song, 'id' | 'artist' | 'title'> | null | undefined): string {
  if (!song) return 'track::unknown';
  return getCanonicalTrackKey(song.artist, song.title, song.id);
}

/**
 * Generates legal companion handoff links so users can open any discovered
 * track directly in their preferred licensed streaming app.
 */
export function getCompanionPlatformLinks(song: Pick<Song, 'artist' | 'title' | 'youtubeVideoId'>): CompanionPlatformLink[] {
  const cleanQuery = `${song.artist || ''} ${song.title || ''}`.replace(/\s+/g, ' ').trim();
  const encoded = encodeURIComponent(cleanQuery);

  const ytMusicUrl = song.youtubeVideoId
    ? `https://music.youtube.com/watch?v=${encodeURIComponent(song.youtubeVideoId)}`
    : `https://music.youtube.com/search?q=${encoded}`;

  return [
    {
      id: 'spotify',
      label: "Spotify'da Aç",
      shortLabel: 'Spotify',
      url: `https://open.spotify.com/search/${encoded}`,
    },
    {
      id: 'youtube_music',
      label: "YT Music'te Aç",
      shortLabel: 'YT Music',
      url: ytMusicUrl,
    },
    {
      id: 'apple_music',
      label: "Apple Music'te Aç",
      shortLabel: 'Apple Music',
      url: `https://music.apple.com/search?term=${encoded}`,
    },
  ];
}

export interface ParsedDeepLinkParams {
  track: string;
  artist: string;
  songId: string;
  second: number;
  note?: string;
}

/**
 * Pure deep-link query parser supporting canonical share params (?track=&artist=&song=&t=&note=)
 * as well as legacy (?song=&t=) and (?title=&t=) forms.
 */
export function parseDeepLinkParams(search: string): ParsedDeepLinkParams | null {
  const params = new URLSearchParams(search || '');
  const track = (params.get('track') || params.get('title') || '').trim().slice(0, 140);
  const artist = (params.get('artist') || '').trim().slice(0, 140);
  const songId = (params.get('song') || '').trim().slice(0, 128);
  if (!track && !songId) return null;

  const rawSecond = Number(params.get('t'));
  const second = Number.isFinite(rawSecond)
    ? Math.min(7200, Math.max(0, Math.floor(rawSecond)))
    : 0;
  const cleanNote = (params.get('note') || '').replace(/\s+/g, ' ').trim().slice(0, 140);

  return {
    track,
    artist,
    songId,
    second,
    ...(cleanNote ? { note: cleanNote } : {}),
  };
}

/**
 * Matches parsed deep-link parameters against any local catalog (SAMPLE_SONGS + curated room pools)
 * by exact songId, canonical Turkish-normalized artist::title key, or title fallback.
 */
export function findCanonicalCatalogMatch(
  parsed: ParsedDeepLinkParams,
  catalog: ReadonlyArray<Song>
): Song | null {
  if (parsed.songId) {
    const byId = catalog.find((s) => s.id === parsed.songId);
    if (byId) return byId;
  }

  if (parsed.track && parsed.artist) {
    const targetKey = getCanonicalTrackKey(parsed.artist, parsed.track);
    if (targetKey) {
      const byCanonical = catalog.find((s) => getSongCanonicalKey(s) === targetKey);
      if (byCanonical) return byCanonical;
    }
  }

  if (parsed.track) {
    const normTitle = parsed.track.toLowerCase();
    const normArtist = parsed.artist.toLowerCase();
    const byTitle = catalog.find(
      (s) =>
        s.title.trim().toLowerCase() === normTitle &&
        (!normArtist || s.artist.trim().toLowerCase() === normArtist)
    );
    if (byTitle) return byTitle;
  }

  return null;
}
