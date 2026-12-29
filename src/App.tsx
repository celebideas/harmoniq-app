import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import { NavTab, BottomNav } from './components/BottomNav';
import { TopHeader } from './components/TopHeader';
import { DesktopSidebar } from './components/DesktopSidebar';
import { DesktopPlayerBar } from './components/DesktopPlayerBar';
import { LiveLoungeTab } from './components/LiveLoungeTab';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { HighCompatibilityToastBanner } from './components/HighCompatibilityToastBanner';
import {
  AuthScreen,
  AuthSession,
  getStoredAuthSession,
  saveAuthSession,
  clearAuthSession,
} from './components/AuthScreen';
import { realtimePresence, CoListenSyncEvent } from './services/realtimePresenceService';
import { SAMPLE_SONGS } from './data/mockData';
import {
  CURATED_FREQUENCY_ROOMS,
  CuratedFrequencyRoom,
  getCuratedRoomLiveState,
  resolveCuratedTrackCover,
} from './services/curatedRoomsService';
import { CloudDailyDrop } from './services/cloudMomentDropsService';
import { deleteCloudAccountData } from './services/socialFirestoreService';
import { deleteUser } from 'firebase/auth';
import {
  Song,
  LoungeUser,
  PlatformType,
  LoungeConversation,
  IntentType,
  PrivacyMode,
  UserProfile,
  FriendRequest,
  UserPlaylist,
  ChatMessage,
  ActiveCoListenSession,
} from './types';
import { soundEngine } from './services/soundEngine';
import {
  setPlaybackTime,
  resetPlaybackTime,
  getPlaybackTime,
  subscribePlaybackTime,
} from './services/playbackTimeStore';
import {
  AudioOutputMode,
  externalSyncService,
  externalStateToSong,
  ExternalPlaybackSource,
  ExternalPlaybackState,
} from './services/externalSyncService';
import './services/spotifySyncService';
import { usePwaUpdate } from './hooks/usePwaUpdate';
import { useToast } from './hooks/useToast';
import { useDeepLinkInvite } from './hooks/useDeepLinkInvite';
import { useCloudSocialSync } from './hooks/useCloudSocialSync';
import {
  LAST_PLAYED_SECOND_KEY,
  LAST_PLAYED_SONG_KEY,
  isTemplatePlaylist,
  isTemplateSong,
  resolveInitialPlaybackFromStorage,
  useMusicLibrary,
} from './hooks/useMusicLibrary';
import {
  fetchArtistRadio,
  fetchMoreRadioRecommendations,
  resolvePlayableAudioParallel,
} from './services/musicResolver';
import {
  calculateLoungeCompatibilityWithTaste,
  generatePersonalizedRadioQueue,
} from './services/tasteSyncService';
import {
  recordListeningPulse,
  recordTrackScrobble,
  clearListeningHistory,
} from './services/listeningHistoryService';
import { User as FirebaseAuthUser } from 'firebase/auth';
import {
  signInWithGoogle,
  logoutGoogle,
  initAuth,
  getCachedAccessToken,
  savePersistentYouTubeAccount,
  clearPersistentYouTubeAccount,
} from './services/googleAuthService';
import {
  getPairId,
  markProfileOffline,
  sendCloudFriendRequest,
  acceptCloudFriendRequest,
  declineCloudFriendRequest,
  cancelCloudFriendRequest,
  removeCloudFriendship,
  sendOrStartCloudMessage,
  markCloudConversationRead,
} from './services/socialFirestoreService';
import { STORAGE_KEYS, safeLocalStorageGet, safeLocalStorageSet } from './services/storageService';
import { Play, RefreshCw, X, Loader2 } from 'lucide-react';
import {
  extractPaletteFromImage,
  applyThemeToDocument,
  DEFAULT_PALETTE,
  ExtractedPalette,
} from './services/colorExtractor';
import {
  getSavedLocation,
  localizeUsersForCity,
  setManualLocation,
} from './services/locationService';
import { testFirestoreConnection } from './firebase';
import {
  applyTheme,
  getDynamicToneEnabled,
  setDynamicToneEnabled,
} from './services/themeService';

// Lazy-loaded secondary tabs and modals to keep initial lounge load fast and compact
const RoomsTab = lazy(() =>
  import('./components/RoomsTab').then((m) => ({ default: m.RoomsTab }))
);
const ChatTab = lazy(() =>
  import('./components/ChatTab').then((m) => ({ default: m.ChatTab }))
);
const ProfileTab = lazy(() =>
  import('./components/ProfileTab').then((m) => ({ default: m.ProfileTab }))
);
const MiniProfileDrawer = lazy(() =>
  import('./components/MiniProfileDrawer').then((m) => ({ default: m.MiniProfileDrawer }))
);
const SongPickerModal = lazy(() =>
  import('./components/SongPickerModal').then((m) => ({ default: m.SongPickerModal }))
);
const InstallAppModal = lazy(() =>
  import('./components/InstallAppModal').then((m) => ({ default: m.InstallAppModal }))
);
const NowPlayingModal = lazy(() =>
  import('./components/NowPlayingModal').then((m) => ({ default: m.NowPlayingModal }))
);
const LiveRoomListenersModal = lazy(() =>
  import('./components/LiveRoomListenersModal').then((m) => ({ default: m.LiveRoomListenersModal }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);

function TabLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center py-20 text-zinc-400">
      <Loader2 className="w-5 h-5 animate-spin" />
    </div>
  );
}

