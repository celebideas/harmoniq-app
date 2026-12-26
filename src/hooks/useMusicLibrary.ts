import { useState, useEffect, useRef, useCallback } from 'react';
import { SAMPLE_SONGS } from '../data/mockData';
import {
  PersonalMusicTaste,
  Song,
  SubscribedChannelDetail,
  UserPlaylist,
} from '../types';
import {
  cleanNonMusicArtists,
  purgeNonMusicFromLocalStorage,
} from '../services/artistFilterService';
import {
  extractYouTubePlaylistId,
  fetchAllUserYouTubeMusicData,
  fetchSilentPlaylistUpdates,
  getCachedAccessToken,
  getPersistentYouTubeAccount,
  getPersistentYouTubeLibrary,
  registerSyncedPlaylistIds,
  savePersistentYouTubeAccount,
  savePersistentYouTubeLibrary,
} from '../services/googleAuthService';
import { syncYouTubeLibraryByInput } from '../services/musicResolver';
import {
  STORAGE_KEYS,
  safeLocalStorageGet,
  safeLocalStorageSet,
} from '../services/storageService';
import {
  DEFAULT_PERSONAL_TASTE,
  derivePersonalTasteFromData,
} from '../services/tasteSyncService';

export const LAST_PLAYED_SONG_KEY = 'lisphere_last_played_song';
export const LAST_PLAYED_SECOND_KEY = 'lisphere_last_played_second';

export function isTemplatePlaylist(id: string): boolean {
  return id === 'pl-yc-liked' || id === 'pl-yc-mix' || id === 'pl-yc-night';
}

export function isTemplateSong(id: string): boolean {
  return (
    id === 'song-duman' ||
    id === 'song-morveotesi' ||
    id === 'song-arctic' ||
    id === 'song-jakuzi' ||
    id === 'song-teoman' ||
    id === 'song-shepastaway'
  );
}

export function resolveInitialPlaybackFromStorage(): { song: Song | null; second: number } {
  let resolvedSong: Song | null = null;
  let resolvedSecond = 0;

  if (typeof window === 'undefined') {
    return { song: null, second: 0 };
  }

  try {
    const parsedSong = safeLocalStorageGet<Song | null>(LAST_PLAYED_SONG_KEY, null);
    if (parsedSong && parsedSong.id && parsedSong.title) {
      resolvedSong = parsedSong;
      const savedSecRaw = localStorage.getItem(LAST_PLAYED_SECOND_KEY);
      const parsedSec = savedSecRaw ? Number(savedSecRaw) : 0;
      if (Number.isFinite(parsedSec) && parsedSec > 0) {
        resolvedSecond = Math.floor(parsedSec);
      }
    }
  } catch {
    // ignore storage parse error
  }

  if (!resolvedSong) {
    try {
      const persistedLib = getPersistentYouTubeLibrary();
      const libFav = persistedLib?.favoriteSongs?.find((s: Song) => s && !isTemplateSong(s.id));
      const libPlTrack = persistedLib?.playlists
        ?.filter((p: UserPlaylist) => !isTemplatePlaylist(p.id))
        .flatMap((p: UserPlaylist) => p.tracks || [])
        .find((s: Song) => s && !isTemplateSong(s.id));

      if (libFav) {
        resolvedSong = libFav;
      } else if (libPlTrack) {
        resolvedSong = libPlTrack;
      } else {
        const parsedFavs = safeLocalStorageGet<Song[]>(STORAGE_KEYS.FAVORITE_SONGS, []);
        const firstRealFav = parsedFavs.find((s: Song) => s && !isTemplateSong(s.id));
        if (firstRealFav) {
          resolvedSong = firstRealFav;
        } else {
          const parsedPls = safeLocalStorageGet<UserPlaylist[]>(STORAGE_KEYS.PLAYLISTS, []);
          const firstRealPlTrack = parsedPls
            .filter((p: UserPlaylist) => !isTemplatePlaylist(p.id))
            .flatMap((p: UserPlaylist) => p.tracks || [])
            .find((s: Song) => s && !isTemplateSong(s.id));
          if (firstRealPlTrack) {
            resolvedSong = firstRealPlTrack;
          }
        }
      }
    } catch {
      // ignore storage parse error
    }
  }

  return { song: resolvedSong, second: resolvedSecond };
}

