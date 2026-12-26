import { useState, useEffect, useCallback, useRef } from 'react';
import { Song } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';
import {
  CURATED_FREQUENCY_ROOMS,
  resolveCuratedTrackCover,
} from '../services/curatedRoomsService';
import {
  getCanonicalTrackKey,
  getSongCanonicalKey,
  parseDeepLinkParams,
  findCanonicalCatalogMatch,
  ParsedDeepLinkParams,
} from '../services/canonicalTrackService';
import { resolveMusicLinkOrQuery, searchTracks } from '../services/musicResolver';
import { resetPlaybackTime } from '../services/playbackTimeStore';
import { soundEngine } from '../services/soundEngine';

export type { ParsedDeepLinkParams };
export { parseDeepLinkParams };

export interface DeepLinkInvite {
  song: Song;
  second: number;
  note?: string;
}

const SHARE_QUERY_KEYS = ['track', 'title', 'song', 'artist', 't', 'note'] as const;

function stripShareParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!SHARE_QUERY_KEYS.some((k) => params.has(k))) return;
    for (const k of SHARE_QUERY_KEYS) {
      params.delete(k);
    }
    const remaining = params.toString();
    const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  } catch {
    // ignore history errors in sandboxed iframes
  }
}

function findLocalCatalogMatch(parsed: ParsedDeepLinkParams): Song | null {
  const catalog: Song[] = [
    ...SAMPLE_SONGS,
    ...CURATED_FREQUENCY_ROOMS.flatMap((room) => room.tracks),
  ];
  return findCanonicalCatalogMatch(parsed, catalog);
}

/**
 * Resolves incoming shared moment links (/?track=...&artist=...&song=...&t=...&note=...) once on mount,
 * matching local + curated catalogs canonically and resolving any remote track dynamically.
 */
export function useDeepLinkInvite(options: {
  onStagePrimedSong: (song: Song) => void;
  onAcceptPlay: (song: Song, second: number) => void;
}) {
  const [deepLinkInvite, setDeepLinkInvite] = useState<DeepLinkInvite | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = parseDeepLinkParams(window.location.search);
    if (!parsed) return;

    let cancelled = false;

    const stageInvite = (resolvedSong: Song) => {
      if (cancelled) return;
      stripShareParamsFromUrl();
      optionsRef.current.onStagePrimedSong(resolvedSong);
      resetPlaybackTime(parsed.second, resolvedSong.durationSeconds || 210);
      soundEngine.primeSong(resolvedSong, parsed.second);
      setDeepLinkInvite({
        song: resolvedSong,
        second: parsed.second,
        ...(parsed.note ? { note: parsed.note } : {}),
      });
    };

    const localMatch = findLocalCatalogMatch(parsed);
    if (localMatch) {
      stageInvite(localMatch);
      if (!localMatch.coverUrl) {
        void resolveCuratedTrackCover(localMatch).then((resolvedUrl) => {
          if (cancelled || !resolvedUrl) return;
          const hydrated = { ...localMatch, coverUrl: resolvedUrl };
          optionsRef.current.onStagePrimedSong(hydrated);
          setDeepLinkInvite((prev) =>
            prev && prev.song.id === localMatch.id ? { ...prev, song: hydrated } : prev
          );
        });
      }
      return () => {
        cancelled = true;
      };
    }

    const query = `${parsed.artist} ${parsed.track}`.trim();
    if (!query) return;

    void (async () => {
      try {
        const results = await searchTracks(query, 3);
        const targetKey = parsed.artist
          ? getCanonicalTrackKey(parsed.artist, parsed.track)
          : '';
        let resolvedSong =
          (targetKey ? results.find((r) => getSongCanonicalKey(r) === targetKey) : undefined) ||
          results[0] ||
          null;
        if (!resolvedSong) {
          resolvedSong = await resolveMusicLinkOrQuery(query);
        }
        if (resolvedSong) {
          stageInvite(resolvedSong);
          return;
        }
      } catch {
        // Fallback below if transient network error occurred
      }

      if (!cancelled && parsed.track) {
        const fallbackSong: Song = {
          id: parsed.songId || `shared-${Date.now()}`,
          title: parsed.track,
          artist: parsed.artist || 'Sanatçı',
          album: '',
          genre: 'Alternatif',
          rawMediaTitle: parsed.artist ? `${parsed.artist} - ${parsed.track}` : parsed.track,
          coverGradient: 'from-zinc-700 to-zinc-900',
          durationSeconds: Math.max(210, parsed.second + 60),
          bpm: 118,
          keyNote: 'Am',
          catalogNumber: 'SHARED',
          releaseYear: 2026,
          soundType: 'indie',
          timelineMarkers: [],
          lyrics: [],
        };
        stageInvite(fallbackSong);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const acceptDeepLinkInvite = useCallback(() => {
    if (!deepLinkInvite) return;
    const { song, second } = deepLinkInvite;
    setDeepLinkInvite(null);
    stripShareParamsFromUrl();
    optionsRef.current.onAcceptPlay(song, second);
  }, [deepLinkInvite]);

  const dismissDeepLinkInvite = useCallback(() => {
    setDeepLinkInvite(null);
    stripShareParamsFromUrl();
  }, []);

  return {
    deepLinkInvite,
    acceptDeepLinkInvite,
    dismissDeepLinkInvite,
  };
}