export default function App() {
  const pwa = usePwaUpdate();
  const { toastMessage, showToast } = useToast();
  const effectiveTheme = 'dark' as const;

  // Permanently lock Warm Espresso Obsidian Dark Mode on mount
  useEffect(() => {
    applyTheme('dark');
  }, []);

  const [dynamicToneEnabled, setDynamicToneEnabledState] = useState<boolean>(() =>
    getDynamicToneEnabled()
  );

  const handleToggleDynamicTone = useCallback((next: boolean) => {
    setDynamicToneEnabledState(next);
    setDynamicToneEnabled(next);
  }, []);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const tabParam = searchParams.get('tab');
      if (
        tabParam === 'lounge' ||
        tabParam === 'rooms' ||
        tabParam === 'chat' ||
        tabParam === 'profile'
      ) {
        return tabParam;
      }
    }
    return 'lounge';
  });
  const [visitedTabs, setVisitedTabs] = useState<Set<NavTab>>(
    () => new Set<NavTab>(['lounge', activeTab])
  );

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  const initialPlaybackRef = useRef<{ song: Song | null; second: number } | null>(null);
  if (initialPlaybackRef.current === null) {
    initialPlaybackRef.current = resolveInitialPlaybackFromStorage();
  }

  const obsidianNeutralPalette = useMemo<ExtractedPalette>(
    () => ({
      ...DEFAULT_PALETTE,
      hex: '#C4C8D6',
      rgb: [196, 200, 214],
      rgbString: '196, 200, 214',
      muted: 'rgba(196, 200, 214, 0.12)',
      glow: 'rgba(196, 200, 214, 0.20)',
      border: 'rgba(196, 200, 214, 0.24)',
      subtleBg: 'rgba(196, 200, 214, 0.06)',
      tonalPrimary: '#C4C8D6',
      tonalPrimaryRgb: '196, 200, 214',
      tonalSecondary: '#8A90A4',
      tonalSecondaryRgb: '138, 144, 164',
      tonalContainer: 'rgba(196, 200, 214, 0.12)',
      onTonalContainer: '#FFFFFF',
      tonalSurfaceTint: 'rgba(196, 200, 214, 0.08)',
    }),
    []
  );

  const [currentSong, setCurrentSong] = useState<Song | null>(initialPlaybackRef.current.song);
  const [activeTheme, setActiveTheme] = useState<ExtractedPalette>(obsidianNeutralPalette);

  // Dynamic Color Theme Engine: Extracts refined M3E tonal palette from album artwork when track changes
  const lastExtractedSongRef = useRef<string>('');
  useEffect(() => {
    if (!currentSong) {
      lastExtractedSongRef.current = '';
      setActiveTheme(obsidianNeutralPalette);
      return;
    }
    const key = `${currentSong.id}::${currentSong.coverUrl || ''}`;
    if (lastExtractedSongRef.current === key) return;
    lastExtractedSongRef.current = key;
    let isCancelled = false;
    extractPaletteFromImage(currentSong.coverUrl, currentSong.artist || currentSong.title).then(
      (palette) => {
        if (!isCancelled) {
          setActiveTheme(palette);
        }
      }
    );
    return () => {
      isCancelled = true;
    };
  }, [
    currentSong?.id,
    currentSong?.coverUrl,
    currentSong?.artist,
    currentSong?.title,
    obsidianNeutralPalette,
  ]);

  const effectivePalette =
    dynamicToneEnabled && currentSong ? activeTheme : obsidianNeutralPalette;

  useEffect(() => {
    applyThemeToDocument(effectivePalette, effectiveTheme);
  }, [effectivePalette, effectiveTheme]);

  // Real-time "Birlikte Dinle" (Co-Listen) live sync session state
  const [activeCoListen, setActiveCoListen] = useState<ActiveCoListenSession | null>(null);
  const [coListenSuggestMode, setCoListenSuggestMode] = useState<boolean>(false);
  const activeCoListenRef = useRef<ActiveCoListenSession | null>(null);
  const isApplyingRemoteCoListenRef = useRef<boolean>(false);
  const currentUserIdRef = useRef<string>('local-user');
  useEffect(() => {
    activeCoListenRef.current = activeCoListen;
  }, [activeCoListen]);

  // Synchronously hydrate external playback clock store once on boot (zero App re-renders per second)
  const hasHydratedClockRef = useRef<boolean>(false);
  if (!hasHydratedClockRef.current) {
    hasHydratedClockRef.current = true;
    resetPlaybackTime(
      initialPlaybackRef.current.second,
      initialPlaybackRef.current.song?.durationSeconds || 210
    );
  }

  const [blockedUserIds, setBlockedUserIds] = useState<string[]>(() => {
    const parsed = safeLocalStorageGet<string[]>('lisphere_blocked_users', []);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [activePlatform, setActivePlatform] = useState<PlatformType>('youtube_music');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('public');
  const [activeCuratedRoomId, setActiveCuratedRoomId] = useState<string | null>(null);
  const activeCuratedRoomIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeCuratedRoomIdRef.current = activeCuratedRoomId;
  }, [activeCuratedRoomId]);
  const [dailyDropsVersion, setDailyDropsVersion] = useState<number>(0);

  // Strictly real users only — zero synthetic mock people or fake conversations
  const [loungeUsers, setLoungeUsers] = useState<LoungeUser[]>([]);
  const [friendsList, setFriendsList] = useState<LoungeUser[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [conversations, setConversations] = useState<LoungeConversation[]>([]);
  const [selectedDrawerUser, setSelectedDrawerUser] = useState<LoungeUser | null>(null);
  const [activeChatUser, setActiveChatUser] = useState<LoungeUser | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const lastToggleClickRef = useRef<number>(0);

  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_KEYS.AVATAR) || null;
    }
    return null;
  });

  const handleUpdateAvatar = useCallback(
    (url: string | null) => {
      setUserAvatarUrl(url);
      if (typeof window !== 'undefined') {
        try {
          if (url) {
            localStorage.setItem(STORAGE_KEYS.AVATAR, url);
          } else {
            localStorage.removeItem(STORAGE_KEYS.AVATAR);
          }
        } catch {
          // ignore storage errors
        }
      }
      showToast(url ? 'Profil fotoğrafınız güncellendi.' : 'Profil fotoğrafınız kaldırıldı.', 3000);
    },
    [showToast]
  );

  const [userBio, setUserBio] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_KEYS.BIO) || 'Müzik ruhun gerçek frekansıdır.';
    }
    return 'Müzik ruhun gerçek frekansıdır.';
  });

  const [userCity, setUserCity] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return getSavedLocation().city;
    }
    return 'İstanbul, Kadıköy';
  });

  useEffect(() => {
    setLoungeUsers((prev) => localizeUsersForCity(prev, userCity));
    setFriendsList((prev) => localizeUsersForCity(prev, userCity));
    setFriendRequests((prev) =>
      prev.map((req) => ({
        ...req,
        fromUser: req.fromUser
          ? localizeUsersForCity([req.fromUser], userCity)[0]
          : req.fromUser,
      }))
    );
    setConversations((prev) =>
      prev.map((c) => ({
        ...c,
        user: localizeUsersForCity([c.user], userCity)[0],
      }))
    );
    setSelectedDrawerUser((prev) => (prev ? localizeUsersForCity([prev], userCity)[0] : null));
    setActiveChatUser((prev) => (prev ? localizeUsersForCity([prev], userCity)[0] : null));
  }, [userCity]);

  const [authSession, setAuthSession] = useState<AuthSession | null>(() => getStoredAuthSession());
  const [shouldOpenProfileSettings, setShouldOpenProfileSettings] = useState<boolean>(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const existingSession = getStoredAuthSession();
      if (!existingSession || existingSession.isGuest) return false;
      return !localStorage.getItem('lisphere_onboarding_completed');
    }
    return false;
  });

  // Playback & Infinite Radio Queue State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeQueue, setActiveQueue] = useState<Song[]>(() =>
    initialPlaybackRef.current?.song ? [initialPlaybackRef.current.song] : []
  );
  const [autoRadioEnabled, setAutoRadioEnabled] = useState<boolean>(true);
  const [isShuffleEnabled, setIsShuffleEnabled] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');
  const [nextRadioSong, setNextRadioSong] = useState<Song | null>(null);
  const playedSongTitlesRef = useRef<Set<string>>(
    new Set(
      initialPlaybackRef.current?.song
        ? [initialPlaybackRef.current.song.title.toLowerCase()]
        : []
    )
  );
  const isFetchingMoreRadioRef = useRef<boolean>(false);
  const currentRadioSeedRef = useRef<Song | null>(initialPlaybackRef.current?.song ?? null);
  const radioRequestIdRef = useRef<number>(0);

  const [showNowPlayingModal, setShowNowPlayingModal] = useState<boolean>(false);
  const [showRoomListenersModal, setShowRoomListenersModal] = useState<boolean>(false);
  const [showSongPickerModal, setShowSongPickerModal] = useState<boolean>(false);
  const [signatureSlotTarget, setSignatureSlotTarget] = useState<number | null>(null);
  const [signatureVitrinVersion, setSignatureVitrinVersion] = useState<number>(0);
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseAuthUser | null>(null);
  const [isGoogleAuthenticated, setIsGoogleAuthenticated] = useState<boolean>(false);
  const [googleUser, setGoogleUser] = useState<{
    name: string;
    email: string;
    photoUrl?: string;
  } | null>(null);
  const [isGoogleLoading, setIsGoogleLoading] = useState<boolean>(false);

  const pendingStartSecondRef = useRef<number | null>(null);
  const pendingStartTimestampRef = useRef<number>(0);

  const handleArtistsUpdatedForCompatibility = useCallback((artists: string[]) => {
    setLoungeUsers((prev) => calculateLoungeCompatibilityWithTaste(artists, prev));
  }, []);

  const handleTabVisibleClockSync = useCallback(() => {
    const currentSec = soundEngine.getCurrentTime();
    if (currentSec >= 0 && pendingStartSecondRef.current === null) {
      setPlaybackTime(currentSec);
    }
  }, []);

  const {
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
    resetLibraryState,
  } = useMusicLibrary({
    googleUser,
    showToast,
    onArtistsUpdatedForCompatibility: handleArtistsUpdatedForCompatibility,
    onTabVisible: handleTabVisibleClockSync,
  });

  const handleOnboardingComplete = (data: {
    name: string;
    avatarUrl?: string;
    avatarGradient: string;
    avatarSeed: string;
    genres: string[];
    city: string;
  }) => {
    const resolvedEmail = authSession?.email || youtubeAccount.email || '';
    const resolvedHandle = `@${data.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'kesif'}`;
    const acc = {
      email: resolvedEmail,
      handle: resolvedHandle,
      name: data.name,
    };
    setYoutubeAccount(acc);
    setUserCity(data.city);
    setManualLocation(data.city);
    if (data.avatarUrl) {
      setUserAvatarUrl(data.avatarUrl);
    }
    if (authSession) {
      const updatedSession: AuthSession = {
        ...authSession,
        name: data.name,
        handle: resolvedHandle,
        avatarUrl: data.avatarUrl || authSession.avatarUrl,
      };
      setAuthSession(updatedSession);
      saveAuthSession(updatedSession);
    }
    setPersonalTaste((prev) => ({
      ...prev,
      topGenres: data.genres,
    }));
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('lisphere_onboarding_completed', 'true');
        safeLocalStorageSet(STORAGE_KEYS.ACCOUNT, acc);
        if (data.avatarUrl) {
          localStorage.setItem(STORAGE_KEYS.AVATAR, data.avatarUrl);
        }
        localStorage.setItem(STORAGE_KEYS.CITY, data.city);
      } catch {
        // ignore storage errors
      }
    }
    setShowOnboardingModal(false);
    setActiveTab('lounge');
    showToast(`Frekans kimliğin hazır! Hoş geldin, ${data.name}.`, 3500);
  };

  const handleOnboardingSkip = () => {
    if (typeof localStorage !== 'undefined' && authSession && !authSession.isGuest) {
      try {
        localStorage.setItem('lisphere_onboarding_completed', 'true');
      } catch {
        // ignore
      }
    }
    setShowOnboardingModal(false);
    setActiveTab('lounge');
    showToast('Frekansa bağlandınız.', 3000);
  };

  const handleAuthSuccess = (session: AuthSession, isNewSignup: boolean) => {
    const storedAccountRaw =
      typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.ACCOUNT) : null;
    const hasGuestAccountRemnant =
      Boolean(authSession?.isGuest) ||
      Boolean(
        storedAccountRaw &&
          (storedAccountRaw.includes('Misafir Dinleyici') || storedAccountRaw.includes('@misafir'))
      );

    if (!session.isGuest && hasGuestAccountRemnant) {
      if (typeof window !== 'undefined') {
        [
          STORAGE_KEYS.ACCOUNT,
          STORAGE_KEYS.AVATAR,
          STORAGE_KEYS.BIO,
          'lisphere_onboarding_completed',
          'lisphere_youtube_connected',
          'lisphere_yt_connected_account',
          'lisphere_yt_synced_library',
        ].forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {
            // ignore
          }
        });
      }
      setUserAvatarUrl(null);
      setUserBio('Müzik ruhun gerçek frekansıdır.');
    }

    setAuthSession(session);
    const updatedAcc = {
      name: session.name,
      email: session.email,
      handle: session.handle,
    };
    setYoutubeAccount(updatedAcc);
    setUserAvatarUrl(session.avatarUrl || null);

    if (typeof window !== 'undefined') {
      safeLocalStorageSet(STORAGE_KEYS.ACCOUNT, updatedAcc);
      try {
        if (session.avatarUrl) {
          localStorage.setItem(STORAGE_KEYS.AVATAR, session.avatarUrl);
        } else {
          localStorage.removeItem(STORAGE_KEYS.AVATAR);
        }
      } catch {
        // ignore
      }
    }

    setActiveTab('lounge');
    if (session.isGuest) {
      setShowOnboardingModal(false);
      showToast('Misafir olarak frekansa bağlandın.', 3000);
    } else if (isNewSignup) {
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('lisphere_onboarding_completed');
        } catch {
          // ignore
        }
      }
      setShowOnboardingModal(true);
    } else {
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('lisphere_onboarding_completed', 'true');
        } catch {
          // ignore
        }
      }
      setShowOnboardingModal(false);
      showToast(`Tekrar hoş geldin, ${session.name}!`, 3000);
    }
  };

  const handleUpdateAccount = (acc: { email: string; handle: string; name: string }) => {
    setYoutubeAccount(acc);
    safeLocalStorageSet(STORAGE_KEYS.ACCOUNT, acc);
    showToast('Profil ve hesap bilgileriniz güncellendi.', 3000);
  };

  // Verify Firestore connectivity on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Listen to Firebase Google Auth state
  useEffect(() => {
    const unsub = initAuth(
      (user, token) => {
        setFirebaseUser(user);
        setIsGoogleAuthenticated(true);
        setHasActiveYouTubeToken(Boolean(token));
        setGoogleUser({
          name: user.displayName || 'Google Kullanıcısı',
          email: user.email || '',
          photoUrl: user.photoURL || undefined,
        });
      },
      () => {
        setFirebaseUser(null);
        setIsGoogleAuthenticated(false);
        setHasActiveYouTubeToken(false);
        setGoogleUser(null);
      }
    );
    return () => unsub();
  }, [setHasActiveYouTubeToken]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const lastPlayIntentRef = useRef<{ playing: boolean; time: number }>({
    playing: false,
    time: 0,
  });
  const [externalSyncSource, setExternalSyncSource] = useState<ExternalPlaybackSource | null>(null);
  const [externalSyncState, setExternalSyncState] = useState<ExternalPlaybackState | null>(null);
  const [audioOutputMode, setAudioOutputMode] = useState<AudioOutputMode>('external');
  const externalPlaybackActiveRef = useRef<boolean>(false);
  const externalPlaybackStateRef = useRef<ExternalPlaybackState | null>(null);
  const audioOutputModeRef = useRef<AudioOutputMode>('external');
  const lastLisphereSyncedTrackSigRef = useRef<string>('');
  const lastLisphereSyncedPlayingRef = useRef<boolean | null>(null);
  const lastLocalExternalControlAtRef = useRef<number>(0);
  const trackedSongRef = useRef<Song | null>(currentSong);

  useEffect(() => {
    trackedSongRef.current = currentSong;
  }, [currentSong]);

  const playExternalTrackInLisphere = useCallback(async (ext: ExternalPlaybackState) => {
    const startSec = Math.max(0, Math.floor(ext.currentSecond || 0));
    const baseSong = externalStateToSong(ext, trackedSongRef.current);
    let playableSong = baseSong;

    if (
      !playableSong.youtubeVideoId &&
      !playableSong.audioUrl &&
      playableSong.artist &&
      playableSong.title
    ) {
      try {
        playableSong = await resolvePlayableAudioParallel(playableSong);
      } catch {
        // fallback to baseSong
      }
    }

    if (audioOutputModeRef.current !== 'lisphere') return;

    const latestExt = externalPlaybackStateRef.current;
    const syncedSecond =
      latestExt &&
      latestExt.title.toLowerCase().trim() === ext.title.toLowerCase().trim() &&
      latestExt.artist.toLowerCase().trim() === ext.artist.toLowerCase().trim()
        ? Math.max(0, Math.floor(latestExt.currentSecond || startSec))
        : startSec;

    const now = Date.now();
    pendingStartSecondRef.current = syncedSecond > 0 ? syncedSecond : null;
    pendingStartTimestampRef.current = now;
    lastPlayIntentRef.current = { playing: true, time: now };
    lastLocalExternalControlAtRef.current = now;

    setCurrentSong(playableSong);
    resetPlaybackTime(syncedSecond, playableSong.durationSeconds || ext.durationSec || 210);
    setIsPlaying(true);
    lastLisphereSyncedTrackSigRef.current = `${ext.title.toLowerCase().trim()}::${ext.artist
      .toLowerCase()
      .trim()}`;
    lastLisphereSyncedPlayingRef.current = true;
    if (
      !ext.isPlaying &&
      (externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive())
    ) {
      externalSyncService.sendExternalPlay();
    }
    await soundEngine.playSong(playableSong, syncedSecond);
  }, []);

  const stableHandlePullAudioToLisphere = useCallback(() => {
    const ext = externalSyncService.pullAudioToLisphere() || externalPlaybackStateRef.current;
    if (!ext) return;
    lastLocalExternalControlAtRef.current = Date.now();
    audioOutputModeRef.current = 'lisphere';
    setAudioOutputMode('lisphere');
    void playExternalTrackInLisphere(ext);
  }, [playExternalTrackInLisphere]);

  const stableHandleReleaseAudioToExternal = useCallback(() => {
    const now = Date.now();
    const liveSec = Math.max(0, Math.floor(getPlaybackTime().currentTime));
    const wasPlaying =
      lastLisphereSyncedPlayingRef.current !== null
        ? lastLisphereSyncedPlayingRef.current
        : soundEngine.getIsPlaying();
    const isExtActive =
      externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();

    lastLocalExternalControlAtRef.current = now;
    audioOutputModeRef.current = 'external';
    setAudioOutputMode('external');
    lastLisphereSyncedTrackSigRef.current = '';
    lastLisphereSyncedPlayingRef.current = null;

    if (isExtActive) {
      externalSyncService.sendExternalSeek(liveSec);
      if (wasPlaying) {
        externalSyncService.sendExternalPlay();
      } else {
        externalSyncService.sendExternalPause();
      }
    }

    externalSyncService.releaseAudioToExternal();

    const ext = externalPlaybackStateRef.current;
    if (ext) {
      const updatedExt: ExternalPlaybackState = {
        ...ext,
        currentSecond: liveSec,
        isPlaying: wasPlaying,
        updatedAt: now,
      };
      externalPlaybackStateRef.current = updatedExt;
      setExternalSyncState(updatedExt);
      resetPlaybackTime(liveSec, ext.durationSec || 210);
      setIsPlaying(wasPlaying);
    }
  }, []);

  const stableHandleReleaseExternalSync = useCallback(() => {
    externalPlaybackActiveRef.current = false;
    externalPlaybackStateRef.current = null;
    audioOutputModeRef.current = 'external';
    lastLisphereSyncedTrackSigRef.current = '';
    lastLisphereSyncedPlayingRef.current = null;
    setExternalSyncSource(null);
    setExternalSyncState(null);
    setAudioOutputMode('external');
    externalSyncService.releaseExternalControl();
  }, []);

  // Subscribe to centralized External Playback Sync Engine
  useEffect(() => {
    const unsub = externalSyncService.subscribe((snapshot) => {
      externalPlaybackActiveRef.current = snapshot.active;
      externalPlaybackStateRef.current = snapshot.state;
      audioOutputModeRef.current = snapshot.audioOutputMode;
      setAudioOutputMode((prev) =>
        prev === snapshot.audioOutputMode ? prev : snapshot.audioOutputMode
      );

      if (!snapshot.active || !snapshot.state) {
        setExternalSyncSource((prev) => (prev === null ? prev : null));
        setExternalSyncState((prev) => (prev === null ? prev : null));
        lastLisphereSyncedTrackSigRef.current = '';
        lastLisphereSyncedPlayingRef.current = null;
        return;
      }

      const ext = snapshot.state;
      setExternalSyncSource((prev) => (prev === ext.source ? prev : ext.source));
      setExternalSyncState((prev) => {
        if (
          prev &&
          prev.source === ext.source &&
          prev.title === ext.title &&
          prev.artist === ext.artist &&
          prev.videoId === ext.videoId &&
          prev.coverUrl === ext.coverUrl &&
          prev.durationSec === ext.durationSec &&
          prev.isPlaying === ext.isPlaying
        ) {
          return prev;
        }
        return ext;
      });

      if (ext.source === 'spotify_api') {
        setActivePlatform((prev) => (prev === 'spotify' ? prev : 'spotify'));
      } else if (ext.source === 'chrome_extension') {
        setActivePlatform((prev) => (prev === 'youtube_music' ? prev : 'youtube_music'));
      }

      if (snapshot.audioOutputMode === 'external') {
        if (soundEngine.getIsPlaying()) {
          soundEngine.pause();
        }
        setIsAudioLoading((prev) => (prev ? false : prev));

        setCurrentSong((prev) => {
          const mapped = externalStateToSong(ext, prev);
          if (
            prev &&
            prev.id === mapped.id &&
            prev.title === mapped.title &&
            prev.artist === mapped.artist &&
            prev.coverUrl === mapped.coverUrl &&
            prev.durationSeconds === mapped.durationSeconds
          ) {
            return prev;
          }
          return mapped;
        });

        setPlaybackTime(ext.currentSecond, ext.durationSec);
        setIsPlaying((prev) => (prev === ext.isPlaying ? prev : ext.isPlaying));
      } else {
        const incomingSig = `${ext.title.toLowerCase().trim()}::${ext.artist
          .toLowerCase()
          .trim()}`;
        if (
          lastLisphereSyncedTrackSigRef.current &&
          lastLisphereSyncedTrackSigRef.current !== incomingSig
        ) {
          void playExternalTrackInLisphere(ext);
          return;
        }

        const sinceLocalControl = Date.now() - lastLocalExternalControlAtRef.current;
        if (
          sinceLocalControl > 1500 &&
          lastLisphereSyncedPlayingRef.current !== null &&
          lastLisphereSyncedPlayingRef.current !== ext.isPlaying
        ) {
          lastLisphereSyncedPlayingRef.current = ext.isPlaying;
          lastPlayIntentRef.current = { playing: ext.isPlaying, time: Date.now() };
          if (ext.isPlaying) {
            if (!soundEngine.getIsPlaying()) {
              soundEngine.resume();
            }
            setIsPlaying(true);
          } else {
            if (soundEngine.getIsPlaying()) {
              soundEngine.pause();
            }
            setIsPlaying(false);
          }
        }

        if (sinceLocalControl > 2000 && pendingStartSecondRef.current === null) {
          const localSec = getPlaybackTime().currentTime;
          if (Math.abs(localSec - ext.currentSecond) > 4) {
            soundEngine.seek(ext.currentSecond);
            resetPlaybackTime(ext.currentSecond, ext.durationSec);
          }
        }
      }
    });

    return unsub;
  }, [playExternalTrackInLisphere]);

  // Smooth 1s timeline progression between external sync polls when external player owns audio output
  useEffect(() => {
    if (!externalSyncSource || audioOutputMode !== 'external' || !isPlaying) return;
    const timer = window.setInterval(() => {
      const ext = externalPlaybackStateRef.current;
      if (
        !externalPlaybackActiveRef.current ||
        audioOutputModeRef.current !== 'external' ||
        !ext ||
        !ext.isPlaying
      ) {
        return;
      }
      const maxDur = Math.max(1, ext.durationSec || 210);
      const prev = getPlaybackTime().currentTime;
      setPlaybackTime(prev < maxDur ? prev + 1 : maxDur, maxDur);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [externalSyncSource, audioOutputMode, isPlaying]);

  useEffect(() => {
    const isExternalOwningAudio = () =>
      externalPlaybackActiveRef.current && audioOutputModeRef.current === 'external';

    const unsubTime = soundEngine.onTimeUpdate((sec) => {
      if (isExternalOwningAudio()) return;
      if (pendingStartSecondRef.current !== null) {
        const target = pendingStartSecondRef.current;
        const elapsed = Date.now() - pendingStartTimestampRef.current;
        if (sec >= target - 1 || elapsed >= 1200) {
          pendingStartSecondRef.current = null;
        } else if (target > 2 && sec < 2) {
          return;
        }
      }
      setPlaybackTime(sec);
    });
    const unsubState = soundEngine.onStateChange((playing) => {
      if (isExternalOwningAudio()) return;
      const now = Date.now();
      const elapsed = now - lastPlayIntentRef.current.time;
      if (playing === lastPlayIntentRef.current.playing) {
        lastPlayIntentRef.current.time = 0;
      } else if (elapsed < 900) {
        return;
      }
      setIsPlaying((prev) => (prev === playing ? prev : playing));

      const isExtActive =
        externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
      if (
        isExtActive &&
        audioOutputModeRef.current === 'lisphere' &&
        lastLisphereSyncedPlayingRef.current !== playing &&
        now - lastLocalExternalControlAtRef.current > 600
      ) {
        lastLisphereSyncedPlayingRef.current = playing;
        lastLocalExternalControlAtRef.current = now;
        const liveSec = Math.max(0, Math.floor(getPlaybackTime().currentTime));
        if (externalPlaybackStateRef.current) {
          const updatedExt: ExternalPlaybackState = {
            ...externalPlaybackStateRef.current,
            isPlaying: playing,
            currentSecond: liveSec,
            updatedAt: now,
          };
          externalPlaybackStateRef.current = updatedExt;
          setExternalSyncState(updatedExt);
        }
        if (playing) {
          externalSyncService.sendExternalPlay();
        } else {
          externalSyncService.sendExternalPause();
        }
      }
    });
    const unsubDuration = soundEngine.onDurationChange((realDuration) => {
      if (isExternalOwningAudio()) return;
      if (!Number.isFinite(realDuration) || realDuration <= 30) return;
      const rounded = Math.round(realDuration);
      setPlaybackTime(getPlaybackTime().currentTime, rounded);
      setCurrentSong((prev) => {
        if (!prev) return prev;
        if (Math.abs((prev.durationSeconds || 0) - rounded) < 2) return prev;
        return { ...prev, durationSeconds: rounded };
      });
    });
    const unsubLoading = soundEngine.onLoadingChange((loading) => {
      if (isExternalOwningAudio()) return;
      setIsAudioLoading(loading);
    });

    const unsubErrorFallback = soundEngine.onErrorFallback((failedSong) => {
      if (isExternalOwningAudio()) return;
      showToast(`"${failedSong.title}" akışı atlandı, kesintisiz radyo devam ediyor...`, 3500);
      void latestHandlersRef.current.handleNextSong();
    });

    return () => {
      unsubTime();
      unsubState();
      unsubDuration();
      unsubLoading();
      unsubErrorFallback();
    };
  }, [showToast]);

  const handleSelectTab = useCallback((tab: NavTab) => {
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    setActiveTab(tab);
  }, []);

  const handleBlockUser = (targetUser: LoungeUser) => {
    setBlockedUserIds((prev) => {
      const next = prev.includes(targetUser.id) ? prev : [...prev, targetUser.id];
      safeLocalStorageSet('lisphere_blocked_users', next);
      return next;
    });
    setActiveChatUser((prev) => (prev?.id === targetUser.id ? null : prev));
    setSelectedDrawerUser((prev) => (prev?.id === targetUser.id ? null : prev));
    setActiveCoListen((prev) =>
      prev && (prev.partnerId === targetUser.id || prev.partnerId === targetUser.uid)
        ? null
        : prev
    );
    showToast('Bu kullanıcı engellendi', 3200);
  };

  const handleUnblockUser = useCallback(
    (userId: string) => {
      setBlockedUserIds((prev) => {
        const next = prev.filter((id) => id !== userId);
        safeLocalStorageSet('lisphere_blocked_users', next);
        return next;
      });
      showToast('Kullanıcı engeli kaldırıldı', 2600);
    },
    [showToast]
  );

  const handleDailyDropSaved = useCallback(() => {
    setDailyDropsVersion((v) => v + 1);
  }, []);

  const handleJoinCuratedRoom = useCallback(
    (room: CuratedFrequencyRoom, song: Song, liveSecond: number) => {
      const live = getCuratedRoomLiveState(room, Date.now());
      const startSec = Number.isFinite(liveSecond) ? liveSecond : live.currentSecond;
      const targetSong = song || live.currentSong;
      activeCuratedRoomIdRef.current = room.id;
      setActiveCuratedRoomId(room.id);
      setActiveQueue(room.tracks);
      setNextRadioSong(live.nextSong);
      setCurrentSong(targetSong);
      setPlaybackTime(startSec, targetSong.durationSeconds || 210);
      setActiveTab('lounge');
      setVisitedTabs((prev) => new Set(prev).add('lounge'));
      lastPlayIntentRef.current = { playing: true, time: Date.now() };
      setIsPlaying(true);
      void soundEngine.playSong(targetSong, startSec);
      if (!targetSong.coverUrl) {
        void resolveCuratedTrackCover(targetSong).then((resolvedUrl) => {
          if (!resolvedUrl) return;
          setCurrentSong((prev) =>
            prev && prev.id === targetSong.id && !prev.coverUrl
              ? { ...prev, coverUrl: resolvedUrl }
              : prev
          );
        });
      }
      showToast(`${room.title} odasına canlı saniyeden katıldın`, 3400);
    },
    [showToast]
  );

  const handleSyncActiveCuratedRoom = useCallback(() => {
    const roomId = activeCuratedRoomIdRef.current;
    if (!roomId) return;
    const room = CURATED_FREQUENCY_ROOMS.find((r) => r.id === roomId);
    if (!room) return;
    const live = getCuratedRoomLiveState(room, Date.now());
    handleJoinCuratedRoom(room, live.currentSong, live.currentSecond);
  }, [handleJoinCuratedRoom]);

  const handleLeaveCuratedRoom = useCallback(() => {
    activeCuratedRoomIdRef.current = null;
    setActiveCuratedRoomId(null);
    showToast('Canlı kürasyon odasından ayrıldın', 2400);
  }, [showToast]);

  const handlePlayDailyDrop = useCallback(
    (drop: CloudDailyDrop) => {
      const allCuratedTracks = CURATED_FREQUENCY_ROOMS.flatMap((r) => r.tracks);
      const localMatch =
        SAMPLE_SONGS.find((s) => s.id === drop.songId) ||
        allCuratedTracks.find((s) => s.id === drop.songId) ||
        favoriteSongs.find((s) => s.id === drop.songId);

      const songObj: Song = localMatch || {
        id: drop.songId || `daily-${drop.id}`,
        title: drop.title,
        artist: drop.artist,
        album: drop.album || '',
        genre: 'Alternatif',
        rawMediaTitle: `${drop.artist} - ${drop.title}`,
        coverUrl: drop.coverUrl,
        coverGradient: drop.coverGradient || 'from-zinc-700 to-zinc-900',
        durationSeconds: drop.durationSeconds || 220,
        bpm: 118,
        keyNote: 'Am',
        catalogNumber: 'DAILY-DROP',
        releaseYear: 2026,
        soundType: 'indie',
        timelineMarkers: [],
        lyrics: [],
      };

      setActiveTab('lounge');
      setVisitedTabs((prev) => new Set(prev).add('lounge'));
      void latestHandlersRef.current.handleSelectSong(songObj, true, drop.second);
      showToast(`${drop.title} · günün saniyesi açıldı`, 2600);
    },
    [favoriteSongs, showToast]
  );

  const handleGoToStage = useCallback(() => {
    setActiveTab('lounge');
    setVisitedTabs((prev) => new Set(prev).add('lounge'));
  }, []);

  // Persist currentSong & playback second to localStorage and keep soundEngine primed
  const lastPersistedSecRef = useRef<number>(-1);
  useEffect(() => {
    const liveSec = Math.floor(getPlaybackTime().currentTime);
    soundEngine.primeSong(currentSong, liveSec);
    if (typeof window === 'undefined' || !currentSong) return;
    safeLocalStorageSet(LAST_PLAYED_SONG_KEY, currentSong);
  }, [currentSong]);

  useEffect(() => {
    if (typeof window === 'undefined' || !currentSong) return;
    const persistSecond = () => {
      const rounded = Math.max(0, Math.floor(getPlaybackTime().currentTime));
      if (Math.abs(rounded - lastPersistedSecRef.current) >= 2 || rounded === 0) {
        lastPersistedSecRef.current = rounded;
        try {
          localStorage.setItem(LAST_PLAYED_SECOND_KEY, String(rounded));
        } catch {
          // ignore storage errors
        }
      }
    };
    persistSecond();
    return subscribePlaybackTime(persistSecond);
  }, [currentSong?.id]);

  // Auto-stage user's first real library track when stage is empty
  useEffect(() => {
    if (currentSong) return;
    const firstRealFav = favoriteSongs.find((s) => s && !isTemplateSong(s.id));
    const firstRealPlTrack = syncedPlaylists
      .filter((p) => !isTemplatePlaylist(p.id))
      .flatMap((p) => p.tracks || [])
      .find((s) => s && !isTemplateSong(s.id));
    const candidate = firstRealFav || firstRealPlTrack || null;
    if (candidate) {
      setCurrentSong(candidate);
      currentRadioSeedRef.current = candidate;
      setActiveQueue([candidate]);
    }
  }, [currentSong, favoriteSongs, syncedPlaylists]);

  // Real-time listening analytics tracker
  const unsavedPlaySecRef = useRef<number>(0);
  const trackSessionSecRef = useRef<number>(0);
  const trackScrobbledRef = useRef<boolean>(false);

  useEffect(() => {
    trackSessionSecRef.current = 0;
    trackScrobbledRef.current = false;
  }, [currentSong?.id]);

  useEffect(() => {
    if (!isPlaying || !currentSong) return;
    const activeSongSnapshot = trackedSongRef.current;

    const timer = window.setInterval(() => {
      const songNow = trackedSongRef.current;
      if (!songNow) return;
      unsavedPlaySecRef.current += 1;
      trackSessionSecRef.current += 1;

      if (unsavedPlaySecRef.current >= 5) {
        recordListeningPulse(songNow, unsavedPlaySecRef.current);
        unsavedPlaySecRef.current = 0;
      }

      if (!trackScrobbledRef.current && trackSessionSecRef.current >= 10) {
        recordTrackScrobble(songNow);
        trackScrobbledRef.current = true;
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      if (unsavedPlaySecRef.current > 0 && activeSongSnapshot) {
        recordListeningPulse(activeSongSnapshot, unsavedPlaySecRef.current);
        unsavedPlaySecRef.current = 0;
      }
    };
  }, [isPlaying, currentSong?.id]);

  // Warm up artist radio on boot if user already has a real saved/library track
  useEffect(() => {
    const bootSong = initialPlaybackRef.current?.song;
    if (!bootSong) return;
    fetchArtistRadio(bootSong)
      .then((res) => {
        if (res.tracks && res.tracks.length > 0) {
          setActiveQueue(res.tracks);
          setNextRadioSong(res.tracks[1] || null);
        }
      })
      .catch(() => {});
  }, []);

  // Privacy-first city state: never runs background GPS tracking on boot.

  const handleSelectSong = async (
    song: Song,
    autoPlay = true,
    startSecond = 0,
    preserveQueue = false,
    keepCuratedRoom = false
  ) => {
    if (!keepCuratedRoom && activeCuratedRoomIdRef.current) {
      activeCuratedRoomIdRef.current = null;
      setActiveCuratedRoomId(null);
    }
    if (externalPlaybackActiveRef.current) {
      externalPlaybackActiveRef.current = false;
      externalPlaybackStateRef.current = null;
      audioOutputModeRef.current = 'external';
      lastLisphereSyncedTrackSigRef.current = '';
      lastLisphereSyncedPlayingRef.current = null;
      setExternalSyncSource(null);
      setExternalSyncState(null);
      setAudioOutputMode('external');
      externalSyncService.releaseExternalControl();
    }

    const safeStart = Math.max(0, Math.floor(startSecond || 0));
    pendingStartSecondRef.current = safeStart > 0 ? safeStart : null;
    pendingStartTimestampRef.current = Date.now();

    let playableSong = song;
    if (!song.youtubeVideoId && song.artist && song.title) {
      try {
        playableSong = await resolvePlayableAudioParallel(song);
      } catch {
        // fallback
      }
    }

    if (typeof window !== 'undefined') {
      safeLocalStorageSet(LAST_PLAYED_SONG_KEY, playableSong);
      try {
        localStorage.setItem(LAST_PLAYED_SECOND_KEY, String(safeStart));
        lastPersistedSecRef.current = safeStart;
      } catch {
        // ignore storage errors
      }
    }

    if (autoPlay || isPlaying) {
      lastPlayIntentRef.current = { playing: true, time: Date.now() };
      setIsPlaying(true);
      void soundEngine.playSong(playableSong, safeStart);
    }
    setCurrentSong(playableSong);
    currentRadioSeedRef.current = playableSong;
    playedSongTitlesRef.current.add(playableSong.title.toLowerCase());
    resetPlaybackTime(safeStart, playableSong.durationSeconds || 210);

    if (!preserveQueue) {
      const isAlreadyInQueue = activeQueue.some(
        (s) =>
          s.id === playableSong.id ||
          (s.title.toLowerCase() === playableSong.title.toLowerCase() &&
            s.artist.toLowerCase() === playableSong.artist.toLowerCase())
      );
      if (!isAlreadyInQueue) {
        const reqId = ++radioRequestIdRef.current;
        playedSongTitlesRef.current = new Set([playableSong.title.toLowerCase()]);
        setActiveQueue([playableSong]);
        setNextRadioSong(null);
        fetchArtistRadio(playableSong)
          .then((res) => {
            if (radioRequestIdRef.current !== reqId) return;
            const freshTracks = (res.tracks || []).filter(
              (t) =>
                t.id !== playableSong.id &&
                t.title.toLowerCase() !== playableSong.title.toLowerCase()
            );
            const nextQueue = [playableSong, ...freshTracks];
            setActiveQueue(nextQueue);
            setNextRadioSong(nextQueue[1] || null);
          })
          .catch(() => {});
      }
    }

    if (activeCoListenRef.current && !isApplyingRemoteCoListenRef.current) {
      realtimePresence.broadcastCoListenEvent({
        type: 'songChange',
        sessionId: `colisten_${activeCoListenRef.current.partnerId}`,
        senderId: currentUserIdRef.current,
        partnerId: activeCoListenRef.current.partnerId,
        song: playableSong,
        second: safeStart,
        isPlaying: autoPlay || isPlaying,
      });
    }
  };

  const { deepLinkInvite, acceptDeepLinkInvite, dismissDeepLinkInvite } = useDeepLinkInvite({
    onStagePrimedSong: setCurrentSong,
    onAcceptPlay: (song, second) => {
      handleSelectTab('lounge');
      void handleSelectSong(song, true, second);
    },
  });

  const handleStartRadioStation = async (seedOrArtist?: Song | string) => {
    const target = seedOrArtist ?? currentSong;
    if (!target) {
      setShowSongPickerModal(true);
      return;
    }
    const reqId = ++radioRequestIdRef.current;
    const artistLabel = typeof target === 'string' ? target.trim() : target.artist;
    if (!artistLabel) {
      setShowSongPickerModal(true);
      return;
    }
    if (typeof target !== 'string') {
      currentRadioSeedRef.current = target;
      playedSongTitlesRef.current = new Set([target.title.toLowerCase()]);
    } else {
      currentRadioSeedRef.current = null;
      playedSongTitlesRef.current = new Set();
    }
    showToast(`${artistLabel} radyosu hazırlanıyor...`, 3500);

    try {
      const res = await fetchArtistRadio(target);
      if (radioRequestIdRef.current !== reqId) return;
      if (res.tracks && res.tracks.length > 0) {
        const firstSong = res.tracks[0];
        const secondSong = res.tracks[1] || null;
        currentRadioSeedRef.current = firstSong;
        playedSongTitlesRef.current = new Set([firstSong.title.toLowerCase()]);
        setActiveQueue(res.tracks);
        setNextRadioSong(secondSong);
        await handleSelectSong(firstSong, true, 0, true);
        showToast(`${res.stationName} başlatıldı (${res.tracks.length} parça)`, 3500);
        return res;
      }
      showToast(`${artistLabel} için radyo parçaları bulunamadı.`, 3500);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Bağlantı hatası';
      showToast(`Radyo istasyonu başlatılamadı: ${message}`, 4000);
    }
  };

  const handleStartPersonalRadio = async () => {
    const res = generatePersonalizedRadioQueue(personalTaste, syncedPlaylists, favoriteSongs);
    if (res.tracks && res.tracks.length > 0) {
      ++radioRequestIdRef.current;
      setActiveQueue(res.tracks);
      const firstSong = res.tracks[0];
      const secondSong = res.tracks[1] || null;
      setNextRadioSong(secondSong);
      await handleSelectSong(firstSong, true, 0, true);
      showToast(`${res.stationName} başlatıldı (${res.tracks.length} parça)`, 3500);
    } else if (currentSong) {
      await handleStartRadioStation(currentSong);
    } else {
      setShowSongPickerModal(true);
    }
  };

  const handlePlayPlaylist = async (playlist: UserPlaylist, shuffle?: boolean) => {
    if (!playlist.tracks || playlist.tracks.length === 0) return;
    ++radioRequestIdRef.current;
    const tracksToPlay = shuffle
      ? [...playlist.tracks].sort(() => Math.random() - 0.5)
      : playlist.tracks;
    setActiveQueue(tracksToPlay);
    const firstSong = tracksToPlay[0];
    const secondSong = tracksToPlay[1] || null;
    setNextRadioSong(secondSong);
    await handleSelectSong(firstSong, true, 0, true);
    showToast(`"${playlist.title}" çalıyor (${playlist.tracks.length} parça)`, 3500);
  };

  const handlePlaySongsList = async (songs: Song[], shuffle?: boolean) => {
    if (!songs || songs.length === 0) return;
    ++radioRequestIdRef.current;
    const queue = shuffle ? [...songs].sort(() => Math.random() - 0.5) : [...songs];
    setActiveQueue(queue);
    const firstSong = queue[0];
    const secondSong = queue[1] || null;
    setNextRadioSong(secondSong);
    await handleSelectSong(firstSong, true, 0, true);
    showToast(`${queue.length} parça çalınıyor`, 3000);
  };

  const handleStartArtistRadioByName = async (artistName: string) => {
    const cleanArtist = artistName.trim();
    const lowerArtist = cleanArtist.toLowerCase();
    const userTracks = [
      ...favoriteSongs,
      ...syncedPlaylists.flatMap((p) => p.tracks || []),
    ];
    const matchingUserTrack = userTracks.find(
      (t) =>
        t.artist.trim().toLowerCase() === lowerArtist &&
        !t.title.includes('Radyosu') &&
        t.title !== 'Özel Canlı Kayıt'
    );

    if (matchingUserTrack) {
      await handleStartRadioStation(matchingUserTrack);
    } else {
      await handleStartRadioStation(cleanArtist);
    }
  };

  const handleGoogleSignIn = async (): Promise<{ errorCode?: string; success?: boolean }> => {
    setIsGoogleLoading(true);
    setSyncDiagnosticError(null);
    showToast('Google hesabı bağlanıyor...', 4000);
    try {
      const res = await signInWithGoogle(true);
      if (res && res.user) {
        const authedUser = res.user;
        setIsGoogleAuthenticated(true);
        setIsYouTubeConnected(true);
        setHasActiveYouTubeToken(Boolean(res.accessToken));
        const userData = {
          name: authedUser.displayName || 'Google Kullanıcısı',
          email: authedUser.email || '',
          photoUrl: authedUser.photoURL || undefined,
        };
        setGoogleUser(userData);

        if (authedUser.photoURL) {
          handleUpdateAvatar(authedUser.photoURL);
        }
        const nextHandle = authedUser.email
          ? `@${authedUser.email.split('@')[0]}`
          : youtubeAccount.handle;
        setYoutubeAccount((prev) => ({
          ...prev,
          name: authedUser.displayName || prev.name,
          email: authedUser.email || prev.email,
          handle: nextHandle,
        }));
        savePersistentYouTubeAccount({
          name: userData.name,
          email: userData.email,
          avatar: userData.photoUrl,
          handle: nextHandle,
          channelId: authedUser.uid,
          authMode: 'oauth',
        });

        if (res.accessToken) {
          await syncFromYouTubeAccessToken(res.accessToken, userData.name, userData.email);
        } else {
          const errMsg =
            res.userFacingError ||
            'Google oturumu açıldı ancak YouTube okuma anahtarı alınamadı. Lütfen izinleri onaylayın.';
          setSyncDiagnosticError(errMsg);
          showToast(errMsg, 4500);
        }
        return { success: true };
      }

      const errorCode = res?.errorCode;
      if (errorCode === 'auth/unauthorized-domain' || errorCode === 'auth/popup-blocked') {
        showToast('Kalıcı YouTube Kanal & Liste bağlantısı açıldı.', 4500);
      } else {
        const errMsg =
          res?.userFacingError ||
          'Google OAuth bağlantısı tamamlanamadı. Kanal adı veya çalma listesi linkiyle kalıcı bağlanabilirsiniz.';
        setSyncDiagnosticError(errMsg);
        showToast(errMsg, 4500);
      }
      return { errorCode, success: false };
    } catch (err: any) {
      const code = err?.code;
      const errMsg = `Google oturumu açılırken beklenmeyen hata: ${
        err?.message || 'Lütfen tekrar deneyin.'
      }`;
      setSyncDiagnosticError(errMsg);
      showToast(errMsg, 4500);
      return { errorCode: code, success: false };
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSyncTaste = async () => {
    try {
      setIsTasteSynced(true);
      setSyncDiagnosticError(null);
      const token = getCachedAccessToken();
      if (token) {
        await syncFromYouTubeAccessToken(token);
        return;
      }
      await handleGoogleSignIn();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Bilinmeyen hata';
      const msg = `Kütüphane senkronizasyonu başlatılamadı: ${message}`;
      setSyncDiagnosticError(msg);
      showToast(msg, 4500);
    }
  };

  const handleSocialGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    showToast('Google hesabıyla bulut sohbete bağlanılıyor...', 4000);
    try {
      const res = await signInWithGoogle(false);
      if (res && res.user) {
        const authedUser = res.user;
        setFirebaseUser(authedUser);
        setIsGoogleAuthenticated(true);
        setGoogleUser({
          name: authedUser.displayName || 'Google Kullanıcısı',
          email: authedUser.email || '',
          photoUrl: authedUser.photoURL || undefined,
        });
        if (authedUser.photoURL && !userAvatarUrl) {
          handleUpdateAvatar(authedUser.photoURL);
        }
        if (authedUser.displayName) {
          setYoutubeAccount((prev) => ({
            ...prev,
            name: authedUser.displayName || prev.name,
            email: authedUser.email || prev.email,
            handle: authedUser.email ? `@${authedUser.email.split('@')[0]}` : prev.handle,
          }));
        }
        showToast(
          `Hoş geldin ${authedUser.displayName || ''}! Bulut sohbet ve arkadaşlıklar aktif.`,
          4000
        );
      } else {
        showToast(res?.userFacingError || 'Google girişi tamamlanamadı.', 4000);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lütfen tekrar deneyin.';
      showToast(`Giriş hatası: ${message}`, 4000);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const resolvedDisplayName =
    googleUser?.name ||
    (!authSession?.isGuest && authSession?.name ? authSession.name : '') ||
    (youtubeAccount.name && youtubeAccount.name !== 'Yasin Çelebi' ? youtubeAccount.name : '') ||
    authSession?.name ||
    'Müzik Kaşifi';

  const currentUserProfile: UserProfile = useMemo(
    () => ({
      id: 'me',
      name: resolvedDisplayName,
      age: 24,
      city: userCity,
      avatarGradient: 'from-purple-600 to-pink-500',
      avatarSeed:
        resolvedDisplayName
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((s) => s[0])
          .join('')
          .toUpperCase()
          .slice(0, 2) || 'MK',
      avatarUrl: userAvatarUrl || googleUser?.photoUrl || authSession?.avatarUrl || undefined,
      isYouTubeConnected,
      youtubeAccount,
      email:
        googleUser?.email ||
        (!authSession?.isGuest && authSession?.email ? authSession.email : undefined) ||
        (youtubeAccount.email && youtubeAccount.email !== 'contact.yasincelebi@gmail.com'
          ? youtubeAccount.email
          : undefined),
      bio: userBio,
      currentSong,
      songProgressSeconds: 0,
      isListeningNow: true,
      lastActiveMinutesAgo: 0,
      isSpotifyVerified: true,
      intent: 'concert_buddy' as IntentType,
      topArtists: personalTaste.topArtists,
      topGenres: personalTaste.topGenres,
      compatibilityScore: 100,
      sharedArtists: [],
      sharedGenres: [],
      trustScore: 99,
      isOnline: true,
      distanceKm: 0,
      privacyMode,
      syncedPlaylists,
      personalTaste,
      isTasteSynced,
      friendsCount: friendsList.length,
    }),
    [
      resolvedDisplayName,
      userCity,
      userAvatarUrl,
      googleUser?.photoUrl,
      googleUser?.email,
      authSession?.avatarUrl,
      authSession?.isGuest,
      authSession?.email,
      isYouTubeConnected,
      youtubeAccount,
      userBio,
      currentSong,
      personalTaste,
      privacyMode,
      syncedPlaylists,
      isTasteSynced,
      friendsList.length,
    ]
  );

  const {
    cloudIncomingRequests,
    cloudOutgoingRequests,
    cloudConversations,
    discoverableCloudUsers,
    mergedFriendsList,
    mergedIncomingRequests,
    mergedOutgoingRequestUsers,
    mergedConversations,
    combinedLoungeUsers,
    activeSongListeners,
    resolvedDrawerUser,
    totalUnread,
    outgoingRequestsForChat,
    resetCloudSocialState,
  } = useCloudSocialSync({
    firebaseUser,
    currentUserProfile,
    youtubeHandle: youtubeAccount.handle,
    currentSong,
    privacyMode,
    activeChatUser,
    selectedDrawerUser,
    blockedUserIds,
    loungeUsers,
    friendsList,
    friendRequests,
    conversations,
  });

  const purgeAllUserSessionData = useCallback(() => {
    clearAuthSession();
    clearPersistentYouTubeAccount();
    clearListeningHistory();

    if (typeof window !== 'undefined') {
      const keysToRemove = [
        'lisphere_auth_session',
        'lisphere_onboarding_completed',
        'lisphere_youtube_connected',
        'lisphere_yt_connected_account',
        'lisphere_yt_synced_library',
        'lisphere_play_history',
        LAST_PLAYED_SONG_KEY,
        LAST_PLAYED_SECOND_KEY,
        'lisphere_vibe_notes_by_song',
        'lisphere_custom_top4_vitrin',
        ...Object.values(STORAGE_KEYS),
      ];
      keysToRemove.forEach((key) => {
        try {
          localStorage.removeItem(key);
        } catch {
          // ignore storage errors
        }
      });
    }

    setCurrentSong(null);
    resetPlaybackTime(0, 210);
    setActiveQueue([]);
    setNextRadioSong(null);
    setUserAvatarUrl(null);
    setUserBio('Müzik ruhun gerçek frekansıdır.');
    setUserCity('İstanbul, Kadıköy');
    setGoogleUser(null);
    setIsGoogleAuthenticated(false);
    setFirebaseUser(null);
    resetLibraryState();
    resetCloudSocialState();
  }, [resetLibraryState, resetCloudSocialState]);

  const handleGoogleSignOut = async () => {
    if (firebaseUser) {
      await markProfileOffline(firebaseUser.uid);
    }
    await logoutGoogle();
    clearPersistentYouTubeAccount();
    setFirebaseUser(null);
    setIsGoogleAuthenticated(false);
    setIsYouTubeConnected(false);
    setHasActiveYouTubeToken(false);
    setGoogleUser(null);
    resetCloudSocialState();
    showToast('Oturum ve bağlı YouTube Music hesabı kapatıldı.', 3000);
  };

  const handleAuthGoogleContinue = async (): Promise<{
    success?: boolean;
    user?: { name: string; email: string; photoUrl?: string };
    errorMessage?: string;
  }> => {
    setIsGoogleLoading(true);
    try {
      const res = await signInWithGoogle(true);
      if (res?.user) {
        const u = res.user;
        setFirebaseUser(u);
        setIsGoogleAuthenticated(true);
        setGoogleUser({
          name: u.displayName || 'Müzik Kaşifi',
          email: u.email || '',
          photoUrl: u.photoURL || undefined,
        });
        const handleStr = u.email ? `@${u.email.split('@')[0]}` : '@muziksever';
        savePersistentYouTubeAccount({
          name: u.displayName || 'Müzik Kaşifi',
          email: u.email || '',
          avatar: u.photoURL || undefined,
          handle: handleStr,
          authMode: 'oauth',
        });
        setIsYouTubeConnected(true);
        if (res.accessToken) {
          setHasActiveYouTubeToken(true);
          void syncFromYouTubeAccessToken(res.accessToken).catch(() => {});
        }
        return {
          success: true,
          user: {
            name: u.displayName || 'Müzik Kaşifi',
            email: u.email || '',
            photoUrl: u.photoURL || undefined,
          },
        };
      }
      return {
        success: false,
        errorMessage:
          res?.userFacingError ||
          'Google ile giriş tamamlanamadı. E-posta veya Misafir moduyla devam edebilirsin.',
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Google bağlantısı başarısız oldu. E-posta ile giriş yapabilirsin.';
      return {
        success: false,
        errorMessage: message,
      };
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleFullLogout = async () => {
    soundEngine.pause();
    lastPlayIntentRef.current = { playing: false, time: Date.now() };
    setIsPlaying(false);
    setShowNowPlayingModal(false);
    setShowRoomListenersModal(false);
    setShowSongPickerModal(false);
    setSelectedDrawerUser(null);
    setActiveChatUser(null);
    if (firebaseUser || isGoogleAuthenticated) {
      await handleGoogleSignOut();
    }
    purgeAllUserSessionData();
    setAuthSession(null);
    setShowOnboardingModal(false);
    setActiveTab('lounge');
  };

  const handleDeleteAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    soundEngine.pause();
    lastPlayIntentRef.current = { playing: false, time: Date.now() };
    setIsPlaying(false);
    try {
      if (firebaseUser) {
        await deleteCloudAccountData(firebaseUser.uid);
        try {
          await deleteUser(firebaseUser);
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === 'auth/requires-recent-login') {
            return {
              ok: false,
              error:
                'Güvenlik için hesabını kalıcı silmeden önce çıkış yapıp yeniden giriş yapmalısın.',
            };
          }
        }
      }
      if (typeof window !== 'undefined') {
        try {
          const keysToRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith('lisphere_') || key.startsWith('listenhub_') || key.startsWith('harmoniq_'))) {
              keysToRemove.push(key);
            }
          }
          keysToRemove.forEach((k) => localStorage.removeItem(k));
        } catch {
          // ignore storage errors
        }
      }
      purgeAllUserSessionData();
      setBlockedUserIds([]);
      setAuthSession(null);
      setShowOnboardingModal(false);
      setActiveTab('lounge');
      showToast('Hesabın ve tüm yerel/bulut verilerin silindi.', 4200);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Hesap silinirken beklenmeyen bir hata oluştu.' };
    }
  };

  const handleTogglePlay = () => {
    if (!currentSong) {
      setShowSongPickerModal(true);
      return;
    }
    const now = Date.now();
    if (now - lastToggleClickRef.current < 250) {
      return;
    }
    lastToggleClickRef.current = now;

    const isExternalActive =
      externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
    const isExternalOwningAudio = isExternalActive && audioOutputModeRef.current === 'external';
    const nextPlaying = !isPlaying;
    const liveSec = Math.max(0, Math.floor(getPlaybackTime().currentTime));

    lastPlayIntentRef.current = { playing: nextPlaying, time: now };
    setIsPlaying(nextPlaying);

    if (isExternalActive) {
      lastLocalExternalControlAtRef.current = now;
      if (externalPlaybackStateRef.current) {
        const updatedExt: ExternalPlaybackState = {
          ...externalPlaybackStateRef.current,
          isPlaying: nextPlaying,
          currentSecond: liveSec,
          updatedAt: now,
        };
        externalPlaybackStateRef.current = updatedExt;
        setExternalSyncState(updatedExt);
      }
      if (audioOutputModeRef.current === 'lisphere') {
        lastLisphereSyncedPlayingRef.current = nextPlaying;
      }
      if (nextPlaying) {
        externalSyncService.sendExternalPlay();
      } else {
        externalSyncService.sendExternalPause();
      }
    }

    if (nextPlaying) {
      if (!isExternalOwningAudio) {
        if (soundEngine.isCurrentSongLoaded(currentSong.id)) {
          soundEngine.resume();
        } else {
          void soundEngine.playSong(currentSong, liveSec);
        }
      }
      if (activeCoListenRef.current && !isApplyingRemoteCoListenRef.current) {
        realtimePresence.broadcastCoListenEvent({
          type: 'play',
          sessionId: `colisten_${activeCoListenRef.current.partnerId}`,
          senderId: currentUserIdRef.current,
          partnerId: activeCoListenRef.current.partnerId,
          song: currentSong,
          second: liveSec,
          isPlaying: true,
        });
      }
    } else {
      if (!isExternalOwningAudio) {
        soundEngine.pause();
      }
      if (activeCoListenRef.current && !isApplyingRemoteCoListenRef.current) {
        realtimePresence.broadcastCoListenEvent({
          type: 'pause',
          sessionId: `colisten_${activeCoListenRef.current.partnerId}`,
          senderId: currentUserIdRef.current,
          partnerId: activeCoListenRef.current.partnerId,
          song: currentSong,
          second: liveSec,
          isPlaying: false,
        });
      }
    }
  };

  const handleSeekSecond = (sec: number) => {
    const safeSec = Math.max(0, Math.floor(sec));
    const now = Date.now();
    resetPlaybackTime(safeSec, currentSong?.durationSeconds || 210);
    if (typeof window !== 'undefined' && currentSong) {
      lastPersistedSecRef.current = safeSec;
      try {
        localStorage.setItem(LAST_PLAYED_SECOND_KEY, String(safeSec));
      } catch {
        // ignore
      }
    }

    const isExternalActive =
      externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();

    if (!isExternalActive || audioOutputModeRef.current === 'lisphere') {
      pendingStartSecondRef.current = safeSec > 0 ? safeSec : null;
      pendingStartTimestampRef.current = now;
      soundEngine.seek(safeSec);
    }

    if (isExternalActive) {
      lastLocalExternalControlAtRef.current = now;
      if (externalPlaybackStateRef.current) {
        const updatedExt: ExternalPlaybackState = {
          ...externalPlaybackStateRef.current,
          currentSecond: safeSec,
          updatedAt: now,
        };
        externalPlaybackStateRef.current = updatedExt;
        setExternalSyncState(updatedExt);
      }
      externalSyncService.sendExternalSeek(safeSec);
    }

    if (activeCoListenRef.current && !isApplyingRemoteCoListenRef.current) {
      realtimePresence.broadcastCoListenEvent({
        type: 'seek',
        sessionId: `colisten_${activeCoListenRef.current.partnerId}`,
        senderId: currentUserIdRef.current,
        partnerId: activeCoListenRef.current.partnerId,
        song: currentSong || undefined,
        second: safeSec,
        isPlaying,
      });
    }
  };

  // Background Queue Prefetch: 1.5s after currentSong starts/changes, silently warm next 2 tracks
  useEffect(() => {
    if (!currentSong) return;
    const timer = window.setTimeout(() => {
      const queue = activeQueue && activeQueue.length > 0 ? activeQueue : [];
      const currentIdx = queue.findIndex(
        (s) =>
          s.id === currentSong.id || s.title.toLowerCase() === currentSong.title.toLowerCase()
      );
      const nextIdx = currentIdx !== -1 ? currentIdx + 1 : 0;
      const targets: Song[] = [];

      if (nextIdx < queue.length && queue[nextIdx] && queue[nextIdx].id !== currentSong.id) {
        targets.push(queue[nextIdx]);
      }
      if (
        nextIdx + 1 < queue.length &&
        queue[nextIdx + 1] &&
        queue[nextIdx + 1].id !== currentSong.id
      ) {
        targets.push(queue[nextIdx + 1]);
      }
      if (
        nextRadioSong &&
        nextRadioSong.id !== currentSong.id &&
        !targets.some((t) => t.id === nextRadioSong.id)
      ) {
        targets.push(nextRadioSong);
      }

      for (const track of targets.slice(0, 2)) {
        soundEngine.prefetchSong(track);
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [currentSong?.id, activeQueue, nextRadioSong?.id]);

  const handleToggleShuffle = useCallback(() => {
    setIsShuffleEnabled((prev) => {
      const next = !prev;
      showToast(next ? 'Karışık çalma açık' : 'Karışık çalma kapalı', 2400);
      return next;
    });
  }, [showToast]);

  const handleCycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => {
      const next = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      showToast(
        next === 'all'
          ? 'Tümünü Tekrarla Açık'
          : next === 'one'
          ? 'Tek Şarkıyı Tekrarla Açık'
          : 'Tekrar Kapalı',
        2400
      );
      return next;
    });
  }, [showToast]);

  const handleNextSong = async () => {
    if (!currentSong) {
      setShowSongPickerModal(true);
      return;
    }

    // Repeat One: replay current song cleanly from the start
    if (repeatMode === 'one') {
      await handleSeekSecond(0);
      if (!isPlaying) {
        soundEngine.resume();
        setIsPlaying(true);
      }
      return;
    }

    // Active Curated Room: keep room stream alive and advance deterministically
    if (activeCuratedRoomIdRef.current) {
      const activeRoom = CURATED_FREQUENCY_ROOMS.find(
        (r) => r.id === activeCuratedRoomIdRef.current
      );
      if (activeRoom && activeRoom.tracks.length > 0) {
        const live = getCuratedRoomLiveState(activeRoom, Date.now());
        const useLiveCurrent = live.currentSong.id !== currentSong.id;
        const targetTrack = useLiveCurrent ? live.currentSong : live.nextSong;
        const targetSec = useLiveCurrent ? live.currentSecond : 0;
        const targetIdx = activeRoom.tracks.findIndex((t) => t.id === targetTrack.id);
        const afterTrack =
          activeRoom.tracks[(Math.max(0, targetIdx) + 1) % activeRoom.tracks.length] || null;

        let trackWithCover = targetTrack;
        if (!targetTrack.coverUrl) {
          const resolvedUrl = await resolveCuratedTrackCover(targetTrack);
          if (resolvedUrl) {
            trackWithCover = { ...targetTrack, coverUrl: resolvedUrl };
          }
        }
        setActiveQueue(activeRoom.tracks);
        setNextRadioSong(afterTrack);
        await handleSelectSong(trackWithCover, true, targetSec, true, true);
        return;
      }
    }

    const queue = activeQueue && activeQueue.length > 0 ? activeQueue : [currentSong];
    const currentIdx = queue.findIndex(
      (s) => s.id === currentSong.id || s.title.toLowerCase() === currentSong.title.toLowerCase()
    );

    // Shuffle Mode: jump to a different random track in the active queue when available
    if (isShuffleEnabled && queue.length > 1) {
      const candidates = queue.filter((s) => s.id !== currentSong.id);
      if (candidates.length > 0) {
        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        playedSongTitlesRef.current.add(picked.title.toLowerCase());
        const remaining = candidates.filter((s) => s.id !== picked.id);
        setNextRadioSong(remaining[0] || null);
        await handleSelectSong(picked, true, 0, true);
        return;
      }
    }

    if (currentIdx === -1) {
      const reqId = ++radioRequestIdRef.current;
      const res = await fetchArtistRadio(currentSong);
      if (radioRequestIdRef.current !== reqId) return;
      const freshTracks = (res.tracks || []).filter(
        (t) =>
          t.id !== currentSong.id &&
          t.title.toLowerCase() !== currentSong.title.toLowerCase()
      );
      if (freshTracks.length > 0) {
        const nextQueue = [currentSong, ...freshTracks];
        setActiveQueue(nextQueue);
        const nextSong = freshTracks[0];
        playedSongTitlesRef.current.add(nextSong.title.toLowerCase());
        setNextRadioSong(freshTracks[1] || null);
        await handleSelectSong(nextSong, true, 0, true);
      } else {
        showToast(`${currentSong.artist} için sıradaki parça bulunamadı.`, 3000);
      }
      return;
    }

    const nextIdx = currentIdx + 1;
    const radioSeed = currentRadioSeedRef.current || currentSong;

    if (queue.length - nextIdx <= 4 && !isFetchingMoreRadioRef.current) {
      isFetchingMoreRadioRef.current = true;
      fetchMoreRadioRecommendations(radioSeed, playedSongTitlesRef.current)
        .then((newTracks) => {
          isFetchingMoreRadioRef.current = false;
          if (newTracks && newTracks.length > 0) {
            setActiveQueue((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const existingKeys = new Set(
                prev.map((p) => `${p.artist.toLowerCase()} - ${p.title.toLowerCase()}`)
              );
              const fresh: Song[] = [];
              for (const t of newTracks) {
                const k = `${t.artist.toLowerCase()} - ${t.title.toLowerCase()}`;
                if (!existingIds.has(t.id) && !existingKeys.has(k)) {
                  existingIds.add(t.id);
                  existingKeys.add(k);
                  fresh.push(t);
                }
              }
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
          }
        })
        .catch(() => {
          isFetchingMoreRadioRef.current = false;
        });
    }

    if (nextIdx < queue.length) {
      const nextSong = queue[nextIdx];
      playedSongTitlesRef.current.add(nextSong.title.toLowerCase());
      setNextRadioSong(queue[nextIdx + 1] || null);
      await handleSelectSong(nextSong, true, 0, true);
    } else if (repeatMode === 'off' && !autoRadioEnabled) {
      soundEngine.pause();
      setIsPlaying(false);
      showToast('Çalma sırası tamamlandı.', 2400);
    } else {
      const more = await fetchMoreRadioRecommendations(radioSeed, playedSongTitlesRef.current);
      if (more.length > 0) {
        setActiveQueue((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const existingKeys = new Set(
            prev.map((p) => `${p.artist.toLowerCase()} - ${p.title.toLowerCase()}`)
          );
          const fresh: Song[] = [];
          for (const t of more) {
            const k = `${t.artist.toLowerCase()} - ${t.title.toLowerCase()}`;
            if (!existingIds.has(t.id) && !existingKeys.has(k)) {
              existingIds.add(t.id);
              existingKeys.add(k);
              fresh.push(t);
            }
          }
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
        const nextSong = more[0];
        playedSongTitlesRef.current.add(nextSong.title.toLowerCase());
        setNextRadioSong(more[1] || null);
        await handleSelectSong(nextSong, true, 0, true);
      } else {
        await handleSelectSong(queue[0], true, 0, true);
      }
    }
  };

  const handlePrevSong = async () => {
    if (!currentSong) return;
    const queue = activeQueue && activeQueue.length > 0 ? activeQueue : [currentSong];
    const currentIdx = queue.findIndex(
      (s) => s.id === currentSong.id || s.title.toLowerCase() === currentSong.title.toLowerCase()
    );
    if (currentIdx > 0) {
      const prevSong = queue[currentIdx - 1];
      await handleSelectSong(prevSong, true, 0, true, Boolean(activeCuratedRoomIdRef.current));
    } else {
      handleSeekSecond(0);
    }
  };

  useEffect(() => {
    if (!currentSong) return;
    soundEngine.setMediaSessionActions({
      onPrevTrack: () => {
        void latestHandlersRef.current.handlePrevSong();
      },
      onNextTrack: () => {
        void latestHandlersRef.current.handleNextSong();
      },
      onTogglePlay: () => {
        latestHandlersRef.current.handleTogglePlay();
      },
      onPlayPause: (play) => {
        const now = Date.now();
        const liveSec = Math.max(0, Math.floor(getPlaybackTime().currentTime));
        lastPlayIntentRef.current = { playing: play, time: now };
        const isExtActive =
          externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
        const isExtAudioOutput = isExtActive && audioOutputModeRef.current === 'external';

        if (isExtActive) {
          lastLocalExternalControlAtRef.current = now;
          if (externalPlaybackStateRef.current) {
            const updatedExt: ExternalPlaybackState = {
              ...externalPlaybackStateRef.current,
              isPlaying: play,
              currentSecond: liveSec,
              updatedAt: now,
            };
            externalPlaybackStateRef.current = updatedExt;
            setExternalSyncState(updatedExt);
          }
          if (audioOutputModeRef.current === 'lisphere') {
            lastLisphereSyncedPlayingRef.current = play;
          }
          if (play) {
            externalSyncService.sendExternalPlay();
          } else {
            externalSyncService.sendExternalPause();
          }
        }

        if (play) {
          setIsPlaying(true);
          if (!isExtAudioOutput) {
            if (soundEngine.isCurrentSongLoaded(currentSong.id)) {
              soundEngine.resume();
            } else {
              void soundEngine.playSong(currentSong, liveSec);
            }
          }
        } else {
          setIsPlaying(false);
          if (!isExtAudioOutput) {
            soundEngine.pause();
          }
        }
      },
      onSeek: (sec) => latestHandlersRef.current.handleSeekSecond(sec),
    });
    soundEngine.updateMediaSession(currentSong, isPlaying);
    soundEngine.syncMediaSessionPlaybackState(isPlaying);
  }, [currentSong, isPlaying, activeQueue]);

  const handleToggleFriend = async (user: LoungeUser) => {
    if (user.isRealUser) {
      if (!firebaseUser) {
        showToast('Gerçek kullanıcılarla arkadaş olmak için Google ile giriş yapın.', 3500);
        await handleSocialGoogleSignIn();
        return;
      }

      const pairId = getPairId(firebaseUser.uid, user.id);
      try {
        if (user.friendStatus === 'friends') {
          await removeCloudFriendship(pairId);
          showToast(`${user.name} arkadaş listenden çıkarıldı.`, 3500);
        } else if (
          (user.friendStatus === 'pending' || user.friendStatus === 'pending_received') &&
          user.friendDirection === 'incoming'
        ) {
          await acceptCloudFriendRequest(pairId, user.id, firebaseUser.uid);
          showToast(`${user.name} ile artık arkadaşsınız.`, 3500);
        } else if (user.friendStatus === 'pending') {
          await cancelCloudFriendRequest(pairId);
          showToast('Arkadaşlık isteği geri çekildi.', 3500);
        } else {
          await sendCloudFriendRequest({
            myUid: firebaseUser.uid,
            myName: currentUserProfile.name,
            myAvatarUrl: currentUserProfile.avatarUrl,
            myAvatarSeed: currentUserProfile.avatarSeed,
            myAvatarGradient: currentUserProfile.avatarGradient,
            myCity: currentUserProfile.city,
            targetUid: user.id,
            songContext: currentSong
              ? `${currentSong.artist} - ${currentSong.title}`
              : 'Lisphere Ağı',
          });
          showToast(`${user.name} için gerçek arkadaşlık isteği gönderildi.`, 3500);
        }
      } catch {
        showToast('Arkadaşlık işlemi tamamlanamadı. Lütfen tekrar deneyin.', 3500);
      }
      return;
    }

    if (user.friendStatus === 'friends') {
      setFriendsList((prev) => prev.filter((f) => f.id !== user.id));
      setLoungeUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, friendStatus: 'none' as const } : u))
      );
      if (selectedDrawerUser?.id === user.id) {
        setSelectedDrawerUser({ ...user, friendStatus: 'none' as const });
      }
      showToast(`${user.name} arkadaş listenden çıkarıldı.`, 3500);
    } else if (user.friendStatus === 'pending') {
      setLoungeUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, friendStatus: 'none' as const } : u))
      );
      if (selectedDrawerUser?.id === user.id) {
        setSelectedDrawerUser({ ...user, friendStatus: 'none' as const });
      }
      showToast('İstek geri çekildi.', 3500);
    } else if (user.privacyMode === 'private') {
      const updatedUser: LoungeUser = { ...user, friendStatus: 'pending' as const };
      setLoungeUsers((prev) => prev.map((u) => (u.id === user.id ? updatedUser : u)));
      if (selectedDrawerUser?.id === user.id) {
        setSelectedDrawerUser(updatedUser);
      }
      showToast(`${user.name} için arkadaşlık isteği gönderildi.`, 3500);
    } else {
      const updatedUser: LoungeUser = { ...user, friendStatus: 'friends' as const };
      setFriendsList((prev) => [...prev, updatedUser]);
      setLoungeUsers((prev) => prev.map((u) => (u.id === user.id ? updatedUser : u)));
      if (selectedDrawerUser?.id === user.id) {
        setSelectedDrawerUser(updatedUser);
      }
      showToast(`${user.name} arkadaşlarına eklendi.`, 3500);
    }
  };

  const handleAcceptFriendRequest = async (requestId: string) => {
    const cloudReq = cloudIncomingRequests.find((r) => r.pairId === requestId);
    if (cloudReq && firebaseUser) {
      try {
        await acceptCloudFriendRequest(cloudReq.pairId, cloudReq.fromUid, firebaseUser.uid);
        showToast(`${cloudReq.fromName} ile artık arkadaşsınız.`, 3000);
      } catch {
        showToast('İstek kabul edilirken bir hata oluştu.', 3000);
      }
      return;
    }

    const req = friendRequests.find((r) => r.id === requestId);
    if (!req) return;
    const acceptedUser: LoungeUser = { ...req.fromUser, friendStatus: 'friends' };
    setFriendsList((prev) => [...prev, acceptedUser]);
    setLoungeUsers((prev) => {
      const exists = prev.some((u) => u.id === acceptedUser.id);
      return exists
        ? prev.map((u) => (u.id === acceptedUser.id ? acceptedUser : u))
        : [acceptedUser, ...prev];
    });
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
    showToast(`${req.fromUser.name} ile artık arkadaşsınız.`, 3000);
  };

  const handleDeclineFriendRequest = async (requestId: string) => {
    const cloudReq = cloudIncomingRequests.find((r) => r.pairId === requestId);
    if (cloudReq && firebaseUser) {
      try {
        await declineCloudFriendRequest(cloudReq.pairId);
        showToast('Arkadaşlık isteği reddedildi.', 3000);
      } catch {
        showToast('İstek reddedilemedi.', 3000);
      }
      return;
    }
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
  };

  const handleCancelSentRequest = async (userId: string) => {
    const cloudOut = cloudOutgoingRequests.find((r) => r.toUid === userId);
    if (cloudOut && firebaseUser) {
      try {
        await cancelCloudFriendRequest(cloudOut.pairId);
        showToast('Gönderilen istek iptal edildi.', 3000);
      } catch {
        showToast('İstek iptal edilemedi.', 3000);
      }
      return;
    }

    setLoungeUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, friendStatus: 'none' as const } : u))
    );
    if (selectedDrawerUser?.id === userId) {
      setSelectedDrawerUser({ ...selectedDrawerUser, friendStatus: 'none' as const });
    }
  };

  const handleSendFrequency = async (user: LoungeUser, icebreakerText?: string) => {
    setSelectedDrawerUser(null);

    if (user.isRealUser) {
      if (!firebaseUser) {
        showToast('Gerçek kullanıcıya mesaj göndermek için Google ile giriş yapın.', 3500);
        await handleSocialGoogleSignIn();
        return;
      }

      setActiveChatUser(user);
      handleSelectTab('chat');

      const pairId = getPairId(firebaseUser.uid, user.id);
      const existingCloud = cloudConversations.find((c) => c.pairId === pairId);
      if (!existingCloud || icebreakerText) {
        const initialText =
          icebreakerText ||
          (currentSong
            ? `Selam ${user.name}! ${currentSong.title} şarkısında aynı frekansta karşılaştık.`
            : `Selam ${user.name}! Lisphere'de aynı frekansta karşılaştık.`);
        try {
          await sendOrStartCloudMessage({
            myUid: firebaseUser.uid,
            myName: currentUserProfile.name,
            myAvatarUrl: currentUserProfile.avatarUrl,
            myAvatarSeed: currentUserProfile.avatarSeed,
            myAvatarGradient: currentUserProfile.avatarGradient,
            myCity: currentUserProfile.city,
            targetUser: user,
            text: initialText,
            currentSong,
            currentSecond: Math.floor(getPlaybackTime().currentTime),
            isIcebreaker: Boolean(icebreakerText),
          });
        } catch {
          showToast('Mesaj buluta iletilemedi. Lütfen tekrar deneyin.', 3500);
        }
      }
      return;
    }

    setActiveChatUser(user);
    handleSelectTab('chat');

    const existing = conversations.find((c) => c.user.id === user.id);
    const initialText =
      icebreakerText ||
      (currentSong
        ? `Selam ${user.name}! ${currentSong.title} şarkısında aynı frekansta karşılaştık.`
        : `Selam ${user.name}! Lisphere'de aynı frekansta karşılaştık.`);

    if (!existing) {
      const fallbackTrack: Song =
        currentSong ||
        user.currentSong || {
          id: 'lisphere-chat',
          title: 'Lisphere Frekansı',
          artist: 'Canlı Sohbet',
          album: 'Lisphere',
          genre: 'Müzik',
          rawMediaTitle: 'Lisphere',
          coverGradient: 'from-zinc-700 to-zinc-900',
          durationSeconds: 180,
          bpm: 110,
          keyNote: 'Am',
          catalogNumber: 'LS-CHAT',
          releaseYear: new Date().getFullYear(),
          soundType: 'indie',
          timelineMarkers: [],
        };
      const newConv: LoungeConversation = {
        matchId: `conv-${user.id}-${Date.now()}`,
        user,
        matchedTrack: fallbackTrack,
        matchedSecond: Math.floor(getPlaybackTime().currentTime) || 0,
        matchedPlatform: activePlatform,
        contextBanner: currentSong
          ? `${currentSong.artist} - ${currentSong.title}`
          : 'Lisphere Ağı',
        lastMessage: initialText,
        lastMessageTime: 'Şimdi',
        unreadCount: 0,
        messages: [
          {
            id: `msg-${Date.now()}`,
            senderId: 'me',
            text: initialText,
            timestamp: 'Şimdi',
          },
        ],
      };
      setConversations((prev) => [newConv, ...prev]);
    }
  };

  const handleSendMessage = async (matchId: string, text: string, isIcebreaker?: boolean) => {
    const cloudTarget = mergedConversations.find(
      (c) => c.matchId === matchId && c.isCloudConversation
    );
    if ((cloudTarget || activeChatUser?.isRealUser) && firebaseUser) {
      const targetUser = cloudTarget?.user || activeChatUser;
      if (!targetUser) return;
      try {
        await sendOrStartCloudMessage({
          myUid: firebaseUser.uid,
          myName: currentUserProfile.name,
          myAvatarUrl: currentUserProfile.avatarUrl,
          myAvatarSeed: currentUserProfile.avatarSeed,
          myAvatarGradient: currentUserProfile.avatarGradient,
          myCity: currentUserProfile.city,
          targetUser,
          text,
          currentSong,
          currentSecond: Math.floor(getPlaybackTime().currentTime),
          isIcebreaker,
        });
      } catch {
        showToast('Mesaj gönderilemedi. Bağlantınızı kontrol edin.', 3500);
      }
      return;
    }

    const newMsg = {
      id: `msg-${Date.now()}`,
      senderId: 'me',
      text,
      timestamp: 'Şimdi',
      isIcebreaker,
    };

    setConversations((prev) =>
      prev.map((c) => {
        if (c.matchId === matchId) {
          return {
            ...c,
            lastMessage: text,
            lastMessageTime: 'Şimdi',
            messages: [...c.messages, newMsg],
          };
        }
        return c;
      })
    );
  };

  const handleSendSongMessage = async (
    matchId: string,
    song: Song,
    comment?: string,
    timestampSecond?: number
  ) => {
    const formattedTime =
      timestampSecond !== undefined
        ? `${Math.floor(timestampSecond / 60)}:${timestampSecond % 60 < 10 ? '0' : ''}${Math.floor(
            timestampSecond % 60
          )}`
        : null;
    const defaultText = formattedTime
      ? `Bu şarkının ${formattedTime} saniyesini dinle!`
      : `Sana bu şarkıyı öneriyorum: ${song.artist} - ${song.title}`;
    const text = comment && comment.trim() ? comment.trim() : defaultText;

    const cloudTarget = mergedConversations.find(
      (c) => c.matchId === matchId && c.isCloudConversation
    );
    if ((cloudTarget || activeChatUser?.isRealUser) && firebaseUser) {
      const targetUser = cloudTarget?.user || activeChatUser;
      if (!targetUser) return;
      try {
        await sendOrStartCloudMessage({
          myUid: firebaseUser.uid,
          myName: currentUserProfile.name,
          myAvatarUrl: currentUserProfile.avatarUrl,
          myAvatarSeed: currentUserProfile.avatarSeed,
          myAvatarGradient: currentUserProfile.avatarGradient,
          myCity: currentUserProfile.city,
          targetUser,
          text,
          currentSong,
          currentSecond: Math.floor(getPlaybackTime().currentTime),
          sharedSong: song,
          sharedTimestampSecond: timestampSecond,
        });
      } catch {
        showToast('Şarkı kartı gönderilemedi.', 3500);
      }
      return;
    }

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      senderId: 'me',
      text,
      timestamp: 'Şimdi',
      sharedSong: song,
      sharedTimestampSecond: timestampSecond,
    };

    setConversations((prev) =>
      prev.map((c) => {
        if (c.matchId === matchId) {
          return {
            ...c,
            lastMessage: formattedTime
              ? `🎵 ${song.title} (${formattedTime})`
              : `Önerilen şarkı: ${song.title}`,
            lastMessageTime: 'Şimdi',
            messages: [...c.messages, newMsg],
          };
        }
        return c;
      })
    );
  };

  const handleWhisperTrack = (user: LoungeUser, track: Song, note?: string) => {
    const whisperNote = note || 'Bu şarkı bittiğinde şuna geçmelisin';
    const fullText = `🎧 ${whisperNote}: ${track.title} - ${track.artist}`;

    const existing = conversations.find((c) => c.user.id === user.id);
    if (existing) {
      void handleSendMessage(existing.matchId, fullText);
    } else {
      const newConv: LoungeConversation = {
        matchId: `conv-${user.id}-${Date.now()}`,
        user,
        matchedTrack: currentSong || track,
        matchedSecond: Math.floor(getPlaybackTime().currentTime),
        matchedPlatform: activePlatform,
        contextBanner: currentSong
          ? `${currentSong.artist} - ${currentSong.title}`
          : `${track.artist} - ${track.title}`,
        lastMessage: fullText,
        lastMessageTime: 'Şimdi',
        unreadCount: 0,
        messages: [
          {
            id: `msg-${Date.now()}`,
            senderId: 'me',
            text: fullText,
            timestamp: 'Şimdi',
          },
        ],
      };
      setConversations((prev) => [newConv, ...prev]);
    }

    showToast(`${user.name} kullanıcısına "${track.title}" fısıldandı.`, 3500);
  };

  const handlePlayMoment = (track: Song, second: number) => {
    const targetSecond = Math.max(0, Math.floor(Number(second) || 0));
    const now = Date.now();
    pendingStartSecondRef.current = targetSecond > 0 ? targetSecond : null;
    pendingStartTimestampRef.current = now;
    resetPlaybackTime(targetSecond, track.durationSeconds || 210);

    const isSameTrack = Boolean(
      currentSong &&
        (currentSong.id === track.id ||
          (currentSong.title.trim().toLowerCase() === track.title.trim().toLowerCase() &&
            currentSong.artist.trim().toLowerCase() === track.artist.trim().toLowerCase()))
    );

    const isExternalActive =
      externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
    const isExternalOwningAudio = isExternalActive && audioOutputModeRef.current === 'external';

    if (isSameTrack && isExternalActive) {
      lastLocalExternalControlAtRef.current = now;
      lastPlayIntentRef.current = { playing: true, time: now };
      setIsPlaying(true);

      if (externalPlaybackStateRef.current) {
        const updatedExt: ExternalPlaybackState = {
          ...externalPlaybackStateRef.current,
          currentSecond: targetSecond,
          isPlaying: true,
          updatedAt: now,
        };
        externalPlaybackStateRef.current = updatedExt;
        setExternalSyncState(updatedExt);
      }
      if (audioOutputModeRef.current === 'lisphere') {
        lastLisphereSyncedPlayingRef.current = true;
      }

      externalSyncService.sendExternalSeek(targetSecond);
      externalSyncService.sendExternalPlay();

      if (!isExternalOwningAudio) {
        if (
          (currentSong && soundEngine.isCurrentSongLoaded(currentSong.id)) ||
          soundEngine.isCurrentSongLoaded(track.id)
        ) {
          soundEngine.seekTo(targetSecond);
          if (!soundEngine.getIsPlaying()) {
            soundEngine.resume();
          }
        } else {
          void soundEngine.playSong(currentSong || track, targetSecond);
        }
      }
    } else if (isSameTrack && currentSong && soundEngine.isCurrentSongLoaded(currentSong.id)) {
      soundEngine.seekTo(targetSecond);
      if (!isPlaying || !soundEngine.getIsPlaying()) {
        lastPlayIntentRef.current = { playing: true, time: now };
        setIsPlaying(true);
        soundEngine.resume();
      }
    } else if (isSameTrack && soundEngine.isCurrentSongLoaded(track.id)) {
      soundEngine.seekTo(targetSecond);
      if (!isPlaying || !soundEngine.getIsPlaying()) {
        lastPlayIntentRef.current = { playing: true, time: now };
        setIsPlaying(true);
        soundEngine.resume();
      }
    } else {
      void handleSelectSong(track, true, targetSecond);
    }

    const m = Math.floor(targetSecond / 60);
    const s = Math.floor(targetSecond % 60);
    const timeStr = `${m}:${s < 10 ? '0' : ''}${s}`;
    showToast(`"${track.title}" ${timeStr} anından çalınıyor.`, 3000);
  };

  useEffect(() => {
    currentUserIdRef.current = firebaseUser?.uid || authSession?.handle || 'local-user';
  }, [firebaseUser?.uid, authSession?.handle]);

  const handleStartCoListen = (user: LoungeUser, track?: Song, second?: number) => {
    const targetTrack = track || currentSong;
    const targetSecond = Math.max(
      0,
      Math.floor(second !== undefined ? second : user.currentSecond || 0)
    );
    const partnerKey = user.uid || user.id;
    const session: ActiveCoListenSession = {
      partnerId: partnerKey,
      partnerName: user.name,
      partnerAvatar: user.avatarUrl,
      startedAt: Date.now(),
    };
    activeCoListenRef.current = session;
    setActiveCoListen(session);

    if (targetTrack) {
      isApplyingRemoteCoListenRef.current = true;
      handlePlayMoment(targetTrack, targetSecond);
      setTimeout(() => {
        isApplyingRemoteCoListenRef.current = false;
      }, 250);
      realtimePresence.broadcastCoListenEvent({
        type: 'songChange',
        sessionId: `colisten_${partnerKey}`,
        senderId: currentUserIdRef.current,
        partnerId: partnerKey,
        song: targetTrack,
        second: targetSecond,
        isPlaying: true,
      });
    }

    const m = Math.floor(targetSecond / 60);
    const s = Math.floor(targetSecond % 60);
    const timeStr = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    showToast(`${user.name} ile birlikte dinleme başladı (${timeStr}).`, 3000);
  };

  const handleLeaveCoListen = () => {
    const currentSession = activeCoListenRef.current;
    if (currentSession) {
      realtimePresence.broadcastCoListenEvent({
        type: 'leave',
        sessionId: `colisten_${currentSession.partnerId}`,
        senderId: currentUserIdRef.current,
        partnerId: currentSession.partnerId,
      });
    }
    activeCoListenRef.current = null;
    setActiveCoListen(null);
    setCoListenSuggestMode(false);
    showToast('Birlikte dinleme oturumundan ayrıldın.', 2600);
  };

  const handleSuggestCoListenSong = () => {
    setSignatureSlotTarget(null);
    setCoListenSuggestMode(true);
    setShowSongPickerModal(true);
  };

  // Keep cross-device Firestore Co-Listen & Track Reaction channels aligned with auth, session, and active song
  useEffect(() => {
    realtimePresence.setCloudContext(firebaseUser?.uid || null);
  }, [firebaseUser?.uid]);

  useEffect(() => {
    realtimePresence.connectCloudCoListen(activeCoListen?.partnerId || null);
  }, [firebaseUser?.uid, activeCoListen?.partnerId]);

  useEffect(() => {
    realtimePresence.connectCloudTrackReactions(currentSong);
  }, [firebaseUser?.uid, currentSong?.id, currentSong?.artist, currentSong?.title]);

  // Subscribe to incoming real-time Co-Listen sync events
  useEffect(() => {
    const unsubscribe = realtimePresence.subscribeToCoListenEvents((ev: CoListenSyncEvent) => {
      const currentSession = activeCoListenRef.current;
      if (!currentSession) return;

      isApplyingRemoteCoListenRef.current = true;
      try {
        if (ev.type === 'leave') {
          activeCoListenRef.current = null;
          setActiveCoListen(null);
          showToast(`${currentSession.partnerName} birlikte dinleme oturumundan ayrıldı.`, 2800);
        } else if (ev.type === 'pause') {
          const isExtActive =
            externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
          const isExtOwningAudio = isExtActive && audioOutputModeRef.current === 'external';
          setIsPlaying(false);
          if (!isExtOwningAudio) {
            soundEngine.pause();
          }
          if (typeof ev.second === 'number') {
            resetPlaybackTime(Math.max(0, Math.floor(ev.second)));
          }
          if (isExtActive) {
            lastLocalExternalControlAtRef.current = Date.now();
            if (audioOutputModeRef.current === 'lisphere') {
              lastLisphereSyncedPlayingRef.current = false;
            }
            externalSyncService.sendExternalPause();
          }
        } else if (ev.type === 'play') {
          const isExtActive =
            externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
          const isExtOwningAudio = isExtActive && audioOutputModeRef.current === 'external';
          const safeSec =
            typeof ev.second === 'number' ? Math.max(0, Math.floor(ev.second)) : null;
          if (safeSec !== null) {
            resetPlaybackTime(safeSec);
            if (!isExtOwningAudio) {
              soundEngine.seek(safeSec);
            }
          }
          setIsPlaying(true);
          if (!isExtOwningAudio) {
            soundEngine.resume();
          }
          if (isExtActive) {
            lastLocalExternalControlAtRef.current = Date.now();
            if (audioOutputModeRef.current === 'lisphere') {
              lastLisphereSyncedPlayingRef.current = true;
            }
            if (safeSec !== null) {
              externalSyncService.sendExternalSeek(safeSec);
            }
            externalSyncService.sendExternalPlay();
          }
        } else if (ev.type === 'seek' && typeof ev.second === 'number') {
          const isExtActive =
            externalPlaybackActiveRef.current || externalSyncService.isExternalPlaybackActive();
          const isExtOwningAudio = isExtActive && audioOutputModeRef.current === 'external';
          const safeSec = Math.max(0, Math.floor(ev.second));
          resetPlaybackTime(safeSec);
          if (!isExtOwningAudio) {
            soundEngine.seek(safeSec);
          }
          if (isExtActive) {
            lastLocalExternalControlAtRef.current = Date.now();
            externalSyncService.sendExternalSeek(safeSec);
          }
        } else if (ev.type === 'songChange' && ev.song) {
          void latestHandlersRef.current.handleSelectSong(
            ev.song,
            ev.isPlaying !== false,
            ev.second || 0
          );
        }
      } finally {
        setTimeout(() => {
          isApplyingRemoteCoListenRef.current = false;
        }, 250);
      }
    });
    return () => unsubscribe();
  }, [showToast]);

  const profileTabUserProfile = useMemo(
    () => ({ ...currentUserProfile, friendsCount: mergedFriendsList.length }),
    [currentUserProfile, mergedFriendsList.length]
  );

  const candidateSongsForLounge = useMemo(
    () =>
      favoriteSongs.length > 0
        ? favoriteSongs
        : activeQueue.length > 0
        ? activeQueue
        : SAMPLE_SONGS,
    [favoriteSongs, activeQueue]
  );

  const allSongsForChat = useMemo(
    () => (activeQueue.length > 0 ? activeQueue : SAMPLE_SONGS),
    [activeQueue]
  );

  const isCurrentSongFavorite = useMemo(
    () =>
      Boolean(
        currentSong &&
          favoriteSongs.some(
            (s) =>
              s.id === currentSong.id ||
              (s.title.toLowerCase() === currentSong.title.toLowerCase() &&
                s.artist.toLowerCase() === currentSong.artist.toLowerCase())
          )
      ),
    [currentSong, favoriteSongs]
  );

  const getCurrentSecond = useCallback(() => Math.floor(getPlaybackTime().currentTime), []);

  const latestHandlersRef = useRef({
    currentSong,
    firebaseUser,
    handleTogglePlay,
    handleSelectSong,
    handleNextSong,
    handlePrevSong,
    handleSeekSecond,
    handleToggleFavoriteSong,
    handleSendFrequency,
    handleToggleFriend,
    handleWhisperTrack,
    handleStartCoListen,
    handleSuggestCoListenSong,
    handleLeaveCoListen,
    handlePlayPlaylist,
    handleStartPersonalRadio,
    handleStartArtistRadioByName,
    handleSendMessage,
    handleSendSongMessage,
    handlePlayMoment,
    handleAcceptFriendRequest,
    handleDeclineFriendRequest,
    handleCancelSentRequest,
    handleBlockUser,
    handleSocialGoogleSignIn,
    handleUpdateAvatar,
    handleSyncTaste,
    handleImportPlaylistUrl,
    handleDeletePlaylist,
    handleToggleFavoriteArtist,
    handleAddFavoriteArtist,
    handlePlaySongsList,
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleUpdateAccount,
    handleLoadPopularCollection,
    handleFullLogout,
    handleDeleteAccount,
  });
  latestHandlersRef.current = {
    currentSong,
    firebaseUser,
    handleTogglePlay,
    handleSelectSong,
    handleNextSong,
    handlePrevSong,
    handleSeekSecond,
    handleToggleFavoriteSong,
    handleSendFrequency,
    handleToggleFriend,
    handleWhisperTrack,
    handleStartCoListen,
    handleSuggestCoListenSong,
    handleLeaveCoListen,
    handlePlayPlaylist,
    handleStartPersonalRadio,
    handleStartArtistRadioByName,
    handleSendMessage,
    handleSendSongMessage,
    handlePlayMoment,
    handleAcceptFriendRequest,
    handleDeclineFriendRequest,
    handleCancelSentRequest,
    handleBlockUser,
    handleSocialGoogleSignIn,
    handleUpdateAvatar,
    handleSyncTaste,
    handleImportPlaylistUrl,
    handleDeletePlaylist,
    handleToggleFavoriteArtist,
    handleAddFavoriteArtist,
    handlePlaySongsList,
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleUpdateAccount,
    handleLoadPopularCollection,
    handleFullLogout,
    handleDeleteAccount,
  };

  const stableHandleOpenSettings = useCallback(() => {
    handleSelectTab('profile');
    setShouldOpenProfileSettings(true);
  }, [handleSelectTab]);
  const stableHandleOpenCuratedRooms = useCallback(() => {
    handleSelectTab('rooms');
  }, [handleSelectTab]);
  const stableHandleDeleteAccount = useCallback(
    () => latestHandlersRef.current.handleDeleteAccount(),
    []
  );
  const stableHandleTogglePlay = useCallback(
    () => latestHandlersRef.current.handleTogglePlay(),
    []
  );
  const stableHandleSelectSong = useCallback(
    (song: Song, autoPlay?: boolean, startSecond?: number) =>
      latestHandlersRef.current.handleSelectSong(song, autoPlay, startSecond),
    []
  );
  const stableHandlePlaySongAuto = useCallback(
    (song: Song) => latestHandlersRef.current.handleSelectSong(song, true),
    []
  );
  const stableHandleNextSong = useCallback(
    () => latestHandlersRef.current.handleNextSong(),
    []
  );
  const stableHandlePrevSong = useCallback(
    () => latestHandlersRef.current.handlePrevSong(),
    []
  );
  const stableHandleSeekSecond = useCallback(
    (sec: number) => latestHandlersRef.current.handleSeekSecond(sec),
    []
  );
  const stableHandleToggleFavoriteSong = useCallback(
    (song: Song) => latestHandlersRef.current.handleToggleFavoriteSong(song),
    []
  );
  const stableHandleOpenNowPlaying = useCallback(() => {
    if (latestHandlersRef.current.currentSong) setShowNowPlayingModal(true);
  }, []);
  const stableHandleOpenNowPlayingDirect = useCallback(() => {
    setShowNowPlayingModal(true);
  }, []);
  const stableHandleOpenSongPicker = useCallback(() => {
    setSignatureSlotTarget(null);
    setCoListenSuggestMode(false);
    setShowSongPickerModal(true);
  }, []);
  const stableHandleOpenInstallModal = useCallback(() => setShowInstallModal(true), []);
  const stableHandleOpenRoomListeners = useCallback(() => {
    if (latestHandlersRef.current.currentSong) setShowRoomListenersModal(true);
  }, []);
  const stableHandleSelectDrawerUser = useCallback(
    (user: LoungeUser) => setSelectedDrawerUser(user),
    []
  );
  const stableHandleDirectChat = useCallback(
    (user: LoungeUser, text?: string) =>
      latestHandlersRef.current.handleSendFrequency(user, text),
    []
  );
  const stableHandleToggleFriend = useCallback(
    (user: LoungeUser) => latestHandlersRef.current.handleToggleFriend(user),
    []
  );
  const stableHandleShowToast = useCallback(
    (msg: string) => showToast(msg, 2500),
    [showToast]
  );
  const stableHandleShowToastLong = useCallback(
    (msg: string) => showToast(msg, 3200),
    [showToast]
  );
  const stableHandleUpdateCityWithMapToast = useCallback(
    (city: string) => {
      const updated = setManualLocation(city);
      setUserCity(updated.fullLocation);
      showToast(
        `Konum ve Yoğunluk Haritası "${updated.fullLocation}" olarak güncellendi`,
        3000
      );
    },
    [showToast]
  );
  const stableHandleUpdateProfileCity = useCallback((city: string) => {
    setUserCity(city);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEYS.CITY, city);
      } catch {
        // ignore
      }
    }
  }, []);
  const stableHandleUpdateProfileBio = useCallback((bio: string) => {
    setUserBio(bio);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEYS.BIO, bio);
      } catch {
        // ignore
      }
    }
  }, []);
  const stableHandleWhisperTrack = useCallback(
    (user: LoungeUser, track: Song, note?: string) =>
      latestHandlersRef.current.handleWhisperTrack(user, track, note),
    []
  );
  const stableHandleStartCoListen = useCallback(
    (user: LoungeUser, track?: Song, second?: number) =>
      latestHandlersRef.current.handleStartCoListen(user, track, second),
    []
  );
  const stableHandleSuggestCoListenSong = useCallback(
    () => latestHandlersRef.current.handleSuggestCoListenSong(),
    []
  );
  const stableHandleLeaveCoListen = useCallback(
    () => latestHandlersRef.current.handleLeaveCoListen(),
    []
  );
  const stableHandleSelectRoom = useCallback(
    (song: Song) => {
      void latestHandlersRef.current.handleSelectSong(song);
      handleSelectTab('lounge');
    },
    [handleSelectTab]
  );
  const stableHandlePlayPlaylistAndLounge = useCallback(
    (pl: UserPlaylist) => {
      void latestHandlersRef.current.handlePlayPlaylist(pl);
      handleSelectTab('lounge');
    },
    [handleSelectTab]
  );
  const stableHandleStartPersonalRadioAndLounge = useCallback(() => {
    void latestHandlersRef.current.handleStartPersonalRadio();
    handleSelectTab('lounge');
  }, [handleSelectTab]);
  const stableHandleStartArtistRadioAndLounge = useCallback(
    async (artistName: string) => {
      await latestHandlersRef.current.handleStartArtistRadioByName(artistName);
      handleSelectTab('lounge');
    },
    [handleSelectTab]
  );
  const stableHandleSeekAndLounge = useCallback(
    (sec: number) => {
      latestHandlersRef.current.handleSeekSecond(sec);
      handleSelectTab('lounge');
    },
    [handleSelectTab]
  );
  const stableHandleSelectConversation = useCallback((conv: LoungeConversation) => {
    setActiveChatUser(conv.user);
    if (!conv.isCloudConversation && conv.unreadCount > 0) {
      setConversations((prev) =>
        prev.map((c) => (c.matchId === conv.matchId ? { ...c, unreadCount: 0 } : c))
      );
    }
    const fbUser = latestHandlersRef.current.firebaseUser;
    if (
      conv.isCloudConversation &&
      conv.unreadCount > 0 &&
      conv.cloudPairId &&
      conv.cloudUidA &&
      fbUser
    ) {
      void markCloudConversationRead(conv.cloudPairId, conv.cloudUidA, fbUser.uid).catch(
        () => {}
      );
    }
  }, []);
  const stableHandleBackToChatList = useCallback(() => setActiveChatUser(null), []);
  const stableHandleSendMessage = useCallback(
    (matchId: string, text: string, isIcebreaker?: boolean) =>
      latestHandlersRef.current.handleSendMessage(matchId, text, isIcebreaker),
    []
  );
  const stableHandleSendSongMessage = useCallback(
    (matchId: string, song: Song, note?: string, timestampSec?: number) =>
      latestHandlersRef.current.handleSendSongMessage(matchId, song, note, timestampSec),
    []
  );
  const stableHandlePlayMoment = useCallback(
    (track: Song, second: number) => latestHandlersRef.current.handlePlayMoment(track, second),
    []
  );
  const stableHandleAcceptFriendRequest = useCallback(
    (reqId: string) => latestHandlersRef.current.handleAcceptFriendRequest(reqId),
    []
  );
  const stableHandleDeclineFriendRequest = useCallback(
    (reqId: string) => latestHandlersRef.current.handleDeclineFriendRequest(reqId),
    []
  );
  const stableHandleCancelSentRequest = useCallback(
    (userId: string) => latestHandlersRef.current.handleCancelSentRequest(userId),
    []
  );
  const stableHandleBlockUser = useCallback(
    (targetUser: LoungeUser) => latestHandlersRef.current.handleBlockUser(targetUser),
    []
  );
  const stableHandleSocialGoogleSignIn = useCallback(
    () => latestHandlersRef.current.handleSocialGoogleSignIn(),
    []
  );
  const stableHandleNoopIntent = useCallback(() => {}, []);
  const stableHandleStartChatWithFriend = useCallback(
    (friend: LoungeUser) => {
      setActiveChatUser(friend);
      handleSelectTab('chat');
    },
    [handleSelectTab]
  );
  const stableHandleUpdateAvatar = useCallback(
    (url: string | null) => latestHandlersRef.current.handleUpdateAvatar(url),
    []
  );
  const stableHandlePlayPlaylist = useCallback(
    (pl: UserPlaylist, shuffle?: boolean) =>
      latestHandlersRef.current.handlePlayPlaylist(pl, shuffle),
    []
  );
  const stableHandleStartPersonalRadio = useCallback(
    () => latestHandlersRef.current.handleStartPersonalRadio(),
    []
  );
  const stableHandleSyncTaste = useCallback(
    () => latestHandlersRef.current.handleSyncTaste(),
    []
  );
  const stableHandleImportPlaylistUrl = useCallback(
    (urlOrId: string) => latestHandlersRef.current.handleImportPlaylistUrl(urlOrId),
    []
  );
  const stableHandleDeletePlaylist = useCallback(
    (playlistId: string) => latestHandlersRef.current.handleDeletePlaylist(playlistId),
    []
  );
  const stableHandleToggleFavoriteArtist = useCallback(
    (artistName: string) => latestHandlersRef.current.handleToggleFavoriteArtist(artistName),
    []
  );
  const stableHandleAddFavoriteArtist = useCallback(
    (artistName: string) => latestHandlersRef.current.handleAddFavoriteArtist(artistName),
    []
  );
  const stableHandlePlaySongsList = useCallback(
    (songs: Song[], shuffle?: boolean) =>
      latestHandlersRef.current.handlePlaySongsList(songs, shuffle),
    []
  );
  const stableHandleStartArtistRadioByName = useCallback(
    (artistName: string) => latestHandlersRef.current.handleStartArtistRadioByName(artistName),
    []
  );
  const stableHandleGoogleSignIn = useCallback(
    () => latestHandlersRef.current.handleGoogleSignIn(),
    []
  );
  const stableHandleGoogleSignOut = useCallback(
    () => latestHandlersRef.current.handleGoogleSignOut(),
    []
  );
  const stableHandleUpdateAccount = useCallback(
    (acc: { email: string; handle: string; name: string }) =>
      latestHandlersRef.current.handleUpdateAccount(acc),
    []
  );
  const stableHandleClearSyncError = useCallback(
    () => setSyncDiagnosticError(null),
    [setSyncDiagnosticError]
  );
  const stableHandleLoadPopularCollection = useCallback(
    () => latestHandlersRef.current.handleLoadPopularCollection(),
    []
  );
  const stableHandleFullLogout = useCallback(
    () => latestHandlersRef.current.handleFullLogout(),
    []
  );
  const stableHandleConsumeOpenSettings = useCallback(
    () => setShouldOpenProfileSettings(false),
    []
  );
  const stableHandlePickSongForSignatureSlot = useCallback((slotIdx: number) => {
    setSignatureSlotTarget(slotIdx);
    setShowSongPickerModal(true);
  }, []);

  if (!authSession) {
    return (
      <AuthScreen
        onAuthSuccess={handleAuthSuccess}
        onGoogleContinue={handleAuthGoogleContinue}
        isGoogleLoading={isGoogleLoading}
      />
    );
  }

  const isOverlayOpen = Boolean(
    showNowPlayingModal ||
      showSongPickerModal ||
      showInstallModal ||
      selectedDrawerUser ||
      showRoomListenersModal ||
      (activeTab === 'chat' && activeChatUser)
  );

  return (
    <>
      <div className="min-h-screen bg-[#08080A] text-[#FFFFFF] flex flex-col font-sans selection:bg-white/20 selection:text-white relative overflow-x-clip">
        <AmbientBackdrop
          coverUrl={currentSong?.coverUrl}
          songId={currentSong?.id}
          extractedColor={effectivePalette.hex}
          tonalPrimaryRgb={effectivePalette.tonalPrimaryRgb}
          tonalSecondaryRgb={effectivePalette.tonalSecondaryRgb}
          dynamicToneEnabled={dynamicToneEnabled}
        />

        <DesktopSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenSettings={stableHandleOpenSettings}
          onOpenInstallModal={stableHandleOpenInstallModal}
          unreadCount={totalUnread}
          userProfile={currentUserProfile}
        />

        <div className="w-full flex-1 flex flex-col lg:pl-[244px] bg-[#08080A]/10 relative z-10 transition-colors duration-300">
          <TopHeader
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenSongPicker={stableHandleOpenSongPicker}
            onOpenSettings={stableHandleOpenSettings}
          />

          <main className="flex-1 flex flex-col transition-colors duration-200 pb-36 lg:pb-28">
            {deepLinkInvite &&
              (() => {
                const mins = Math.floor(deepLinkInvite.second / 60);
                const secs = Math.floor(deepLinkInvite.second % 60);
                const formattedSec = `${mins.toString().padStart(2, '0')}:${secs
                  .toString()
                  .padStart(2, '0')}`;
                return (
                  <div className="px-4 sm:px-6 lg:px-8 pt-3 max-w-xl lg:max-w-6xl mx-auto w-full">
                    <div className="px-4 py-3 rounded-2xl ls-vinyl-glass flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1 text-xs text-[#FFFFFF]">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold">
                            {deepLinkInvite.song.artist} — {deepLinkInvite.song.title}{' '}
                            <span className="font-mono tabular-nums font-semibold text-white/85">
                              @{formattedSec}
                            </span>
                          </div>
                          {deepLinkInvite.note ? (
                            <div className="text-[11px] italic text-[#9898A3] truncate mt-0.5">
                              “{deepLinkInvite.note}”
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#9898A3] truncate mt-0.5">
                              Paylaşılan <span className="font-mono">{formattedSec}</span> anına davet edildin
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={acceptDeepLinkInvite}
                          className="m3-tonal-cta px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm flex items-center gap-1.5 active:scale-[0.97] transition cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.85} />
                          <span className="font-mono tabular-nums">{formattedSec}'den Dinle</span>
                        </button>
                        <button
                          type="button"
                          onClick={dismissDeepLinkInvite}
                          className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-[#9898A3] hover:text-[#FFFFFF] flex items-center justify-center transition cursor-pointer"
                          aria-label="Daveti kapat"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

            <div className={activeTab === 'lounge' ? 'flex-1 flex flex-col ls-tab-enter' : 'hidden'}>
              <LiveLoungeTab
                currentSong={currentSong}
                users={activeSongListeners}
                nearbyFrequencyUsers={combinedLoungeUsers}
                userProfile={profileTabUserProfile}
                cloudUid={firebaseUser?.uid || null}
                blockedUserIds={blockedUserIds}
                onOpenCuratedRooms={stableHandleOpenCuratedRooms}
                activePlatform={activePlatform}
                privacyMode={privacyMode}
                onChangePrivacyMode={setPrivacyMode}
                onChangePlatform={setActivePlatform}
                onSelectUser={stableHandleSelectDrawerUser}
                onDirectChat={stableHandleDirectChat}
                onSeekSecond={stableHandleSeekSecond}
                onOpenSongPicker={stableHandleOpenSongPicker}
                onToggleFriend={stableHandleToggleFriend}
                onOpenNowPlaying={stableHandleOpenNowPlaying}
                onOpenRoomListeners={stableHandleOpenRoomListeners}
                isPlaying={isPlaying}
                onTogglePlay={stableHandleTogglePlay}
                onSelectSong={stableHandleSelectSong}
                onNextSong={stableHandleNextSong}
                onPrevSong={stableHandlePrevSong}
                isFavorite={isCurrentSongFavorite}
                onToggleFavorite={stableHandleToggleFavoriteSong}
                onShowToast={stableHandleShowToast}
                autoRadioEnabled={autoRadioEnabled}
                onToggleAutoRadio={setAutoRadioEnabled}
                nextRadioSong={nextRadioSong}
                userCity={userCity}
                onUpdateCity={stableHandleUpdateCityWithMapToast}
                candidateSongs={candidateSongsForLounge}
                onWhisperTrack={stableHandleWhisperTrack}
                themeMode={effectiveTheme}
                activeCoListen={activeCoListen}
                onStartCoListen={stableHandleStartCoListen}
                onSuggestCoListenSong={stableHandleSuggestCoListenSong}
                onLeaveCoListen={stableHandleLeaveCoListen}
                externalSyncSource={externalSyncSource}
                externalSyncState={externalSyncState}
                audioOutputMode={audioOutputMode}
                onPullAudioToLisphere={stableHandlePullAudioToLisphere}
                onReleaseAudioToExternal={stableHandleReleaseAudioToExternal}
                onReleaseExternalSync={stableHandleReleaseExternalSync}
                onDailyDropSaved={handleDailyDropSaved}
                activeCuratedRoom={
                  activeCuratedRoomId
                    ? CURATED_FREQUENCY_ROOMS.find((r) => r.id === activeCuratedRoomId) || null
                    : null
                }
                onSyncCuratedRoom={handleSyncActiveCuratedRoom}
                onLeaveCuratedRoom={handleLeaveCuratedRoom}
              />
            </div>

            {visitedTabs.has('rooms') && (
              <div className={activeTab === 'rooms' ? 'flex-1 flex flex-col ls-tab-enter' : 'hidden'}>
                <Suspense fallback={<TabLoadingFallback />}>
                  <RoomsTab
                    currentSong={currentSong}
                    onSelectRoom={stableHandleSelectRoom}
                    onJoinCuratedRoom={handleJoinCuratedRoom}
                    activeCuratedRoomId={activeCuratedRoomId}
                    syncedPlaylists={syncedPlaylists}
                    onPlayPlaylist={stableHandlePlayPlaylistAndLounge}
                    onStartPersonalRadio={stableHandleStartPersonalRadioAndLounge}
                    favoriteArtists={favoriteArtists}
                    favoriteSongs={favoriteSongs}
                    personalTaste={personalTaste}
                    onStartArtistRadio={stableHandleStartArtistRadioAndLounge}
                    users={combinedLoungeUsers}
                    onSelectUser={stableHandleSelectDrawerUser}
                    onDirectChat={stableHandleDirectChat}
                    onSeekSecond={stableHandleSeekAndLounge}
                    userCity={userCity}
                    onUpdateCity={stableHandleUpdateCityWithMapToast}
                    themeMode={effectiveTheme}
                    cloudUid={firebaseUser?.uid || null}
                    userProfile={profileTabUserProfile}
                    blockedUserIds={blockedUserIds}
                    dailyDropsVersion={dailyDropsVersion}
                    onPlayDailyDrop={handlePlayDailyDrop}
                    onGoToStage={handleGoToStage}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('chat') && (
              <div className={activeTab === 'chat' ? 'flex-1 flex flex-col ls-tab-enter' : 'hidden'}>
                <Suspense fallback={<TabLoadingFallback />}>
                  <ChatTab
                    conversations={mergedConversations}
                    activeChatUser={activeChatUser}
                    onSelectConversation={stableHandleSelectConversation}
                    onBackToList={stableHandleBackToChatList}
                    onSendMessage={stableHandleSendMessage}
                    onSendSongMessage={stableHandleSendSongMessage}
                    onPlayMoment={stableHandlePlayMoment}
                    onPlaySong={stableHandlePlaySongAuto}
                    onStartChatWithUser={stableHandleDirectChat}
                    onOpenUserProfile={stableHandleSelectDrawerUser}
                    recentListeners={combinedLoungeUsers}
                    discoverableCloudUsers={discoverableCloudUsers}
                    friendsList={mergedFriendsList}
                    incomingRequests={mergedIncomingRequests}
                    outgoingRequests={outgoingRequestsForChat}
                    onToggleFriend={stableHandleToggleFriend}
                    onAcceptFriendRequest={stableHandleAcceptFriendRequest}
                    onDeclineFriendRequest={stableHandleDeclineFriendRequest}
                    onCancelSentRequest={stableHandleCancelSentRequest}
                    onBlockUser={stableHandleBlockUser}
                    onShowToast={stableHandleShowToastLong}
                    activeCoListen={activeCoListen}
                    onStartCoListen={stableHandleStartCoListen}
                    onSuggestCoListenSong={stableHandleSuggestCoListenSong}
                    onLeaveCoListen={stableHandleLeaveCoListen}
                    isCloudAuthenticated={Boolean(firebaseUser)}
                    isAuthLoading={isGoogleLoading}
                    onGoogleSignIn={stableHandleSocialGoogleSignIn}
                    currentSong={currentSong}
                    getCurrentSecond={getCurrentSecond}
                    allSongs={allSongsForChat}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('profile') && (
              <div className={activeTab === 'profile' ? 'flex-1 flex flex-col ls-tab-enter' : 'hidden'}>
                <Suspense fallback={<TabLoadingFallback />}>
                  <ProfileTab
                    userProfile={profileTabUserProfile}
                    friendsList={mergedFriendsList}
                    friendRequests={mergedIncomingRequests}
                    pendingSentUsers={mergedOutgoingRequestUsers}
                    onAcceptFriendRequest={stableHandleAcceptFriendRequest}
                    onDeclineFriendRequest={stableHandleDeclineFriendRequest}
                    onCancelSentRequest={stableHandleCancelSentRequest}
                    onUpdateIntent={stableHandleNoopIntent}
                    onUpdatePrivacyMode={setPrivacyMode}
                    onOpenSongPicker={stableHandleOpenSongPicker}
                    onToggleFriend={stableHandleToggleFriend}
                    onStartChatWithFriend={stableHandleStartChatWithFriend}
                    appVersion={pwa.appVersion}
                    isCheckingUpdates={pwa.isChecking}
                    onCheckForUpdates={pwa.checkForUpdates}
                    onUpdateAvatar={stableHandleUpdateAvatar}
                    syncedPlaylists={syncedPlaylists}
                    onPlayPlaylist={stableHandlePlayPlaylist}
                    onStartPersonalRadio={stableHandleStartPersonalRadio}
                    onSyncTaste={stableHandleSyncTaste}
                    onImportPlaylist={stableHandleImportPlaylistUrl}
                    onDeletePlaylist={stableHandleDeletePlaylist}
                    favoriteSongs={favoriteSongs}
                    onToggleFavoriteSong={stableHandleToggleFavoriteSong}
                    favoriteArtists={favoriteArtists}
                    subscribedChannels={subscribedChannels}
                    onToggleFavoriteArtist={stableHandleToggleFavoriteArtist}
                    onAddFavoriteArtist={stableHandleAddFavoriteArtist}
                    onPlaySong={stableHandlePlaySongAuto}
                    onPlaySongsList={stableHandlePlaySongsList}
                    onStartArtistRadio={stableHandleStartArtistRadioByName}
                    isGoogleAuthenticated={isGoogleAuthenticated}
                    hasActiveYouTubeToken={hasActiveYouTubeToken}
                    isGoogleLoading={isGoogleLoading}
                    onGoogleSignIn={stableHandleGoogleSignIn}
                    onGoogleSignOut={stableHandleGoogleSignOut}
                    googleUser={googleUser}
                    onUpdateAccount={stableHandleUpdateAccount}
                    onUpdateBio={stableHandleUpdateProfileBio}
                    onUpdateCity={stableHandleUpdateProfileCity}
                    syncDiagnosticError={syncDiagnosticError}
                    onClearSyncError={stableHandleClearSyncError}
                    themeMode={effectiveTheme}
                    dynamicToneEnabled={dynamicToneEnabled}
                    onToggleDynamicTone={handleToggleDynamicTone}
                    onLoadPopularCollection={stableHandleLoadPopularCollection}
                    onLogout={stableHandleFullLogout}
                    blockedUserIds={blockedUserIds}
                    onUnblockUser={handleUnblockUser}
                    onDeleteAccount={stableHandleDeleteAccount}
                    shouldOpenSettings={shouldOpenProfileSettings}
                    onConsumeOpenSettings={stableHandleConsumeOpenSettings}
                    onPickSongForSignatureSlot={stableHandlePickSongForSignatureSlot}
                    signatureVitrinVersion={signatureVitrinVersion}
                    onOpenInstallModal={stableHandleOpenInstallModal}
                  />
                </Suspense>
              </div>
            )}
          </main>

          {pwa.isUpdateAvailable && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 ls-vinyl-glass text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-3 max-w-sm w-11/12">
              <RefreshCw className="w-4 h-4 text-white shrink-0" />
              <div className="text-xs flex-1 min-w-0 truncate">Yeni sürüm hazır.</div>
              <button
                onClick={pwa.applyUpdate}
                className="m3-tonal-cta px-3.5 py-1 rounded-full font-semibold text-xs shrink-0 cursor-pointer"
              >
                Yenile
              </button>
            </div>
          )}

          <HighCompatibilityToastBanner
            currentSong={currentSong}
            loungeUsers={loungeUsers}
            isSuppressedByOverlay={isOverlayOpen}
            onSelectUser={stableHandleSelectDrawerUser}
            onSendFrequency={stableHandleDirectChat}
          />

          {toastMessage && (
            <div className="fixed top-16 lg:top-5 left-1/2 -translate-x-1/2 z-[130] pointer-events-none ls-vinyl-glass text-[#FFFFFF] px-4 py-2 rounded-full shadow-2xl text-xs font-medium flex items-center gap-2 ls-toast-enter max-w-[90vw]">
              <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
              <span className="truncate">{toastMessage}</span>
            </div>
          )}

          {silentSyncNotice && !toastMessage && (
            <div className="fixed top-16 lg:bottom-28 lg:top-auto right-4 z-[130] pointer-events-none ls-vinyl-glass border-emerald-400/25 text-emerald-400 px-3.5 py-2 rounded-full shadow-xl text-xs font-semibold flex items-center gap-2 ls-toast-enter">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>{silentSyncNotice}</span>
            </div>
          )}

          <BottomNav
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            unreadCount={totalUnread}
            currentSong={currentSong}
            isPlaying={isPlaying}
            isAudioLoading={isAudioLoading}
            onTogglePlay={stableHandleTogglePlay}
            onPrevSong={stableHandlePrevSong}
            onNextSong={stableHandleNextSong}
            onOpenNowPlaying={stableHandleOpenNowPlayingDirect}
            onSeekSecond={stableHandleSeekSecond}
          />

          <DesktopPlayerBar
            currentSong={currentSong}
            isPlaying={isPlaying}
            isAudioLoading={isAudioLoading}
            isFavorite={isCurrentSongFavorite}
            externalSyncSource={externalSyncSource}
            externalSyncState={externalSyncState}
            audioOutputMode={audioOutputMode}
            onOpenRoomListeners={stableHandleOpenRoomListeners}
            onPullAudioToLisphere={stableHandlePullAudioToLisphere}
            onReleaseAudioToExternal={stableHandleReleaseAudioToExternal}
            onTogglePlay={stableHandleTogglePlay}
            onNextSong={stableHandleNextSong}
            onPrevSong={stableHandlePrevSong}
            onSeekSecond={stableHandleSeekSecond}
            onToggleFavorite={stableHandleToggleFavoriteSong}
            onOpenNowPlaying={stableHandleOpenNowPlaying}
          />
        </div>
      </div>

      <Suspense fallback={null}>
        {resolvedDrawerUser && (
          <MiniProfileDrawer
            user={resolvedDrawerUser}
            song={currentSong}
            cloudUid={firebaseUser?.uid || null}
            onClose={() => setSelectedDrawerUser(null)}
            onSendFrequency={handleSendFrequency}
            onToggleFriend={handleToggleFriend}
            onBlockUser={handleBlockUser}
            onShowToast={stableHandleShowToastLong}
            themeMode={effectiveTheme}
            onAcceptIncomingRequest={(user) => {
              const targetUid = user.uid || user.id;
              const matchingReq = cloudIncomingRequests.find((r) => r.fromUid === targetUid);
              if (matchingReq) {
                void handleAcceptFriendRequest(matchingReq.pairId);
              } else {
                const localReq = friendRequests.find((r) => r.fromUser.id === user.id);
                if (localReq) {
                  void handleAcceptFriendRequest(localReq.id);
                }
              }
            }}
          />
        )}

        {showSongPickerModal && (
          <SongPickerModal
            isOpen={showSongPickerModal}
            onClose={() => {
              setShowSongPickerModal(false);
              setSignatureSlotTarget(null);
              setCoListenSuggestMode(false);
            }}
            currentSong={currentSong}
            customTitle={
              signatureSlotTarget !== null
                ? `İmza #${signatureSlotTarget + 1} İçin Parça Seç`
                : coListenSuggestMode && activeCoListen
                ? `${activeCoListen.partnerName} İçin Şarkı Öner`
                : undefined
            }
            customSubtitle={
              signatureSlotTarget !== null
                ? 'Profil vitrininde sergilenecek parçayı ara veya link yapıştır'
                : coListenSuggestMode && activeCoListen
                ? 'Seçtiğin parça ortak oturumda anında senkronize çalar'
                : undefined
            }
            onSelectSong={(song) => {
              if (signatureSlotTarget !== null) {
                const targetIdx = signatureSlotTarget;
                const arr = safeLocalStorageGet<(Song | null)[]>(
                  'lisphere_custom_top4_vitrin',
                  [null, null, null, null]
                );
                const nextArr =
                  Array.isArray(arr) && arr.length === 4 ? [...arr] : [null, null, null, null];
                nextArr[targetIdx] = song;
                safeLocalStorageSet('lisphere_custom_top4_vitrin', nextArr);
                setSignatureVitrinVersion((v) => v + 1);
                setSignatureSlotTarget(null);
                showToast(`"${song.title}" #${targetIdx + 1} imza vitrinine eklendi.`, 2800);
              } else if (coListenSuggestMode && activeCoListen) {
                setCoListenSuggestMode(false);
                void handleSelectSong(song, true, 0);
                const partnerConv = mergedConversations.find(
                  (c) => c.user.id === activeCoListen.partnerId
                );
                if (partnerConv) {
                  void handleSendSongMessage(
                    partnerConv.matchId,
                    song,
                    'Birlikte dinleme sıramıza bu parçayı ekledim',
                    0
                  );
                }
                showToast(
                  `${activeCoListen.partnerName} ile "${song.title}" senkron çalınıyor.`,
                  3000
                );
              } else {
                void handleSelectSong(song);
              }
            }}
            themeMode={effectiveTheme}
          />
        )}

        {showInstallModal && (
          <InstallAppModal
            isOpen={showInstallModal}
            onClose={() => setShowInstallModal(false)}
            deferredPrompt={deferredPrompt}
            onInstallSuccess={() => {
              showToast('Lisphere ana ekranınıza kuruldu.', 3000);
            }}
            onCheckForUpdates={pwa.checkForUpdates}
            isCheckingUpdates={pwa.isChecking}
          />
        )}

        {currentSong && showNowPlayingModal && (
          <NowPlayingModal
            isOpen={showNowPlayingModal}
            onClose={() => setShowNowPlayingModal(false)}
            song={currentSong}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeekSecond}
            onNextSong={handleNextSong}
            onPrevSong={handlePrevSong}
            onSelectSong={handleSelectSong}
            allSongs={activeQueue.length > 0 ? activeQueue : [currentSong]}
            onStartRadioStation={handleStartRadioStation}
            onOpenSongPicker={() => {
              setShowNowPlayingModal(false);
              setSignatureSlotTarget(null);
              setCoListenSuggestMode(false);
              setShowSongPickerModal(true);
            }}
            activePlatform={activePlatform}
            onShowToast={(msg) => showToast(msg, 3000)}
            onOpenRoomListeners={() => {
              setShowRoomListenersModal(true);
            }}
            listeners={activeSongListeners}
            onSelectUser={(user) => {
              setSelectedDrawerUser(user);
            }}
            onStartChatWithUser={(user) => {
              setActiveChatUser(user);
              handleSelectTab('chat');
              setShowNowPlayingModal(false);
            }}
            onStartCoListen={(user) => {
              handleStartCoListen(user, currentSong, user.currentSecond);
            }}
            isFavorite={isCurrentSongFavorite}
            onToggleFavorite={handleToggleFavoriteSong}
            isAudioLoading={isAudioLoading}
            isShuffle={isShuffleEnabled}
            onToggleShuffle={handleToggleShuffle}
            repeatMode={repeatMode}
            onCycleRepeatMode={handleCycleRepeatMode}
          />
        )}

        {currentSong && showRoomListenersModal && (
          <LiveRoomListenersModal
            isOpen={showRoomListenersModal}
            onClose={() => setShowRoomListenersModal(false)}
            song={currentSong}
            listeners={activeSongListeners}
            onSelectUser={(user) => {
              setSelectedDrawerUser(user);
              setShowRoomListenersModal(false);
            }}
            onStartChatWithUser={(user) => {
              setActiveChatUser(user);
              handleSelectTab('chat');
              setShowRoomListenersModal(false);
            }}
            onStartCoListen={(user) => {
              handleStartCoListen(user, currentSong, user.currentSecond);
            }}
            onToggleFriend={handleToggleFriend}
            activePlatform={activePlatform}
            themeMode={effectiveTheme}
          />
        )}

        {showOnboardingModal && (
          <OnboardingModal
            isOpen={showOnboardingModal}
            initialName={authSession?.name}
            onComplete={handleOnboardingComplete}
            onSkipAsGuest={handleOnboardingSkip}
          />
        )}
      </Suspense>
    </>
  );
}