export interface UseMusicLibraryParams {
  googleUser: { name: string; email: string; photoUrl?: string } | null;
  userAvatarUrl: string | null;
  showToast: (message: string, durationMs?: number) => void;
  onArtistsUpdatedForCompatibility: (artists: string[]) => void;
  onTabVisible?: () => void;
}

export function useMusicLibrary({
  googleUser,
  userAvatarUrl,
  showToast,
  onArtistsUpdatedForCompatibility,
  onTabVisible,
}: UseMusicLibraryParams) {
  const [syncedPlaylists, setSyncedPlaylists] = useState<UserPlaylist[]>(() => {
    if (typeof window !== 'undefined') {
      const persistedLib = getPersistentYouTubeLibrary();
      if (persistedLib && persistedLib.playlists.length > 0) {
        return persistedLib.playlists.filter((p: UserPlaylist) => !isTemplatePlaylist(p.id));
      }
      const parsed = safeLocalStorageGet<UserPlaylist[]>(STORAGE_KEYS.PLAYLISTS, []);
      if (Array.isArray(parsed)) {
        return parsed.filter((p: UserPlaylist) => !isTemplatePlaylist(p.id));
      }
    }
    return [];
  });

  const [favoriteSongs, setFavoriteSongs] = useState<Song[]>(() => {
    if (typeof window !== 'undefined') {
      const persistedLib = getPersistentYouTubeLibrary();
      if (persistedLib && persistedLib.favoriteSongs.length > 0) {
        return persistedLib.favoriteSongs.filter((s: Song) => !isTemplateSong(s.id));
      }
      const parsed = safeLocalStorageGet<Song[]>(STORAGE_KEYS.FAVORITE_SONGS, []);
      if (Array.isArray(parsed)) {
        return parsed.filter((s: Song) => !isTemplateSong(s.id));
      }
    }
    return [];
  });

  const [favoriteArtists, setFavoriteArtists] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      const persistedLib = getPersistentYouTubeLibrary();
      const bootSongs: Song[] = [
        ...(persistedLib?.favoriteSongs || []),
        ...(persistedLib?.playlists || []).flatMap((p) => p.tracks || []),
        ...safeLocalStorageGet<Song[]>(STORAGE_KEYS.FAVORITE_SONGS, []),
        ...safeLocalStorageGet<UserPlaylist[]>(STORAGE_KEYS.PLAYLISTS, []).flatMap(
          (p) => (Array.isArray(p?.tracks) ? p.tracks : [])
        ),
      ];

      if (persistedLib && persistedLib.favoriteArtists.length > 0) {
        return cleanNonMusicArtists(persistedLib.favoriteArtists, bootSongs);
      }
      const parsed = safeLocalStorageGet<string[]>(STORAGE_KEYS.FAVORITE_ARTISTS, []);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return cleanNonMusicArtists(parsed, bootSongs);
      }
    }
    return [];
  });

  const [subscribedChannels, setSubscribedChannels] = useState<SubscribedChannelDetail[]>(() =>
    safeLocalStorageGet<SubscribedChannelDetail[]>(STORAGE_KEYS.SUBSCRIBED_CHANNELS, [])
  );

  const [personalTaste, setPersonalTaste] = useState<PersonalMusicTaste>(DEFAULT_PERSONAL_TASTE);
  const [isTasteSynced, setIsTasteSynced] = useState<boolean>(false);

  const [isYouTubeConnected, setIsYouTubeConnected] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const persisted = getPersistentYouTubeAccount();
      return Boolean(persisted) || localStorage.getItem('lisphere_youtube_connected') === 'true';
    }
    return false;
  });
  const [hasActiveYouTubeToken, setHasActiveYouTubeToken] = useState<boolean>(false);
  const [silentSyncNotice, setSilentSyncNotice] = useState<string | null>(null);
  const silentSyncNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentSyncExecutedRef = useRef<boolean>(false);
  const [syncDiagnosticError, setSyncDiagnosticError] = useState<string | null>(null);

  const [youtubeAccount, setYoutubeAccount] = useState<{
    email: string;
    handle: string;
    name: string;
  }>(() => {
    if (typeof window !== 'undefined') {
      const persisted = getPersistentYouTubeAccount();
      if (persisted) {
        return {
          email: persisted.email || '',
          handle: persisted.handle || '@muziksever',
          name: persisted.name || 'Müzik Kaşifi',
        };
      }
      const parsed = safeLocalStorageGet<{ email: string; handle: string; name: string } | null>(
        STORAGE_KEYS.ACCOUNT,
        null
      );
      if (parsed && parsed.email !== 'contact.yasincelebi@gmail.com') {
        return parsed;
      }
    }
    return {
      email: '',
      handle: '@muziksever',
      name: 'Müzik Kaşifi',
    };
  });

  const callbacksRef = useRef({
    onArtistsUpdatedForCompatibility,
    onTabVisible,
  });
  callbacksRef.current = {
    onArtistsUpdatedForCompatibility,
    onTabVisible,
  };

  useEffect(() => {
    return () => {
      if (silentSyncNoticeTimerRef.current) {
        clearTimeout(silentSyncNoticeTimerRef.current);
      }
    };
  }, []);

  // Purge non-music YouTube channels (science, education, tech, vlog) on mount
  useEffect(() => {
    const allTracks = [
      ...favoriteSongs,
      ...syncedPlaylists.flatMap((p) => p.tracks || []),
    ];
    const { removedArtists, cleanArtists } = purgeNonMusicFromLocalStorage(
      favoriteSongs,
      syncedPlaylists
    );
    if (removedArtists.length > 0) {
      setFavoriteArtists(cleanArtists);
    } else {
      setFavoriteArtists((prev) => {
        const cleaned = cleanNonMusicArtists(prev, allTracks);
        return cleaned.length !== prev.length ? cleaned : prev;
      });
    }
    const cleanedChannels = safeLocalStorageGet<SubscribedChannelDetail[]>(
      STORAGE_KEYS.SUBSCRIBED_CHANNELS,
      []
    );
    if (cleanedChannels.length > 0) {
      setSubscribedChannels(cleanedChannels);
    }
  }, []);

  const handleLoadPopularCollection = useCallback(() => {
    const popularPlaylists: UserPlaylist[] = [
      {
        id: 'pl-turkce-rock-klasikler',
        title: 'Türkçe Rock & Grunge Frekansları',
        description: 'Duman, Mor ve Ötesi, Teoman ve döneme damgasını vuran kült riff’ler.',
        coverUrl:
          'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=500&auto=format&fit=crop&q=80',
        trackCount: 4,
        duration: '14:20',
        genre: 'Türkçe Rock',
        source: 'custom',
        tracks: [SAMPLE_SONGS[0], SAMPLE_SONGS[1], SAMPLE_SONGS[4], SAMPLE_SONGS[2]],
        isFavorite: true,
        updatedAt: 'Az önce',
      },
      {
        id: 'pl-gece-indie-darkwave',
        title: 'Gece Yarısı Alternatif & Karanlık Dalga',
        description: 'She Past Away, Jakuzi, Arctic Monkeys ile post-punk ve synth dalgaları.',
        coverUrl:
          'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80',
        trackCount: 3,
        duration: '11:45',
        genre: 'Alternatif & Karanlık Dalga',
        source: 'custom',
        tracks: [SAMPLE_SONGS[5], SAMPLE_SONGS[3], SAMPLE_SONGS[2]],
        isFavorite: true,
        updatedAt: 'Az önce',
      },
      {
        id: 'pl-kadikoy-akustik-lofi',
        title: 'Kadıköy Akustik & Lo-Fi Odası',
        description: 'Yağmurlu Moda sokakları, analog gitarlar ve derin melodi rezonansı.',
        coverUrl:
          'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80',
        trackCount: 3,
        duration: '10:50',
        genre: 'Akustik & Lo-Fi',
        source: 'custom',
        tracks: [SAMPLE_SONGS[4], SAMPLE_SONGS[0], SAMPLE_SONGS[3]],
        isFavorite: false,
        updatedAt: 'Az önce',
      },
    ];

    const initialFavSongs = SAMPLE_SONGS.slice(0, 4);
    const initialFavArtists = [
      'Duman',
      'Mor ve Ötesi',
      'Arctic Monkeys',
      'Teoman',
      'She Past Away',
    ];

    setSyncedPlaylists(popularPlaylists);
    setFavoriteSongs(initialFavSongs);
    setFavoriteArtists(initialFavArtists);
    safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, popularPlaylists);
    safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, initialFavSongs);
    safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, initialFavArtists);
    showToast('Popüler Türkçe Rock & Alternatif koleksiyonu kütüphanene eklendi!', 3500);
  }, [showToast]);

  const handleToggleFavoriteSong = useCallback(
    (song: Song) => {
      setFavoriteSongs((prev) => {
        const exists = prev.some(
          (s) =>
            s.id === song.id ||
            (s.title.toLowerCase() === song.title.toLowerCase() &&
              s.artist.toLowerCase() === song.artist.toLowerCase())
        );
        let updated: Song[];
        if (exists) {
          updated = prev.filter(
            (s) =>
              !(
                s.id === song.id ||
                (s.title.toLowerCase() === song.title.toLowerCase() &&
                  s.artist.toLowerCase() === song.artist.toLowerCase())
              )
          );
          showToast(`"${song.title}" favorilerden çıkarıldı.`, 3000);
        } else {
          updated = [song, ...prev];
          showToast(`"${song.title}" favorilerine eklendi.`, 3000);
        }
        safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, updated);
        return updated;
      });
    },
    [showToast]
  );

  const handleToggleFavoriteArtist = useCallback(
    (artistName: string) => {
      setFavoriteArtists((prev) => {
        const exists = prev.some((a) => a.toLowerCase() === artistName.toLowerCase());
        let updated: string[];
        if (exists) {
          updated = prev.filter((a) => a.toLowerCase() !== artistName.toLowerCase());
          showToast(`"${artistName}" kaldırıldı.`, 3000);
        } else {
          updated = [artistName, ...prev];
          showToast(`"${artistName}" sanatçılarına eklendi.`, 3000);
        }
        safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, updated);
        return updated;
      });
    },
    [showToast]
  );

  const handleAddFavoriteArtist = useCallback(
    (artistName: string) => {
      const trimmed = artistName.trim();
      if (!trimmed) return;
      setFavoriteArtists((prev) => {
        if (prev.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
          return prev;
        }
        const updated = [trimmed, ...prev];
        safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, updated);
        setPersonalTaste((pt) => ({
          ...pt,
          topArtists: Array.from(new Set([trimmed, ...pt.topArtists])).slice(0, 15),
        }));
        callbacksRef.current.onArtistsUpdatedForCompatibility([trimmed]);
        showToast(`"${trimmed}" sanatçılarına eklendi.`, 3000);
        return updated;
      });
    },
    [showToast]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setSyncedPlaylists((prev) => {
        const updated = prev.filter((p) => p.id !== playlistId);
        safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, updated);
        return updated;
      });
      showToast('Çalma listesi kaldırıldı.', 3000);
    },
    [showToast]
  );

  const syncFromYouTubeAccessToken = useCallback(
    async (token: string, userName?: string, userEmail?: string) => {
      try {
        setHasActiveYouTubeToken(true);
        setSyncDiagnosticError(null);
        showToast(
          'YouTube Music çalma listelerin, beğendiğin şarkılar ve sanatçıların çekiliyor...',
          4000
        );
        const ytData = await fetchAllUserYouTubeMusicData(token);

        let finalPlaylists = syncedPlaylists;
        if (ytData.playlists && ytData.playlists.length > 0) {
          finalPlaylists = ytData.playlists;
          setSyncedPlaylists(finalPlaylists);
          safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, finalPlaylists);
        }

        let finalFavoriteSongs = favoriteSongs;
        if (ytData.favoriteSongs && ytData.favoriteSongs.length > 0) {
          finalFavoriteSongs = ytData.favoriteSongs;
          setFavoriteSongs(finalFavoriteSongs);
          safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, finalFavoriteSongs);
        }

        let finalFavoriteArtists = favoriteArtists;
        if (ytData.favoriteArtists && ytData.favoriteArtists.length > 0) {
          finalFavoriteArtists = ytData.favoriteArtists;
          setFavoriteArtists(finalFavoriteArtists);
          safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, finalFavoriteArtists);
        }

        if (ytData.allSubscribedChannels && ytData.allSubscribedChannels.length > 0) {
          setSubscribedChannels(ytData.allSubscribedChannels);
          safeLocalStorageSet(STORAGE_KEYS.SUBSCRIBED_CHANNELS, ytData.allSubscribedChannels);
        }

        const name = userName || googleUser?.name || youtubeAccount.name || 'Müzik Kaşifi';
        const handle = userEmail
          ? `@${userEmail.split('@')[0]}`
          : youtubeAccount.handle || '@muziksever';
        const updatedTaste = derivePersonalTasteFromData(
          name,
          handle,
          finalPlaylists,
          finalFavoriteSongs,
          finalFavoriteArtists
        );
        setPersonalTaste(updatedTaste);
        setIsTasteSynced(true);
        setIsYouTubeConnected(true);

        savePersistentYouTubeLibrary({
          playlists: finalPlaylists,
          favoriteSongs: finalFavoriteSongs,
          favoriteArtists: finalFavoriteArtists,
        });
        const ytIds = finalPlaylists
          .map((p) => extractYouTubePlaylistId(p.id))
          .filter((id): id is string => Boolean(id));
        if (ytIds.length > 0) {
          registerSyncedPlaylistIds(ytIds);
        }

        const allArtists = [
          ...finalFavoriteArtists,
          ...finalPlaylists.flatMap((p) => p.tracks.map((t) => t.artist)),
        ];
        callbacksRef.current.onArtistsUpdatedForCompatibility(allArtists);

        if (ytData.errors && ytData.errors.length > 0) {
          const combinedErr = ytData.errors.join(' | ');
          setSyncDiagnosticError(combinedErr);
          if (
            ytData.playlists.length === 0 &&
            ytData.favoriteSongs.length === 0 &&
            ytData.favoriteArtists.length === 0
          ) {
            showToast(ytData.errors[0], 5500);
            return;
          }
        }

        showToast(
          `${finalPlaylists.length} liste, ${finalFavoriteSongs.length} beğenilen şarkı ve ${finalFavoriteArtists.length} sanatçı senkronize edildi.`,
          4500
        );
      } catch (err: unknown) {
        const errMessage = err instanceof Error ? err.message : 'Bağlantı kurulamadı.';
        const detailedMsg = `YouTube Music senkronizasyonu sırasında hata oluştu: ${errMessage}`;
        setSyncDiagnosticError(detailedMsg);
        showToast(detailedMsg, 5000);
      }
    },
    [googleUser, youtubeAccount, syncedPlaylists, favoriteSongs, favoriteArtists, showToast]
  );

  const handleImportPlaylistUrl = useCallback(
    async (urlOrId: string): Promise<boolean> => {
      try {
        setSyncDiagnosticError(null);
        showToast('YouTube Music verilerin çözümleniyor ve aktarılıyor...', 4000);
        const result = await syncYouTubeLibraryByInput(urlOrId);
        const hasData =
          result.playlists.length > 0 || result.songs.length > 0 || result.artists.length > 0;

        if (hasData) {
          let nextPlaylistsSnapshot = syncedPlaylists;
          if (result.playlists.length > 0) {
            const newIds = new Set(result.playlists.map((p) => p.id));
            nextPlaylistsSnapshot = [
              ...result.playlists,
              ...syncedPlaylists.filter((p) => !newIds.has(p.id)),
            ];
            setSyncedPlaylists((prev) => {
              const filtered = prev.filter((p) => !newIds.has(p.id));
              const updated = [...result.playlists, ...filtered];
              safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, updated);
              return updated;
            });
          }

          let nextSongsSnapshot = favoriteSongs;
          if (result.songs.length > 0) {
            setFavoriteSongs((prev) => {
              const existingKeys = new Set(
                prev.map((s) => s.youtubeVideoId || `${s.artist}-${s.title}`.toLowerCase())
              );
              const freshTracks = result.songs.filter(
                (t) =>
                  !existingKeys.has(t.youtubeVideoId || `${t.artist}-${t.title}`.toLowerCase())
              );
              const updated = [...freshTracks, ...prev];
              nextSongsSnapshot = updated;
              safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, updated);
              return updated;
            });
          }

          let nextArtistsSnapshot = favoriteArtists;
          if (result.artists.length > 0) {
            nextArtistsSnapshot = Array.from(new Set([...result.artists, ...favoriteArtists]));
            setFavoriteArtists((prev) => {
              const merged = Array.from(new Set([...result.artists, ...prev]));
              safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, merged);
              return merged;
            });
            setPersonalTaste((prev) => ({
              ...prev,
              topArtists: Array.from(new Set([...result.artists, ...prev.topArtists])).slice(
                0,
                15
              ),
              totalTracksAnalyzed: prev.totalTracksAnalyzed + result.songs.length,
            }));
            callbacksRef.current.onArtistsUpdatedForCompatibility(result.artists);
          }

          const importedYtIds = [
            extractYouTubePlaylistId(urlOrId),
            ...result.playlists.map((p) => extractYouTubePlaylistId(p.id)),
          ].filter((id): id is string => Boolean(id));

          if (importedYtIds.length > 0) {
            registerSyncedPlaylistIds(importedYtIds);
            setIsYouTubeConnected(true);
          }
          savePersistentYouTubeLibrary({
            playlists: nextPlaylistsSnapshot,
            favoriteSongs: nextSongsSnapshot,
            favoriteArtists: nextArtistsSnapshot,
          });

          showToast(
            `${result.playlists.length} çalma listesi, ${result.songs.length} şarkı ve ${result.artists.length} sanatçı kütüphanene aktarıldı.`,
            4500
          );
          return true;
        }

        const detailedReason =
          result.errors && result.errors.length > 0
            ? result.errors.join(' ')
            : 'Liste bulunamadı. Lütfen YouTube Music çalma listesi linkini (Herkese Açık veya Liste Dışı) yapıştırın.';
        setSyncDiagnosticError(detailedReason);
        showToast(detailedReason, 5000);
        return false;
      } catch (err: unknown) {
        const errMessage = err instanceof Error ? err.message : 'Bağlantı hatası';
        const msg = `Çalma listesi aktarılırken hata oluştu: ${errMessage}`;
        setSyncDiagnosticError(msg);
        showToast(msg, 4500);
        return false;
      }
    },
    [syncedPlaylists, favoriteSongs, favoriteArtists, showToast]
  );

  const handlePersistentChannelConnect = useCallback(
    async (data: {
      name?: string;
      handle: string;
      playlistUrl?: string;
    }): Promise<boolean> => {
      const cleanHandle = data.handle.startsWith('@') ? data.handle : `@${data.handle}`;
      const displayName =
        data.name ||
        (youtubeAccount.name && youtubeAccount.name !== 'Müzik Kaşifi'
          ? youtubeAccount.name
          : cleanHandle.replace(/^@/, ''));

      const extractedListId = data.playlistUrl
        ? extractYouTubePlaylistId(data.playlistUrl)
        : null;

      savePersistentYouTubeAccount({
        name: displayName,
        email: youtubeAccount.email || '',
        avatar: userAvatarUrl || undefined,
        handle: cleanHandle,
        syncedPlaylistIds: extractedListId ? [extractedListId] : [],
        authMode: 'channel_link',
      });

      setYoutubeAccount((prev) => ({
        ...prev,
        name: displayName,
        handle: cleanHandle,
      }));
      setIsYouTubeConnected(true);
      setIsTasteSynced(true);

      if (data.playlistUrl) {
        await handleImportPlaylistUrl(data.playlistUrl);
      } else if (cleanHandle) {
        await handleImportPlaylistUrl(cleanHandle);
      }

      showToast(
        `✓ ${cleanHandle} kalıcı olarak bağlandı! Kütüphanen otomatik güncel kalacak.`,
        4000
      );
      return true;
    },
    [youtubeAccount.name, youtubeAccount.email, userAvatarUrl, handleImportPlaylistUrl, showToast]
  );

  const autoSyncUserData = useCallback(async () => {
    try {
      const token = getCachedAccessToken();
      if (token) {
        setHasActiveYouTubeToken(true);
        const ytData = await fetchAllUserYouTubeMusicData(token);
        if (ytData.playlists && ytData.playlists.length > 0) {
          setSyncedPlaylists(ytData.playlists);
          safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, ytData.playlists);
        }
        if (ytData.favoriteSongs && ytData.favoriteSongs.length > 0) {
          setFavoriteSongs(ytData.favoriteSongs);
          safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, ytData.favoriteSongs);
        }
        if (ytData.favoriteArtists && ytData.favoriteArtists.length > 0) {
          setFavoriteArtists(ytData.favoriteArtists);
          safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, ytData.favoriteArtists);
        }
        if (ytData.errors && ytData.errors.length > 0) {
          setSyncDiagnosticError(ytData.errors.join(' | '));
        }

        const updatedTaste = derivePersonalTasteFromData(
          googleUser?.name || youtubeAccount.name || 'Müzik Kaşifi',
          googleUser?.email
            ? `@${googleUser.email.split('@')[0]}`
            : youtubeAccount.handle || '@muziksever',
          ytData.playlists.length > 0 ? ytData.playlists : syncedPlaylists,
          ytData.favoriteSongs.length > 0 ? ytData.favoriteSongs : favoriteSongs,
          ytData.favoriteArtists.length > 0 ? ytData.favoriteArtists : favoriteArtists
        );
        setPersonalTaste(updatedTaste);
        setIsTasteSynced(true);

        const allArtists = [
          ...ytData.favoriteArtists,
          ...ytData.playlists.flatMap((p) => p.tracks.map((t) => t.artist)),
        ];
        callbacksRef.current.onArtistsUpdatedForCompatibility(allArtists);
        return;
      }

      setHasActiveYouTubeToken(false);
      setPersonalTaste((prev) =>
        derivePersonalTasteFromData(
          googleUser?.name || prev.accountName,
          googleUser?.email ? `@${googleUser.email.split('@')[0]}` : prev.accountHandle,
          syncedPlaylists,
          favoriteSongs,
          favoriteArtists
        )
      );

      const allArtists = [
        ...favoriteArtists,
        ...syncedPlaylists.flatMap((p) => p.tracks.map((t) => t.artist)),
      ];
      callbacksRef.current.onArtistsUpdatedForCompatibility(allArtists);
    } catch {
      // Ignore background sync transient errors
    }
  }, [googleUser, youtubeAccount.name, youtubeAccount.handle, syncedPlaylists, favoriteSongs, favoriteArtists]);

  useEffect(() => {
    void autoSyncUserData();

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startSyncInterval = () => {
      if (intervalId) clearInterval(intervalId);
      const delay =
        typeof document !== 'undefined' && document.visibilityState === 'hidden'
          ? 300000
          : 60000;
      intervalId = setInterval(() => {
        void autoSyncUserData();
      }, delay);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void autoSyncUserData();
        callbacksRef.current.onTabVisible?.();
      }
      startSyncInterval();
    };

    startSyncInterval();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoSyncUserData]);

  // Silent OAuth-free background auto-sync on app mount
  useEffect(() => {
    if (silentSyncExecutedRef.current) return;
    silentSyncExecutedRef.current = true;

    const persistedAcc = getPersistentYouTubeAccount();
    const playlistIdsFromState = syncedPlaylists
      .map((p) => extractYouTubePlaylistId(p.id))
      .filter((id): id is string => Boolean(id));
    const allTargetIds = Array.from(
      new Set([...(persistedAcc?.syncedPlaylistIds || []), ...playlistIdsFromState])
    );

    if (!persistedAcc && allTargetIds.length === 0) return;

    if (persistedAcc) {
      setIsYouTubeConnected(true);
    }
    if (allTargetIds.length === 0) return;

    let cancelled = false;
    fetchSilentPlaylistUpdates(allTargetIds, syncedPlaylists)
      .then((res) => {
        if (cancelled) return;
        if (res.updatedPlaylists.length > 0) {
          setSyncedPlaylists(res.updatedPlaylists);
          safeLocalStorageSet(STORAGE_KEYS.PLAYLISTS, res.updatedPlaylists);
        }
        if (res.freshSongs.length > 0) {
          setFavoriteSongs((prev) => {
            const existingKeys = new Set(
              prev.map((s) => s.youtubeVideoId || `${s.artist}-${s.title}`.toLowerCase())
            );
            const brandNew = res.freshSongs.filter(
              (s) => !existingKeys.has(s.youtubeVideoId || `${s.artist}-${s.title}`.toLowerCase())
            );
            const merged = [...brandNew, ...prev];
            safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, merged);
            return merged;
          });
        }
        if (res.freshArtists.length > 0) {
          setFavoriteArtists((prev) => {
            const merged = Array.from(new Set([...res.freshArtists, ...prev]));
            safeLocalStorageSet(STORAGE_KEYS.FAVORITE_ARTISTS, merged);
            return merged;
          });
        }
        savePersistentYouTubeLibrary({
          playlists: res.updatedPlaylists,
        });

        if (res.addedTracksCount > 0) {
          setSilentSyncNotice('✓ YouTube Music kütüphanen güncellendi');
          if (silentSyncNoticeTimerRef.current) {
            clearTimeout(silentSyncNoticeTimerRef.current);
          }
          silentSyncNoticeTimerRef.current = setTimeout(() => {
            silentSyncNoticeTimerRef.current = null;
            setSilentSyncNotice(null);
          }, 4000);
        }
      })
      .catch(() => {
        // Silent background check: never disrupt the user
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const resetLibraryState = useCallback(() => {
    setYoutubeAccount({
      email: '',
      handle: '@muziksever',
      name: 'Müzik Kaşifi',
    });
    setIsYouTubeConnected(false);
    setHasActiveYouTubeToken(false);
    setSyncedPlaylists([]);
    setFavoriteSongs([]);
    setFavoriteArtists([]);
    setSubscribedChannels([]);
    setPersonalTaste(DEFAULT_PERSONAL_TASTE);
    setIsTasteSynced(false);
    setSyncDiagnosticError(null);
    silentSyncExecutedRef.current = false;
  }, []);

  return {
    syncedPlaylists,
    favoriteSongs,
    favoriteArtists,
    subscribedChannels,
    personalTaste,
    setPersonalTaste,
    isTasteSynced,
    setIsTasteSynced,
    isYouTubeConnected,
    setIsYouTubeConnected,
    hasActiveYouTubeToken,
    setHasActiveYouTubeToken,
    youtubeAccount,
    setYoutubeAccount,
    silentSyncNotice,
    syncDiagnosticError,
    setSyncDiagnosticError,
    handleLoadPopularCollection,
    handleToggleFavoriteSong,
    handleToggleFavoriteArtist,
    handleAddFavoriteArtist,
    handleDeletePlaylist,
    syncFromYouTubeAccessToken,
    handleImportPlaylistUrl,
    handlePersistentChannelConnect,
    resetLibraryState,
  };
}
