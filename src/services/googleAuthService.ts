import {
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { auth } from '../firebase';
import { UserPlaylist, Song, SubscribedChannelDetail } from '../types';
import { isMusicArtistOrChannel, cleanNonMusicArtists } from './artistFilterService';
import { compactPlaylist, compactSong, safeLocalStorageSet } from './storageService';

export function mapFirebaseEmailAuthError(code?: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş Yap sekmesini kullanabilirsin.';
    case 'auth/invalid-email':
      return 'Lütfen geçerli bir e-posta adresi gir.';
    case 'auth/weak-password':
      return 'Şifren en az 6 karakter uzunluğunda ve daha güçlü olmalı.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'E-posta adresi veya şifre hatalı. Kontrol edip tekrar dene.';
    case 'auth/too-many-requests':
      return 'Çok fazla başarısız deneme yapıldı. Lütfen biraz bekleyip tekrar dene.';
    case 'auth/user-disabled':
      return 'Bu hesap devre dışı bırakılmış.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'E-posta/şifre girişi henüz sunucuda etkinleştirilmedi. Bulut hesabı için Google ile Devam Et seçeneğini kullanabilirsin.';
    case 'auth/network-request-failed':
      return 'Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene.';
    default:
      return 'Oturum işlemi tamamlanamadı. Lütfen tekrar dene veya Google ile devam et.';
  }
}

export interface EmailAuthResult {
  user: User | null;
  emailVerificationSent?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export async function signUpWithEmailPassword(
  displayName: string,
  email: string,
  password: string
): Promise<EmailAuthResult> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const cleanName = displayName.trim().slice(0, 60);
    if (cleanName) {
      try {
        await updateProfile(cred.user, { displayName: cleanName });
      } catch {
        // Non-fatal if profile displayName update fails
      }
    }
    let emailVerificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      emailVerificationSent = true;
    } catch {
      // Non-fatal if verification email throttled
    }
    return { user: cred.user, emailVerificationSent };
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : undefined;
    return {
      user: null,
      errorCode: code,
      errorMessage: mapFirebaseEmailAuthError(code),
    };
  }
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<EmailAuthResult> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    return { user: cred.user };
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : undefined;
    return {
      user: null,
      errorCode: code,
      errorMessage: mapFirebaseEmailAuthError(code),
    };
  }
}

export async function sendEmailPasswordReset(
  email: string
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, message: 'Şifre sıfırlama bağlantısı için önce e-posta adresini yaz.' };
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
    return {
      ok: true,
      message: 'Şifre sıfırlama bağlantısı e-posta adresine gönderildi.',
    };
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : undefined;
    return { ok: false, message: mapFirebaseEmailAuthError(code) };
  }
}

export async function resendCurrentUserEmailVerification(): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Aktif bulut oturumu bulunamadı.' };
  }
  if (user.emailVerified) {
    return { ok: true, message: 'E-posta adresin zaten doğrulanmış.' };
  }
  try {
    await sendEmailVerification(user);
    return { ok: true, message: 'Doğrulama bağlantısı e-posta adresine gönderildi.' };
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : undefined;
    return { ok: false, message: mapFirebaseEmailAuthError(code) };
  }
}

export { auth };

export const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({
  prompt: 'consent select_account',
});

// In-memory token cache (Do NOT store in localStorage per security requirements)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (onAuthSuccess) {
        onAuthSuccess(user, cachedAccessToken);
      }
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      if (onAuthFailure) {
        onAuthFailure();
      }
    }
  });
};

export interface GoogleAuthResult {
  user: User | null;
  accessToken: string;
  errorCode?: string;
  userFacingError?: string;
}

/**
 * Translates Firebase Auth and Google YouTube Data API v3 errors into clear, actionable Turkish explanations for the user.
 */
export function formatGoogleApiErrorForUser(
  contextLabel: string,
  status?: number,
  errorPayload?: any,
  rawError?: any
): string {
  const apiReason =
    errorPayload?.error?.errors?.[0]?.reason ||
    errorPayload?.error?.status ||
    rawError?.code ||
    '';
  const apiMessage =
    errorPayload?.error?.message ||
    rawError?.message ||
    'Bilinmeyen bağlantı hatası';

  if (rawError?.code === 'auth/popup-closed-by-user' || rawError?.code === 'auth/cancelled-popup-request') {
    return `${contextLabel}: Google oturum penceresi işlem tamamlanmadan kapatıldı. Eğer "Hata 403: access_denied" gördüyseniz Google Cloud Audience sayfasından e-postanızı Test Kullanıcısı olarak ekleyin veya uygulamayı yayınlayın.`;
  }
  if (rawError?.code === 'auth/popup-blocked') {
    return `${contextLabel}: Tarayıcınız açılır pencereyi (popup) engelledi. Lütfen adres çubuğundan açılır pencerelere izin verin.`;
  }
  if (rawError?.code === 'auth/unauthorized-domain') {
    return `${contextLabel}: Bu alan adı Firebase Authentication yetkili alan adları listesinde bulunmuyor.`;
  }

  if (status === 401 || apiReason === 'authError' || apiReason === 'invalidCredentials') {
    return `${contextLabel} (HTTP 401): Oturum anahtarınızın (Access Token) süresi dolmuş veya geçersiz. Lütfen "Google OAuth ile Çek" butonuna tıklayarak yeniden giriş yapın.`;
  }

  if (status === 403) {
    if (
      apiReason === 'accessNotConfigured' ||
      apiReason === 'SERVICE_DISABLED' ||
      apiMessage.includes('YouTube Data API v3 has not been used') ||
      apiMessage.includes('blocked')
    ) {
      return `${contextLabel} (HTTP 403 - API Devre Dışı): Google Cloud projenizde "YouTube Data API v3" henüz etkinleştirilmemiş. Google Cloud Console'da tek tıkla "ETKİNLEŞTİR" butonuna basarak aktifleştirebilir veya hemen aşağıdaki çalma listesi linki kutusundan listelerinizi anında aktarabilirsiniz.`;
    }
    if (apiReason === 'insufficientPermissions' || apiReason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') {
      return `${contextLabel} (HTTP 403 - Eksik İzin): Google girişinde YouTube okuma izni (youtube.readonly) onaylanmadı. Lütfen yeniden giriş yapıp izin kutucuğunu işaretleyin.`;
    }
    if (apiReason === 'quotaExceeded' || apiReason === 'dailyLimitExceeded') {
      return `${contextLabel} (HTTP 403 - Kota Sınırı): Günlük YouTube Data API kotası doldu. Direkt çalma listesi linki kutusunu kullanarak kotadan bağımsız aktarabilirsiniz.`;
    }
    if (apiReason === 'subscriptionForbidden' || apiReason === 'playlistOperationUnsupported') {
      return `${contextLabel} (HTTP 403 - Gizlilik Kısıtlaması): YouTube Music hesabınızın abonelikleri veya beğenilenler listesi gizli olarak ayarlanmış.`;
    }
    return `${contextLabel} (HTTP 403): Erişim reddedildi (${apiReason || apiMessage}).`;
  }

  if (status === 404 || apiReason === 'playlistNotFound' || apiReason === 'channelNotFound') {
    return `${contextLabel} (HTTP 404): Bu Google hesabına bağlı aktif bir YouTube kanalı veya çalma listesi bulunamadı. Lütfen YouTube Music'te kanalınızın oluşturulduğundan emin olun.`;
  }

  return `${contextLabel}${status ? ` (HTTP ${status})` : ''}: ${apiMessage}`;
}

