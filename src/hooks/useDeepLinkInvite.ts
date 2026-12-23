import { useState, useEffect, useCallback, useRef } from 'react';
import { Song } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';
import { resolveMusicLinkOrQuery, searchTracks } from '../services/musicResolver';
import { resetPlaybackTime } from '../services/playbackTimeStore';
import { soundEngine } from '../services/soundEngine';

export interface DeepLinkInvite {
  song: Song;
  second: number;
}

function stripShareParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('track') && !params.has('artist') && !params.has('t')) return;
    params.delete('track');
    params.delete('artist');
    params.delete('t');
    const remaining = params.toString();
    const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  } catch {
    // ignore history errors in sandboxed iframes
  }
}

/**
 * Resolves incoming shared moment links (/?track=...&artist=...&t=...) once on mount,
 * priming the audio engine and surfacing an autoplay-safe invite banner.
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
    const params = new URLSearchParams(window.location.search);
    const trackParam = (params.get('track') || '').trim();
    if (!trackParam) return;

    const artistParam = (params.get('artist') || '').trim();
    const tParam = params.get('t');
    const targetSecond = Math.max(0, Math.floor(Number(tParam) || 0));

    let cancelled = false;

    const stageInvite = (resolvedSong: Song) => {
      if (cancelled) return;
      stripShareParamsFromUrl();
      optionsRef.current.onStagePrimedSong(resolvedSong);
      resetPlaybackTime(targetSecond, resolvedSong.durationSeconds || 210);
      soundEngine.primeSong(resolvedSong, targetSecond);
      setDeepLinkInvite({ song: resolvedSong, second: targetSecond });
    };

    const localMatch = SAMPLE_SONGS.find(
      (s) =>
        s.title.trim().toLowerCase() === trackParam.toLowerCase() &&
        (!artistParam || s.artist.trim().toLowerCase() === artistParam.toLowerCase())
    );

    if (localMatch) {
      stageInvite(localMatch);
      return () => {
        cancelled = true;
      };
    }

    const query = `${artistParam} ${trackParam}`.trim();
    if (!query) return;

    void (async () => {
      try {
        const results = await searchTracks(query, 1);
        let resolvedSong = results[0] || null;
        if (!resolvedSong) {
          resolvedSong = await resolveMusicLinkOrQuery(query);
        }
        if (resolvedSong) {
          stageInvite(resolvedSong);
        }
      } catch {
        // Ignore transient search errors on deep link boot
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