export interface PersistentYouTubeAccount {
  name: string;
  email: string;
  avatar?: string;
  handle: string;
  channelId?: string;
  syncedPlaylistIds: string[];
  connectedAt: string;
  authMode: 'oauth' | 'channel_link';
}

export interface PersistentYouTubeLibrary {
  playlists: UserPlaylist[];
  favoriteSongs: Song[];
  favoriteArtists: string[];
  lastSyncedAt: string;
}

export const YT_ACCOUNT_STORAGE_KEY = 'lisphere_yt_connected_account';
export const YT_LIBRARY_STORAGE_KEY = 'lisphere_yt_synced_library';

export function extractYouTubePlaylistId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const listMatch = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (listMatch?.[1]) return listMatch[1];
  if (/^(PL|RD|OLAK5uy_|UU|FL|LL|WL)[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return trimmed;
  }
  const ytPrefixMatch = trimmed.match(/^yt-pl-([a-zA-Z0-9_-]+)$/);
  if (ytPrefixMatch?.[1]) return ytPrefixMatch[1];
  return null;
}

export function getPersistentYouTubeAccount(): PersistentYouTubeAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(YT_ACCOUNT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistentYouTubeAccount;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.email === 'contact.yasincelebi@gmail.com') return null;
    return {
      name: parsed.name || 'Müzik Kaşifi',
      email: parsed.email || '',
      avatar: parsed.avatar,
      handle: parsed.handle || '@muziksever',
      channelId: parsed.channelId,
      syncedPlaylistIds: Array.isArray(parsed.syncedPlaylistIds) ? parsed.syncedPlaylistIds : [],
      connectedAt: parsed.connectedAt || new Date().toISOString(),
      authMode: parsed.authMode === 'channel_link' ? 'channel_link' : 'oauth',
    };
  } catch {
    return null;
  }
}

export function savePersistentYouTubeAccount(
  account: Partial<PersistentYouTubeAccount> & { name?: string; handle?: string }
): PersistentYouTubeAccount {
  const existing = getPersistentYouTubeAccount();
  const mergedIds = Array.from(
    new Set([
      ...(existing?.syncedPlaylistIds || []),
      ...(account.syncedPlaylistIds || []),
    ].filter(Boolean))
  );
  const next: PersistentYouTubeAccount = {
    name: account.name || existing?.name || 'Müzik Kaşifi',
    email: account.email !== undefined ? account.email : existing?.email || '',
    avatar: account.avatar !== undefined ? account.avatar : existing?.avatar,
    handle: account.handle || existing?.handle || '@muziksever',
    channelId: account.channelId !== undefined ? account.channelId : existing?.channelId,
    syncedPlaylistIds: mergedIds,
    connectedAt: existing?.connectedAt || new Date().toISOString(),
    authMode: account.authMode || existing?.authMode || 'channel_link',
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(YT_ACCOUNT_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem('lisphere_youtube_connected', 'true');
      localStorage.setItem(
        'lisphere_user_account',
        JSON.stringify({ name: next.name, email: next.email, handle: next.handle })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function registerSyncedPlaylistIds(playlistIds: string[]): PersistentYouTubeAccount | null {
  const cleanIds = playlistIds
    .map((id) => extractYouTubePlaylistId(id) || id)
    .filter((id) => Boolean(id) && !id.startsWith('pl-'));
  if (cleanIds.length === 0) return getPersistentYouTubeAccount();
  return savePersistentYouTubeAccount({
    syncedPlaylistIds: cleanIds,
  });
}

export function clearPersistentYouTubeAccount(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(YT_ACCOUNT_STORAGE_KEY);
    localStorage.removeItem('lisphere_youtube_connected');
  } catch {
    // ignore
  }
}

export function getPersistentYouTubeLibrary(): PersistentYouTubeLibrary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(YT_LIBRARY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistentYouTubeLibrary;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      favoriteSongs: Array.isArray(parsed.favoriteSongs) ? parsed.favoriteSongs : [],
      favoriteArtists: Array.isArray(parsed.favoriteArtists) ? parsed.favoriteArtists : [],
      lastSyncedAt: parsed.lastSyncedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function savePersistentYouTubeLibrary(library: {
  playlists?: UserPlaylist[];
  favoriteSongs?: Song[];
  favoriteArtists?: string[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPersistentYouTubeLibrary();
    const rawPlaylists = library.playlists ?? existing?.playlists ?? [];
    const rawSongs = library.favoriteSongs ?? existing?.favoriteSongs ?? [];
    const rawArtists = library.favoriteArtists ?? existing?.favoriteArtists ?? [];
    const next: PersistentYouTubeLibrary = {
      playlists: rawPlaylists.slice(0, 30).map(compactPlaylist),
      favoriteSongs: rawSongs.slice(0, 300).map(compactSong),
      favoriteArtists: rawArtists.slice(0, 200),
      lastSyncedAt: new Date().toISOString(),
    };
    safeLocalStorageSet(YT_LIBRARY_STORAGE_KEY, next);
  } catch {
    // ignore quota errors
  }
}

/**
 * Silently refreshes saved YouTube / YT Music playlists in the background via /api/youtube-playlist
 * without requiring any Google OAuth token or interactive popup.
 */
export async function fetchSilentPlaylistUpdates(
  playlistIds: string[],
  currentPlaylists: UserPlaylist[]
): Promise<{
  updatedPlaylists: UserPlaylist[];
  addedTracksCount: number;
  freshSongs: Song[];
  freshArtists: string[];
}> {
  const uniqueIds = Array.from(
    new Set(
      playlistIds
        .map((raw) => extractYouTubePlaylistId(raw))
        .filter((id): id is string => Boolean(id))
    )
  ).slice(0, 6);

  if (uniqueIds.length === 0) {
    return { updatedPlaylists: currentPlaylists, addedTracksCount: 0, freshSongs: [], freshArtists: [] };
  }

  let addedTracksCount = 0;
  const freshSongs: Song[] = [];
  const freshArtistsSet = new Set<string>();
  const playlistMap = new Map<string, UserPlaylist>();
  currentPlaylists.forEach((p) => playlistMap.set(p.id, p));

  for (const ytListId of uniqueIds) {
    try {
      const res = await fetch(`/api/youtube-playlist?list=${encodeURIComponent(ytListId)}`);
      if (!res.ok) continue;
      const data = await res.json();
      const rawTracks: any[] = Array.isArray(data?.tracks) ? data.tracks : [];
      if (rawTracks.length === 0) continue;

      const mappedTracks: Song[] = rawTracks.map((t: any, idx: number) => ({
        id: t.id || `yt-track-${ytListId}-${t.videoId || idx}`,
        title: t.title || 'Bilinmeyen Parça',
        artist: t.artist || 'YouTube Music',
        album: data?.title || 'YouTube Music',
        rawMediaTitle: `${t.artist || 'YouTube Music'} - ${t.title || 'Bilinmeyen Parça'}`,
        durationSeconds: Number(t.durationSeconds) || 215,
        coverUrl:
          t.coverUrl ||
          (t.videoId ? `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg` : ''),
        coverGradient: 'from-purple-900 via-zinc-900 to-black',
        genre: 'YouTube Music',
        bpm: 118,
        keyNote: 'Am',
        catalogNumber: `YT-${ytListId.slice(0, 6).toUpperCase()}-${idx + 1}`,
        releaseYear: new Date().getFullYear(),
        soundType: 'indie',
        timelineMarkers: [],
        youtubeVideoId: t.videoId || t.youtubeVideoId,
      }));

      const normalizedId = `yt-pl-${ytListId}`;
      const existing =
        playlistMap.get(normalizedId) ||
        playlistMap.get(ytListId) ||
        Array.from(playlistMap.values()).find((p) => extractYouTubePlaylistId(p.id) === ytListId);

      const existingVideoKeys = new Set(
        (existing?.tracks || []).map((t) => t.youtubeVideoId || `${t.artist}-${t.title}`.toLowerCase())
      );

      const newlyAdded = mappedTracks.filter(
        (t) => !existingVideoKeys.has(t.youtubeVideoId || `${t.artist}-${t.title}`.toLowerCase())
      );

      if (newlyAdded.length > 0) {
        addedTracksCount += newlyAdded.length;
        newlyAdded.forEach((song) => {
          freshSongs.push(song);
          if (song.artist && song.artist !== 'YouTube Music') {
            freshArtistsSet.add(song.artist);
          }
        });
      }

      const totalSeconds = mappedTracks.reduce((acc, s) => acc + (s.durationSeconds || 215), 0);
      const mins = Math.floor(totalSeconds / 60);
      const secs = totalSeconds % 60;

      const updatedPlaylist: UserPlaylist = {
        id: existing?.id || normalizedId,
        title: data?.title || existing?.title || 'YouTube Music Listesi',
        description: existing?.description || 'YouTube Music arka plan senkronizasyonu ile güncel tutulur.',
        coverUrl: data?.coverUrl || mappedTracks[0]?.coverUrl || existing?.coverUrl || '',
        trackCount: mappedTracks.length,
        duration: `${mins}:${secs.toString().padStart(2, '0')}`,
        genre: existing?.genre || 'YouTube Music',
        source: 'youtube_music',
        tracks: mappedTracks,
        isFavorite: existing?.isFavorite ?? true,
        updatedAt: 'Az önce güncellendi',
      };

      playlistMap.set(updatedPlaylist.id, updatedPlaylist);
    } catch {
      // Silent background sync: ignore network/endpoint errors quietly
    }
  }

  return {
    updatedPlaylists: Array.from(playlistMap.values()),
    addedTracksCount,
    freshSongs,
    freshArtists: cleanNonMusicArtists(Array.from(freshArtistsSet), freshSongs),
  };
}

export const signInWithGoogle = async (
  includeYouTubeScope = true
): Promise<GoogleAuthResult> => {
  try {
    isSigningIn = true;
    const freshProvider = new GoogleAuthProvider();
    freshProvider.addScope('https://www.googleapis.com/auth/userinfo.profile');
    freshProvider.addScope('https://www.googleapis.com/auth/userinfo.email');
    if (includeYouTubeScope) {
      freshProvider.addScope('https://www.googleapis.com/auth/youtube.readonly');
      freshProvider.setCustomParameters({
        prompt: 'consent select_account',
      });
    } else {
      freshProvider.setCustomParameters({
        prompt: 'select_account',
      });
    }

    const result = await signInWithPopup(auth, freshProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken || null;

    if (result.user) {
      savePersistentYouTubeAccount({
        name: result.user.displayName || 'Müzik Kaşifi',
        email: result.user.email || '',
        avatar: result.user.photoURL || undefined,
        handle: result.user.email ? `@${result.user.email.split('@')[0]}` : '@muziksever',
        channelId: result.user.uid,
        authMode: 'oauth',
      });
    }

    if (!cachedAccessToken && includeYouTubeScope) {
      const msg =
        'Google girişi başarılı oldu ancak YouTube erişim anahtarı (Access Token) alınamadı. Lütfen izin ekranında YouTube erişimini onaylayın.';
      console.info('[Lisphere Auth Diagnostic] Missing accessToken in credential result:', {
        uid: result.user?.uid,
        email: result.user?.email,
      });
      return {
        user: result.user,
        accessToken: '',
        errorCode: 'auth/missing-access-token',
        userFacingError: msg,
      };
    }

    return { user: result.user, accessToken: cachedAccessToken || '' };
  } catch (error: any) {
    const code = error?.code || 'auth/unknown';
    const userFacingError = formatGoogleApiErrorForUser(
      'Google OAuth Girişi',
      undefined,
      undefined,
      error
    );
    console.info('[Lisphere Auth Diagnostic] signInWithGoogle caught exception:', {
      timestamp: new Date().toISOString(),
      code,
      message: error?.message,
      userFacingError,
    });
    return { user: null, accessToken: '', errorCode: code, userFacingError };
  } finally {
    isSigningIn = false;
  }
};

export const getCachedAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const setManualAccessToken = (token: string) => {
  cachedAccessToken = token.trim() || null;
};

export const logoutGoogle = async () => {
  try {
    await signOut(auth);
    cachedAccessToken = null;
  } catch (error: any) {
    console.info('[Lisphere Auth Diagnostic] logoutGoogle exception:', {
      timestamp: new Date().toISOString(),
      message: error?.message,
    });
  }
};

/**
 * Parses ISO 8601 duration strings from YouTube contentDetails (e.g. PT3M45S, PT45S).
 */
export function parseISO8601Duration(isoDuration?: string): number {
  if (!isoDuration) return 210;
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 210;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Accurately determines if a YouTube video item is a genuine musical track
 * vs a YouTube Short, podcast, gaming clip, tutorial, news, or general video.
 */
export function isMusicVideoItem(
  item: any,
  rawTitle: string,
  durationSec: number
): { isMusic: boolean; reason: string } {
  const lowerTitle = rawTitle.toLowerCase();

  // 1. YouTube Shorts check: duration < 55 seconds, or #shorts / shorts tag in title
  if (
    (durationSec > 0 && durationSec < 55) ||
    lowerTitle.includes('#shorts') ||
    lowerTitle.includes('#short') ||
    lowerTitle.includes('shorts') ||
    lowerTitle.includes('tiktok') ||
    lowerTitle.includes('reels')
  ) {
    return { isMusic: false, reason: 'YouTube Short / Kısa Video (Filtrelendi)' };
  }

  // 2. Extremely long video check (Podcasts, live stream recordings, gameplay > 20 mins / 1200s)
  if (durationSec > 1200) {
    const isMusicLongForm =
      lowerTitle.includes('dj set') ||
      lowerTitle.includes('full album') ||
      lowerTitle.includes('mix') ||
      lowerTitle.includes('soundtrack') ||
      lowerTitle.includes('konser') ||
      lowerTitle.includes('live concert');
    if (!isMusicLongForm) {
      return { isMusic: false, reason: 'Uzun Video / Podcast / Canlı Yayın (Filtrelendi)' };
    }
  }

  const snippet = item.snippet || {};
  const categoryId = snippet.categoryId;
  const channelTitle = (
    snippet.videoOwnerChannelTitle ||
    snippet.channelTitle ||
    ''
  ).toLowerCase();

  // 3. YouTube Category ID 10 = Music (Official)
  if (categoryId === '10') {
    return { isMusic: true, reason: 'YouTube Music Kategorisi (10)' };
  }

  // 4. Topic Channel or VEVO
  if (
    channelTitle.endsWith(' - topic') ||
    channelTitle.endsWith(' vevo') ||
    channelTitle.includes('records')
  ) {
    return { isMusic: true, reason: 'Resmi Müzik / Topic Kanalı' };
  }

  // 5. Strong music title patterns (Artist - Song, Official Audio, Official Video, Lyric Video, prod., feat.)
  const musicIndicators = [
    'official audio',
    'official music video',
    'official video',
    'lyric video',
    'lyrics',
    'prod.',
    'feat.',
    'ft.',
    'remix',
    'akustik',
    'acoustic',
    'şarkı',
    'albüm',
    'single',
    'ep',
    'klip',
    'visualizer',
    'canlı performans',
    'live at',
  ];
  if (musicIndicators.some((ind) => lowerTitle.includes(ind))) {
    return { isMusic: true, reason: 'Müzik Video / Parça İmzası' };
  }

  // 6. Explicit Non-Music Video Categories in YouTube API
  // 20 = Gaming, 28 = Tech, 25 = News, 26 = Howto, 27 = Education, 17 = Sports, 23 = Comedy, 2 = Autos, 24 = Entertainment
  const nonMusicCategoryIds = ['20', '28', '25', '26', '27', '17', '23', '2', '15', '29', '19', '24'];
  if (categoryId && nonMusicCategoryIds.includes(categoryId)) {
    return { isMusic: false, reason: 'Müzik Dışı YouTube Kategorisi' };
  }

  // 7. Non-music title keywords
  const nonMusicKeywords = [
    'gameplay',
    'walkthrough',
    'oyun',
    'bölüm',
    'review',
    'inceleme',
    'vlog',
    'podcast',
    'haber',
    'haberleri',
    'dizi',
    'fragman',
    'trailer',
    'tepki',
    'reaction',
    'eğitim',
    'ders',
    'kodlama',
    'software',
    'unboxing',
    'kutu açılımı',
  ];
  if (nonMusicKeywords.some((kw) => lowerTitle.includes(kw))) {
    return { isMusic: false, reason: 'Müzik Dışı İçerik Başlığı' };
  }

  // 8. If title follows "Artist - Song" standard audio format and reasonable song duration (55-720s)
  if (rawTitle.includes(' - ') && durationSec >= 55 && durationSec <= 720) {
    return { isMusic: true, reason: 'Standart Şarkı Formatı' };
  }

  // Default: if categoryId was specified and not 10, reject; otherwise if duration is 55-720s keep as song
  if (categoryId && categoryId !== '10') {
    return { isMusic: false, reason: 'Müzik Dışı Video' };
  }

  return { isMusic: durationSec >= 55 && durationSec <= 720, reason: 'Süre Kriteri' };
}

/**
 * Helper to parse a YouTube API playlistItem or video item into a clean Song object.
 * Automatically filters out non-music videos, podcasts, and YouTube Shorts.
 */
function parseYouTubeItemToSong(
  item: any,
  idx: number,
  prefix: string,
  albumName: string,
  defaultThumbnail?: string,
  filterNonMusic: boolean = true
): Song | null {
  try {
    const snippet = item.snippet || {};
    const rawTitle = snippet.title || '';
    if (
      !rawTitle ||
      rawTitle === 'Private video' ||
      rawTitle === 'Deleted video' ||
      rawTitle === '[Private video]' ||
      rawTitle === '[Deleted video]'
    ) {
      return null;
    }

    const isoDuration = item.contentDetails?.duration;
    const durationSeconds = parseISO8601Duration(isoDuration);

    // Apply strict YouTube Music filter: drop Shorts and non-music videos
    if (filterNonMusic) {
      const musicCheck = isMusicVideoItem(item, rawTitle, durationSeconds);
      if (!musicCheck.isMusic) {
        return null;
      }
    }

    const cleanChannel = (ch?: string) =>
      (ch || '')
        .replace(/ - Topic$/i, '')
        .replace(/ Official$/i, '')
        .replace(/ VEVO$/i, '')
        .trim();

    const parts = rawTitle.split(/\s*[-–—:]\s*/);
    const ownerChannel =
      cleanChannel(snippet.videoOwnerChannelTitle) ||
      cleanChannel(snippet.channelTitle);

    const artist =
      parts.length >= 2
        ? parts[0].trim()
        : ownerChannel || 'YouTube Music';

    const songTitle =
      parts.length >= 2 ? parts.slice(1).join(' - ').trim() : rawTitle;

    const videoId =
      item.contentDetails?.videoId ||
      snippet.resourceId?.videoId ||
      (typeof item.id === 'string' ? item.id : undefined);

    const thumbnail =
      snippet.thumbnails?.maxres?.url ||
      snippet.thumbnails?.high?.url ||
      snippet.thumbnails?.medium?.url ||
      snippet.thumbnails?.default?.url ||
      defaultThumbnail ||
      (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined);

    return {
      id: `${prefix}-${idx}-${videoId || Date.now()}`,
      title: songTitle
        .replace(
          /\s*[\(\[](official\s*music\s*video|official\s*video|official\s*audio|4k|hd|remastered|lyrics|lyric\s*video|klip|video|audio|canlı|live|visualizer)[\)\]]/gi,
          ''
        )
        .trim(),
      artist,
      album: albumName,
      genre: 'YouTube Music',
      rawMediaTitle: rawTitle,
      coverGradient: 'from-zinc-800 to-zinc-950',
      coverUrl: thumbnail,
      durationSeconds: durationSeconds || 215,
      bpm: 118,
      keyNote: 'Am',
      catalogNumber: `YTM-${videoId || idx}`,
      releaseYear: new Date().getFullYear(),
      soundType: 'rock' as const,
      youtubeVideoId: typeof videoId === 'string' ? videoId : undefined,
      timelineMarkers: [
        { second: 20, label: 'Giriş', emoji: '⚡' },
        { second: 65, label: 'Nakarat', emoji: '🔥' },
        { second: 130, label: 'Solo', emoji: '✨' },
      ],
    };
  } catch (err: any) {
    console.info('[Lisphere Sync Diagnostic] parseYouTubeItemToSong error:', {
      idx,
      prefix,
      message: err?.message,
    });
    return null;
  }
}

/**
 * Fetches all items of a specific playlist ID using YouTube Data API v3 with full pagination.
 */
async function fetchAllPlaylistTracksWithToken(
  playlistId: string,
  playlistTitle: string,
  defaultThumbnail: string,
  accessToken: string,
  maxPages = 10,
  onErrorNotice?: (msg: string) => void
): Promise<Song[]> {
  const tracks: Song[] = [];
  let pageToken = '';
  let page = 0;

  try {
    while (page < maxPages) {
      const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
        playlistId
      )}&maxResults=50${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const userMsg = formatGoogleApiErrorForUser(
          `"${playlistTitle}" çalma listesi şarkıları çekilirken hata oluştu`,
          res.status,
          errData
        );
        console.info('[Lisphere Sync Diagnostic] playlistItems API failed:', {
          timestamp: new Date().toISOString(),
          playlistId,
          playlistTitle,
          status: res.status,
          error: errData,
          userMsg,
        });
        if (onErrorNotice) onErrorNotice(userMsg);
        break;
      }

      const data = await res.json();
      const items = data.items || [];

      for (const pi of items) {
        const song = parseYouTubeItemToSong(
          pi,
          tracks.length,
          `yt-track-${playlistId}`,
          playlistTitle,
          defaultThumbnail
        );
        if (song) {
          tracks.push(song);
        }
      }

      if (data.nextPageToken) {
        pageToken = data.nextPageToken;
        page++;
      } else {
        break;
      }
    }
  } catch (error: any) {
    const userMsg = formatGoogleApiErrorForUser(
      `"${playlistTitle}" şarkı listesi bağlantısı`,
      undefined,
      undefined,
      error
    );
    console.info('[Lisphere Sync Diagnostic] Exception in fetchAllPlaylistTracksWithToken:', {
      timestamp: new Date().toISOString(),
      playlistId,
      playlistTitle,
      message: error?.message,
    });
    if (onErrorNotice) onErrorNotice(userMsg);
  }

  return tracks;
}

/**
 * Fetches real YouTube/YouTube Music playlists for the authenticated user
 * using the official YouTube Data API v3 with full pagination.
 */
export async function fetchUserYouTubePlaylists(
  accessToken: string,
  onErrorNotice?: (msg: string) => void
): Promise<UserPlaylist[]> {
  try {
    const allItems: any[] = [];
    let pageToken = '';
    let page = 0;

    while (page < 4) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50${
          pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
        }`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const userMsg = formatGoogleApiErrorForUser(
          'Çalma listeleriniz çekilemedi',
          res.status,
          errData
        );
        console.info('[Lisphere Sync Diagnostic] YouTube Playlists API error:', {
          timestamp: new Date().toISOString(),
          endpoint: 'youtube/v3/playlists?mine=true',
          status: res.status,
          errorDetails: errData,
          userMsg,
        });
        if (onErrorNotice) onErrorNotice(userMsg);
        break;
      }

      const data = await res.json();
      if (Array.isArray(data.items)) {
        allItems.push(...data.items);
      }
      if (data.nextPageToken) {
        pageToken = data.nextPageToken;
        page++;
      } else {
        break;
      }
    }

    const parsedPlaylists: UserPlaylist[] = [];

    for (const item of allItems) {
      const snippet = item.snippet || {};
      const contentDetails = item.contentDetails || {};
      const playlistId = item.id;
      const title = snippet.title || 'İsimsiz Çalma Listesi';
      const description = snippet.description || 'YouTube Music Çalma Listesi';
      const thumbnail =
        snippet.thumbnails?.maxres?.url ||
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        snippet.thumbnails?.default?.url ||
        'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80';

      const itemCount = contentDetails.itemCount || 0;

      // Fetch ALL tracks for this playlist via paginated playlistItems
      let tracks: Song[] = [];
      try {
        tracks = await fetchAllPlaylistTracksWithToken(
          playlistId,
          title,
          thumbnail,
          accessToken,
          12,
          onErrorNotice
        );
      } catch (trackErr: any) {
        const msg = `"${title}" listesinin parçaları alınırken hata oluştu: ${trackErr?.message || 'Bilinmeyen hata'}`;
        console.info('[Lisphere Sync Diagnostic] Playlist tracks fetch exception:', {
          playlistId,
          title,
          error: trackErr?.message,
        });
        if (onErrorNotice) onErrorNotice(msg);
      }

      // If playlist is public/unlisted and OAuth playlistItems returned fewer than expected, try backend InnerTube resolver
      if (tracks.length === 0 && itemCount > 0) {
        try {
          const fallbackRes = await fetch(
            `/api/youtube-playlist?list=${encodeURIComponent(playlistId)}`
          );
          if (fallbackRes.ok) {
            const fbData = await fallbackRes.json();
            if (fbData.playlist?.tracks?.length > 0) {
              tracks = fbData.playlist.tracks;
            }
          }
        } catch (fbErr: any) {
          console.info('[Lisphere Sync Diagnostic] Fallback playlist resolver exception:', {
            playlistId,
            message: fbErr?.message,
          });
        }
      }

      const finalCount = tracks.length || itemCount;
      parsedPlaylists.push({
        id: `yt-pl-${playlistId}`,
        title,
        description,
        coverUrl: tracks[0]?.coverUrl || thumbnail,
        trackCount: finalCount,
        duration: `${Math.max(1, finalCount) * 3} dk`,
        genre: 'YouTube Music',
        source: 'youtube_music',
        isFavorite: true,
        updatedAt: 'YouTube Music ile senkronize',
        tracks,
      });
    }

    return parsedPlaylists;
  } catch (error: any) {
    const userMsg = formatGoogleApiErrorForUser(
      'YouTube çalma listeleri senkronizasyonu başarısız oldu',
      undefined,
      undefined,
      error
    );
    console.info('[Lisphere Sync Diagnostic] Fatal error in fetchUserYouTubePlaylists:', {
      timestamp: new Date().toISOString(),
      message: error?.message,
      stack: error?.stack,
    });
    if (onErrorNotice) onErrorNotice(userMsg);
    return [];
  }
}

/**
 * Fetches the user's authentic liked music and videos from YouTube / YouTube Music.
 * Uses multiple official endpoints (myRating=like, channels relatedPlaylists.likes, and LL playlist)
 * with pagination so no liked songs are missed.
 */
export async function fetchUserLikedSongs(
  accessToken: string,
  onErrorNotice?: (msg: string) => void
): Promise<Song[]> {
  const collectedSongs: Song[] = [];
  const seenVideoIds = new Set<string>();

  const addParsedSongs = (items: any[], albumLabel: string) => {
    for (const item of items) {
      const song = parseYouTubeItemToSong(
        item,
        collectedSongs.length,
        'yt-liked',
        albumLabel
      );
      if (song) {
        const key = song.youtubeVideoId || `${song.artist}-${song.title}`.toLowerCase();
        if (!seenVideoIds.has(key)) {
          seenVideoIds.add(key);
          collectedSongs.push(song);
        }
      }
    }
  };

  try {
    // Strategy 1: videos?myRating=like (paginated up to 3 pages = 150 liked tracks)
    let pageToken = '';
    for (let page = 0; page < 3; page++) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?myRating=like&part=snippet,contentDetails&maxResults=50${
          pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
        }`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const userMsg = formatGoogleApiErrorForUser(
          'Beğendiğiniz müzikler (myRating=like) çekilemedi',
          res.status,
          errData
        );
        console.info('[Lisphere Sync Diagnostic] videos?myRating=like failed:', {
          timestamp: new Date().toISOString(),
          status: res.status,
          errorDetails: errData,
          userMsg,
        });
        if (page === 0 && onErrorNotice) onErrorNotice(userMsg);
        break;
      }

      const data = await res.json();
      addParsedSongs(data.items || [], 'Beğenilen Müziklerim');
      if (data.nextPageToken) {
        pageToken = data.nextPageToken;
      } else {
        break;
      }
    }

    // Strategy 2: playlistItems with playlistId=LL (or channel's relatedPlaylists.likes)
    if (collectedSongs.length === 0) {
      let likesPlaylistId = 'LL';
      try {
        const chRes = await fetch(
          'https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true',
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
          }
        );
        if (chRes.ok) {
          const chData = await chRes.json();
          const relatedLikes =
            chData.items?.[0]?.contentDetails?.relatedPlaylists?.likes;
          if (relatedLikes) {
            likesPlaylistId = relatedLikes;
          }
        } else {
          const errData = await chRes.json().catch(() => ({}));
          console.info('[Lisphere Sync Diagnostic] channels?mine=true status:', {
            status: chRes.status,
            errorDetails: errData,
          });
        }
      } catch (chErr: any) {
        console.info('[Lisphere Sync Diagnostic] channels?mine=true exception:', {
          message: chErr?.message,
        });
      }

      const likedPlaylistTracks = await fetchAllPlaylistTracksWithToken(
        likesPlaylistId,
        'Beğenilen Müziklerim',
        'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80',
        accessToken,
        4
      );
      for (const track of likedPlaylistTracks) {
        const key = track.youtubeVideoId || `${track.artist}-${track.title}`.toLowerCase();
        if (!seenVideoIds.has(key)) {
          seenVideoIds.add(key);
          collectedSongs.push(track);
        }
      }
    }

    return collectedSongs;
  } catch (err: any) {
    const userMsg = formatGoogleApiErrorForUser(
      'Beğendiğiniz şarkılar çekilirken hata oluştu',
      undefined,
      undefined,
      err
    );
    console.info('[Lisphere Sync Diagnostic] Fatal error in fetchUserLikedSongs:', {
      timestamp: new Date().toISOString(),
      message: err?.message,
      stack: err?.stack,
    });
    if (onErrorNotice) onErrorNotice(userMsg);
    return collectedSongs;
  }
}

const MUSIC_WIKI_KEYWORDS = [
  'music',
  'musician',
  'sing',
  'song',
  'band',
  'rock',
  'pop',
  'hip_hop',
  'rap',
  'jazz',
  'blues',
  'metal',
  'electronic',
  'edm',
  'techno',
  'house_music',
  'indie',
  'folk',
  'classical',
  'orchestra',
  'rhythm_and_blues',
  'soul',
  'reggae',
  'country_music',
  'punk',
  'disco',
  'ambient',
  'soundtrack',
  'vocal',
  'acoustic',
  'concert',
  'record_label',
  'musical_theatre',
];

export function isMusicTopicCategory(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return MUSIC_WIKI_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Fetches the user's authentic subscribed channels from YouTube and categorizes them:
 * Distinguishes genuine YouTube Music artists from regular YouTube channels (gaming, vlog, tech, news).
 */
export async function fetchUserSubscribedArtists(
  accessToken: string,
  knownLibraryArtists: Set<string> = new Set(),
  onErrorNotice?: (msg: string) => void
): Promise<{
  musicArtists: string[];
  allSubscribedChannels: SubscribedChannelDetail[];
}> {
  try {
    const rawChannels: {
      channelId: string;
      rawTitle: string;
      cleanTitle: string;
      thumbnailUrl?: string;
    }[] = [];
    let pageToken = '';

    for (let page = 0; page < 3; page++) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50${
          pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
        }`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const userMsg = formatGoogleApiErrorForUser(
          'Takip ettiğiniz sanatçılar (subscriptions) çekilemedi',
          res.status,
          errData
        );
        console.info('[Lisphere Sync Diagnostic] Subscriptions API error:', {
          timestamp: new Date().toISOString(),
          status: res.status,
          errorDetails: errData,
          userMsg,
        });
        if (page === 0 && onErrorNotice) onErrorNotice(userMsg);
        break;
      }

      const data = await res.json();
      const items = data.items || [];

      for (const item of items) {
        const rawTitle = item.snippet?.title || '';
        const channelId = item.snippet?.resourceId?.channelId || '';
        const cleanTitle = rawTitle
          .replace(/ - Topic$/i, '')
          .replace(/ Official$/i, '')
          .replace(/ VEVO$/i, '')
          .trim();

        if (cleanTitle && cleanTitle !== 'YouTube' && cleanTitle !== 'YouTube Music') {
          rawChannels.push({
            channelId,
            rawTitle,
            cleanTitle,
            thumbnailUrl: item.snippet?.thumbnails?.default?.url || item.snippet?.thumbnails?.medium?.url,
          });
        }
      }

      if (data.nextPageToken) {
        pageToken = data.nextPageToken;
      } else {
        break;
      }
    }

    if (rawChannels.length === 0) {
      return { musicArtists: [], allSubscribedChannels: [] };
    }

    // Now query YouTube Data API channels endpoint for topicDetails (Google Knowledge Graph categories)
    const channelTopicMap = new Map<string, string[]>();
    const channelIdsWithValidId = rawChannels.map((c) => c.channelId).filter(Boolean);

    for (let i = 0; i < channelIdsWithValidId.length; i += 50) {
      const batchIds = channelIdsWithValidId.slice(i, i + 50);
      try {
        const chRes = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=topicDetails,snippet&id=${encodeURIComponent(
            batchIds.join(',')
          )}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
          }
        );
        if (chRes.ok) {
          const chData = await chRes.json();
          for (const chItem of chData.items || []) {
            const topics: string[] = chItem.topicDetails?.topicCategories || [];
            channelTopicMap.set(chItem.id, topics);
          }
        }
      } catch (chErr: any) {
        console.info('[Lisphere Sync Diagnostic] Channel topicDetails query skipped:', chErr?.message);
      }
    }

    const musicArtists: string[] = [];
    const allSubscribedChannels: SubscribedChannelDetail[] = [];

    const knownLibraryArtistArray = Array.from(knownLibraryArtists);

    for (const ch of rawChannels) {
      const lowerRaw = ch.rawTitle.toLowerCase();
      const lowerClean = ch.cleanTitle.toLowerCase();
      const topics = channelTopicMap.get(ch.channelId) || [];

      // Strict Whitelist-First validation via isMusicArtistOrChannel
      const customCheck = isMusicArtistOrChannel(ch, '', knownLibraryArtistArray);

      let isMusic = false;
      let reason = customCheck.reason;

      // 1. Hard blacklist rejection takes ultimate precedence
      if (reason.includes('Kara liste') || reason.includes('anahtar kelime')) {
        isMusic = false;
      }
      // 2. Matches songs in user's library
      else if (knownLibraryArtists.has(lowerClean)) {
        isMusic = true;
        reason = 'Kütüphanenizdeki Parçalarla Eşleşti';
      }
      // 3. YouTube Music Topic Channel or VEVO
      else if (
        lowerRaw.endsWith(' - topic') ||
        lowerRaw.endsWith(' (topic)') ||
        lowerRaw.endsWith('vevo') ||
        lowerRaw.endsWith(' vevo')
      ) {
        isMusic = true;
        reason = 'YouTube Music Resmi Sanatçı Kanalı';
      }
      // 4. Google Knowledge Graph music topic confirmation (only if not blacklisted)
      else if (topics.length > 0) {
        if (topics.some(isMusicTopicCategory)) {
          isMusic = true;
          reason = 'YouTube Music Konu Kategorisi';
        } else {
          isMusic = false;
          reason = 'Genel YouTube İçerik Kanalı (Müzik Dışı)';
        }
      }
      // 5. Whitelist-First result (requires explicit music signature or verified artist pool)
      else {
        isMusic = customCheck.isMusic;
        reason = customCheck.reason;
      }

      if (isMusic) {
        musicArtists.push(ch.cleanTitle);
      }

      allSubscribedChannels.push({
        channelId: ch.channelId,
        name: ch.cleanTitle,
        rawTitle: ch.rawTitle,
        isMusicArtist: isMusic,
        reason,
        thumbnailUrl: ch.thumbnailUrl,
      });
    }

    return {
      musicArtists: Array.from(new Set(musicArtists)),
      allSubscribedChannels,
    };
  } catch (err: any) {
    const userMsg = formatGoogleApiErrorForUser(
      'Abone olunan sanatçılar çekilirken hata oluştu',
      undefined,
      undefined,
      err
    );
    console.info('[Lisphere Sync Diagnostic] Fatal error in fetchUserSubscribedArtists:', {
      timestamp: new Date().toISOString(),
      message: err?.message,
      stack: err?.stack,
    });
    if (onErrorNotice) onErrorNotice(userMsg);
    return { musicArtists: [], allSubscribedChannels: [] };
  }
}

/**
 * Fetches all of the user's authentic YouTube Music data in a single call:
 * Playlists, Liked Songs (Favoriler), and Subscribed Artists (Beğendiğim Sanatçılar).
 * Automatically separates authentic YouTube Music artists from regular YouTube channels,
 * and strips non-music videos and YouTube Shorts.
 */
export async function fetchAllUserYouTubeMusicData(accessToken: string): Promise<{
  playlists: UserPlaylist[];
  favoriteSongs: Song[];
  favoriteArtists: string[];
  allSubscribedChannels: SubscribedChannelDetail[];
  errors: string[];
}> {
  const errors: string[] = [];
  const recordError = (msg: string) => {
    if (msg && !errors.includes(msg)) {
      errors.push(msg);
    }
  };

  try {
    const [playlists, likedSongs] = await Promise.all([
      fetchUserYouTubePlaylists(accessToken, recordError),
      fetchUserLikedSongs(accessToken, recordError),
    ]);

    // Build known artist set from real tracks (liked songs & playlists)
    const knownArtists = new Set<string>();
    for (const pl of playlists) {
      for (const t of pl.tracks || []) {
        if (t.artist && t.artist !== 'YouTube Music' && t.artist !== 'Bilinmeyen Sanatçı') {
          knownArtists.add(t.artist.trim().toLowerCase());
        }
      }
    }
    for (const s of likedSongs) {
      if (s.artist && s.artist !== 'YouTube Music' && s.artist !== 'Bilinmeyen Sanatçı') {
        knownArtists.add(s.artist.trim().toLowerCase());
      }
    }

    const { musicArtists, allSubscribedChannels } = await fetchUserSubscribedArtists(
      accessToken,
      knownArtists,
      recordError
    );

    // If the user's liked songs list (LL) is empty or restricted, also include tracks from their personal playlists
    let finalFavoriteSongs = [...likedSongs];
    if (finalFavoriteSongs.length === 0 && playlists.length > 0) {
      const seen = new Set<string>();
      for (const pl of playlists) {
        for (const t of pl.tracks || []) {
          const key = t.youtubeVideoId || `${t.artist}-${t.title}`.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            finalFavoriteSongs.push(t);
          }
        }
      }
    }

    // Aggregate pure music artists from subscriptions, liked songs, and playlists
    const playlistArtists = playlists
      .flatMap((p) => (p.tracks || []).map((t) => t.artist))
      .filter(Boolean);
    const songArtists = finalFavoriteSongs.map((s) => s.artist).filter(Boolean);

    const rawUniqueArtists = Array.from(
      new Set([...musicArtists, ...songArtists, ...playlistArtists])
    ).filter(
      (a) =>
        a &&
        a !== 'YouTube Music' &&
        a !== 'Bilinmeyen Sanatçı' &&
        a !== 'YouTube'
    );

    // Apply strict multi-layer filter to strip Marques Brownlee, tech review & vlog channels
    const allUniqueArtists = cleanNonMusicArtists(rawUniqueArtists, finalFavoriteSongs);

    console.info('[Lisphere Sync Diagnostic] fetchAllUserYouTubeMusicData completed:', {
      timestamp: new Date().toISOString(),
      playlistsCount: playlists.length,
      favoriteSongsCount: finalFavoriteSongs.length,
      favoriteArtistsCount: allUniqueArtists.length,
      allSubscribedChannelsCount: allSubscribedChannels.length,
      errorsCount: errors.length,
      errors,
    });

    return {
      playlists,
      favoriteSongs: finalFavoriteSongs,
      favoriteArtists: allUniqueArtists,
      allSubscribedChannels,
      errors,
    };
  } catch (err: any) {
    const fatalMsg = formatGoogleApiErrorForUser(
      'YouTube Music tüm kütüphane senkronizasyonu',
      undefined,
      undefined,
      err
    );
    recordError(fatalMsg);
    console.info('[Lisphere Sync Diagnostic] Fatal exception in fetchAllUserYouTubeMusicData:', {
      timestamp: new Date().toISOString(),
      message: err?.message,
      stack: err?.stack,
    });
    return {
      playlists: [],
      favoriteSongs: [],
      favoriteArtists: [],
      allSubscribedChannels: [],
      errors,
    };
  }
}
