import React, { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Music,
  Globe,
  Users,
  EyeOff,
  RefreshCw,
  Sparkles,
  X,
  Camera,
  Upload,
  Trash2,
  Play,
  Library,
  Radio,
  Disc3,
  Loader2,
  AlertCircle,
  Link2,
  Plus,
  Heart,
  Search,
  Shuffle,
  AtSign,
  User as UserIcon,
  Share2,
  Headphones,
  ChevronDown,
  MapPin,
  Navigation,
  Settings,
  CheckCircle2,
  LogOut,
  Pencil,
  Smartphone,
  Puzzle,
  Shield,
  Ban,
  FileText,
  ExternalLink,
} from 'lucide-react';
import {
  externalSyncService,
  ExternalSyncChannelStatus,
} from '../services/externalSyncService';
import {
  spotifySyncService,
  getConfiguredSpotifyClientId,
} from '../services/spotifySyncService';
import { MomentAuraShareModal } from './MomentAuraShareModal';
import { LegalDocumentModal, LegalDocType } from './LegalDocumentModal';
import { getTotalMomentDropsCount } from '../services/momentDropsService';
import {
  detectLocationByIP,
  setManualLocation,
  getSavedLocation,
  checkGeolocationPermissionState,
  requestNativeGpsLocation,
  GeolocationPermissionStatus,
  UserLocation,
} from '../services/locationService';
import {
  ThemeMode,
  triggerHaptic,
} from '../services/themeService';
import {
  UserProfile,
  IntentType,
  PrivacyMode,
  LoungeUser,
  FriendRequest,
  UserPlaylist,
  Song,
  SubscribedChannelDetail,
} from '../types';
import { cleanNonMusicArtists, getArtistArtwork, purgeNonMusicFromLocalStorage } from '../services/artistFilterService';
import {
  getListeningHistory,
  subscribeListeningHistory,
  computeWeeklyHistoryStats,
  resolveSongGenre,
  canonicalizeGenreLabel,
  localizeGenreLabel,
  allocateRoundedPercentages,
  ListeningHistoryStore,
} from '../services/listeningHistoryService';
import { SAMPLE_SONGS } from '../data/mockData';

interface Props {
  userProfile: UserProfile;
  friendsList: LoungeUser[];
  friendRequests?: FriendRequest[];
  pendingSentUsers?: LoungeUser[];
  onAcceptFriendRequest?: (requestId: string) => void;
  onDeclineFriendRequest?: (requestId: string) => void;
  onCancelSentRequest?: (userId: string) => void;
  onUpdateIntent: (intent: IntentType) => void;
  onUpdatePrivacyMode: (mode: PrivacyMode) => void;
  onOpenSongPicker?: () => void;
  onToggleFriend?: (friend: LoungeUser) => void;
  onStartChatWithFriend?: (friend: LoungeUser) => void;
  appVersion?: string;
  isCheckingUpdates?: boolean;
  onCheckForUpdates?: () => void;
  allowExplicit?: boolean;
  onToggleExplicit?: (val: boolean) => void;
  onUpdateAvatar?: (url: string | null) => void;
  syncedPlaylists?: UserPlaylist[];
  onPlayPlaylist?: (playlist: UserPlaylist, shuffle?: boolean) => void;
  onStartPersonalRadio?: () => void;
  onSyncTaste?: () => Promise<void> | void;
  onImportPlaylist?: (urlOrId: string) => Promise<boolean>;
  onDeletePlaylist?: (playlistId: string) => void;
  favoriteSongs?: Song[];
  onToggleFavoriteSong?: (song: Song) => void;
  favoriteArtists?: string[];
  subscribedChannels?: SubscribedChannelDetail[];
  onToggleFavoriteArtist?: (artistName: string) => void;
  onAddFavoriteArtist?: (artistName: string) => void;
  onPlaySong?: (song: Song) => void;
  onPlaySongsList?: (songs: Song[], shuffle?: boolean) => void;
  onStartArtistRadio?: (artistName: string) => void;
  isGoogleAuthenticated?: boolean;
  hasActiveYouTubeToken?: boolean;
  isGoogleLoading?: boolean;
  onGoogleSignIn?: () => Promise<{ errorCode?: string; success?: boolean } | void>;
  onGoogleSignOut?: () => Promise<void>;
  googleUser?: { name: string; email: string; photoUrl?: string } | null;
  onUpdateAccount?: (acc: { email: string; handle: string; name: string }) => void;
  onUpdateBio?: (bio: string) => void;
  onUpdateCity?: (city: string) => void;
  syncDiagnosticError?: string | null;
  onClearSyncError?: () => void;
  themeMode?: ThemeMode;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  dynamicToneEnabled?: boolean;
  onToggleDynamicTone?: (enabled: boolean) => void;
  onLoadPopularCollection?: () => void;
  onLogout?: () => void;
  blockedUserIds?: string[];
  onUnblockUser?: (userId: string) => void;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
  shouldOpenSettings?: boolean;
  onConsumeOpenSettings?: () => void;
  onPickSongForSignatureSlot?: (slotIndex: number) => void;
  signatureVitrinVersion?: number;
}

const PlaylistRowItem = React.memo<{
  playlist: UserPlaylist;
  isPlaying?: boolean;
  onView: (pl: UserPlaylist) => void;
  onPlay?: (pl: UserPlaylist) => void;
  onDelete?: (id: string) => void;
}>(({ playlist, isPlaying = false, onView, onPlay, onDelete }) => (
  <div
    onClick={() => onView(playlist)}
    className={`p-3.5 flex flex-col justify-between group cursor-pointer rounded-2xl transition border ${
      isPlaying
        ? 'bg-[#111113]/[0.05] dark:bg-white/[0.06] border-[#111113]/25 dark:border-white/25 shadow-sm'
        : 'bg-white dark:bg-[#1E1D1A] border-[#E6E4DF] dark:border-white/[0.08] hover:border-[#111113]/25 dark:hover:border-white/25 hover:bg-[#FAF9F6] dark:hover:bg-[#272522] shadow-[0_4px_20px_rgba(17,17,19,0.04)] dark:shadow-none'
    }`}
  >
    {/* Top Row: Cover + Full Readable Playlist Name & Count */}
    <div className="flex items-center gap-3 min-w-0">
      {playlist.coverUrl ? (
        <img
          src={playlist.coverUrl}
          alt={playlist.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className={`w-11 h-11 rounded-xl object-cover shrink-0 bg-[#272522] border ${
            isPlaying ? 'border-[#D8EE78]/35' : 'border-white/[0.08]'
          }`}
        />
      ) : (
        <div
          className={`w-11 h-11 rounded-xl shrink-0 bg-gradient-to-br from-[#27231E] to-[#1E1D1A] border flex items-center justify-center ${
            isPlaying ? 'border-[#D8EE78]/35 text-[#D8EE78]' : 'border-white/[0.08] text-white/45'
          }`}
          aria-hidden="true"
        >
          <Music className="w-5 h-5" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h4 className="font-semibold text-sm text-[#111113] dark:text-[#F6F5F1] line-clamp-1 leading-snug">
          {playlist.title}
        </h4>
        <p className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate mt-0.5 tabular-nums">
          {playlist.tracks?.length || playlist.trackCount} parça · {playlist.duration}
        </p>
      </div>
    </div>

    {/* Bottom Row: Action & Delete */}
    <div className="pt-2.5 mt-2.5 border-t border-[#E6E4DF] dark:border-white/[0.06] flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {isPlaying ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay && onPlay(playlist);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-[#16A34A] dark:text-[#22C55E] border border-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Aktif</span>
          </button>
        ) : (
          onPlay && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlay(playlist);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#111113] dark:hover:bg-white hover:text-white dark:hover:text-[#121210] text-[#111113] dark:text-[#F6F5F1] font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Çal</span>
            </button>
          )
        )}
      </div>

      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(playlist.id);
          }}
          className="p-1.5 rounded-lg text-[#63636B] dark:text-[#ABA79E] hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
          title="Listeyi Kaldır"
          aria-label="Listeyi Kaldır"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  </div>
));

const FavoriteSongRowItem = React.memo<{
  song: Song;
  formattedDuration: string;
  onPlay?: (song: Song) => void;
  onToggleFavorite?: (song: Song) => void;
}>(({ song, formattedDuration, onPlay, onToggleFavorite }) => (
  <div
    onClick={() => onPlay && onPlay(song)}
    className="p-2.5 flex items-center justify-between gap-3 group cursor-pointer rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.08] hover:border-[#111113]/25 dark:hover:border-white/25 hover:bg-[#FAF9F6] dark:hover:bg-[#272522] shadow-[0_4px_20px_rgba(17,17,19,0.04)] dark:shadow-none transition"
  >
    <div className="flex items-center gap-3 min-w-0">
      {song.coverUrl ? (
        <img
          src={song.coverUrl}
          alt={song.title}
          loading="lazy"
          decoding="async"
          className="w-11 h-11 rounded-xl object-cover shrink-0 bg-[#F1EFEA] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08]"
        />
      ) : (
        <div className="w-11 h-11 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] flex items-center justify-center text-[#63636B] dark:text-[#ABA79E] shrink-0 border border-[#E6E4DF] dark:border-white/[0.08]">
          <Music className="w-4 h-4" />
        </div>
      )}
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[#111113] dark:text-[#F6F5F1] truncate group-hover:text-[#111113] dark:group-hover:text-[#F6F5F1] transition">
          {song.title}
        </div>
        <div className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate mt-0.5">
          {song.artist} {song.album ? `· ${song.album}` : ''}
        </div>
      </div>
    </div>

    <div className="flex items-center gap-2 shrink-0">
      <span className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums">
        {formattedDuration}
      </span>
      {onToggleFavorite && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(song);
          }}
          className="p-2 text-rose-500 hover:text-rose-400 transition cursor-pointer"
          title="Favorilerden Çıkar"
        >
          <Heart className="w-4 h-4 fill-current" />
        </button>
      )}
    </div>
  </div>
));

const FavoriteArtistRowItem = React.memo<{
  artistName: string;
  avatarInfo: { url?: string; gradient?: string; initials?: string };
  onStartRadio?: (name: string) => void;
  onToggleFavorite?: (name: string) => void;
}>(({ artistName, avatarInfo, onStartRadio, onToggleFavorite }) => (
  <div className="p-2.5 flex items-center justify-between gap-3 group rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.08] hover:border-[#111113]/25 dark:hover:border-white/25 shadow-[0_4px_20px_rgba(17,17,19,0.04)] dark:shadow-none transition">
    <div className="flex items-center gap-3 min-w-0">
      {avatarInfo.url ? (
        <img
          src={avatarInfo.url}
          alt={artistName}
          loading="lazy"
          decoding="async"
          className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-[#E6E4DF] dark:ring-white/10 bg-[#F1EFEA] dark:bg-[#272522]"
        />
      ) : (
        <div
          className={`avatar-circle w-11 h-11 rounded-xl bg-gradient-to-tr ${avatarInfo.gradient || 'from-zinc-700 to-zinc-900'} flex items-center justify-center text-white font-bold text-xs shrink-0 border border-white/15 relative overflow-hidden`}
        >
          <span className="relative z-10">{avatarInfo.initials}</span>
        </div>
      )}
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[#111113] dark:text-[#F6F5F1] truncate flex items-center gap-1.5">
          <span className="truncate">{artistName}</span>
          <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-[#22C55E] shrink-0" title="Doğrulanmış Sanatçı" />
        </div>
        <div className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate mt-0.5">
          Kişisel Radyo Hazır
        </div>
      </div>
    </div>

    <div className="flex items-center gap-1.5 shrink-0">
      {onStartRadio && (
        <button
          type="button"
          onClick={() => onStartRadio(artistName)}
          className="px-3 py-1.5 min-h-[36px] rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#111113] dark:hover:bg-white dark:hover:text-[#121210] text-[#111113] dark:text-[#F6F5F1] hover:text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer active:scale-95"
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Radyo</span>
        </button>
      )}
      {onToggleFavorite && (
        <button
          type="button"
          onClick={() => onToggleFavorite(artistName)}
          className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#63636B] dark:text-[#ABA79E] hover:text-rose-500 transition cursor-pointer active:scale-95"
          title="Kaldır"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  </div>
));

const SubscribedChannelRowItem = React.memo<{
  channel: SubscribedChannelDetail;
  isAlreadyInFavorites: boolean;
  onStartRadio?: (name: string) => void;
  onToggleFavorite?: (name: string) => void;
  onAddFavorite?: (name: string) => void;
}>(({ channel, isAlreadyInFavorites, onStartRadio, onToggleFavorite, onAddFavorite }) => (
  <div className="py-3 flex items-center justify-between gap-3 group">
    <div className="flex items-center gap-3.5 min-w-0">
      {channel.thumbnailUrl ? (
        <img
          src={channel.thumbnailUrl}
          alt={channel.name}
          loading="lazy"
          decoding="async"
          className="w-10 h-10 rounded-full object-cover shrink-0 bg-zinc-900 border border-white/[0.08]"
        />
      ) : (
        <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white font-semibold text-sm shrink-0">
          {channel.name.charAt(0).toUpperCase()}
        </div>
      )}

      <div className="min-w-0">
        <div className="text-sm font-medium text-white truncate">
          {channel.name}
        </div>
        <div className="text-xs text-zinc-500 truncate mt-0.5">
          {channel.isMusicArtist ? 'Müzik Sanatçısı' : 'Kanal'} · {channel.reason}
        </div>
      </div>
    </div>

    <div className="flex items-center gap-2 shrink-0">
      {channel.isMusicArtist && onStartRadio && (
        <button
          type="button"
          onClick={() => onStartRadio(channel.name)}
          className="px-3 py-1.5 min-h-[36px] rounded-xl bg-white/[0.05] hover:bg-[var(--m3-tonal-primary,#D8EE78)] text-[#F6F5F1] hover:text-[#161B06] text-xs font-medium transition flex items-center gap-1.5 cursor-pointer active:scale-95"
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Radyo</span>
        </button>
      )}

      {isAlreadyInFavorites ? (
        <button
          type="button"
          onClick={() => onToggleFavorite && onToggleFavorite(channel.name)}
          className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-xs font-medium transition cursor-pointer active:scale-95"
          title="Sanatçılarımdan Kaldır"
        >
          Listede Ekli
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onAddFavorite && onAddFavorite(channel.name)}
          className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white border border-white/[0.08] text-xs font-medium transition cursor-pointer active:scale-95"
          title="Sanatçılarıma Ekle"
        >
          + Ekle
        </button>
      )}
    </div>
  </div>
));

export const ProfileTab: React.FC<Props> = React.memo(({
  userProfile,
  onUpdatePrivacyMode,
  onOpenSongPicker,
  onUpdateAvatar,
  syncedPlaylists = [],
  onPlayPlaylist,
  onSyncTaste,
  onImportPlaylist,
  onDeletePlaylist,
  favoriteSongs = [],
  onToggleFavoriteSong,
  favoriteArtists = [],
  subscribedChannels = [],
  onToggleFavoriteArtist,
  onAddFavoriteArtist,
  onPlaySong,
  onPlaySongsList,
  onStartArtistRadio,
  isGoogleAuthenticated = false,
  hasActiveYouTubeToken = false,
  isGoogleLoading = false,
  onGoogleSignIn,
  onGoogleSignOut,
  googleUser = null,
  onUpdateAccount,
  onUpdateBio,
  onUpdateCity,
  syncDiagnosticError = null,
  onClearSyncError,
  dynamicToneEnabled = true,
  onToggleDynamicTone,
  onLoadPopularCollection,
  onLogout,
  blockedUserIds = [],
  onUnblockUser,
  onDeleteAccount,
  shouldOpenSettings = false,
  onConsumeOpenSettings,
  onPickSongForSignatureSlot,
  signatureVitrinVersion = 0,
}) => {
  const [profileSection, setProfileSection] = useState<'library' | 'insights'>('library');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocType | null>(null);
  const [settingsTab, setSettingsTab] = useState<'profile' | 'account'>('profile');
  const [showStoryCardModal, setShowStoryCardModal] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const deleteConfirmRef = useRef<HTMLDivElement>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  useEffect(() => {
    if (!deleteConfirmOpen) return;
    const id = window.setTimeout(() => {
      deleteConfirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [deleteConfirmOpen]);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [viewingPlaylist, setViewingPlaylist] = useState<UserPlaylist | null>(null);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [playlistUrlInput, setPlaylistUrlInput] = useState('');
  const [isImportingPlaylistUrl, setIsImportingPlaylistUrl] = useState(false);
  const [playlistImportError, setPlaylistImportError] = useState<string | null>(null);
  const [tempName, setTempName] = useState(userProfile.youtubeAccount?.name || userProfile.name);
  const [tempEmail, setTempEmail] = useState(
    userProfile.youtubeAccount?.email || userProfile.email || ''
  );
  const [tempHandle, setTempHandle] = useState(
    userProfile.youtubeAccount?.handle ||
      (userProfile.name ? `@${userProfile.name.toLowerCase().replace(/[^a-z0-9]/g, '')}` : '@muziksever')
  );
  const [tempBio, setTempBio] = useState(userProfile.bio);
  const [tempCity, setTempCity] = useState(userProfile.city);

  // Live External Player Sync states (only shown when a channel is actually active/configured)
  const [externalChannels, setExternalChannels] = useState<ExternalSyncChannelStatus>(() =>
    externalSyncService.getChannelStatus()
  );
  const [spotifyConnecting, setSpotifyConnecting] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);

  const hasConfiguredSpotifyOAuth = Boolean(getConfiguredSpotifyClientId().trim());
  const showExternalSyncSection =
    externalChannels.spotifyConnected ||
    externalChannels.chromeExtensionConnected ||
    externalChannels.mobileBridgeLive ||
    hasConfiguredSpotifyOAuth;

  useEffect(() => {
    const unsub = externalSyncService.subscribe((snapshot) => {
      setExternalChannels(snapshot.channels);
    });
    return unsub;
  }, []);

  const handleImportPlaylistLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = playlistUrlInput.trim();
    if (!raw || !onImportPlaylist || isImportingPlaylistUrl) return;
    triggerHaptic(16);
    setPlaylistImportError(null);
    setIsImportingPlaylistUrl(true);
    try {
      const ok = await onImportPlaylist(raw);
      if (ok) {
        setPlaylistUrlInput('');
        setToastNotice('Çalma listesi kütüphanene eklendi.');
        window.setTimeout(() => setToastNotice(null), 3000);
      } else {
        setPlaylistImportError('Liste çözümlenemedi. Geçerli bir YouTube / YouTube Music çalma listesi linki gir.');
      }
    } catch {
      setPlaylistImportError('Çalma listesi eklenirken bir hata oluştu.');
    } finally {
      setIsImportingPlaylistUrl(false);
    }
  };

  const handleConnectSpotify = async () => {
    triggerHaptic(15);
    setSpotifyError(null);
    const activeClientId = getConfiguredSpotifyClientId().trim();
    if (!activeClientId) return;
    setSpotifyConnecting(true);
    try {
      await spotifySyncService.connect(activeClientId);
      setToastNotice('Spotify canlı takip bağlandı.');
      window.setTimeout(() => setToastNotice(null), 3000);
    } catch (err: any) {
      setSpotifyError(err?.message || 'Spotify bağlantısı kurulamadı.');
    } finally {
      setSpotifyConnecting(false);
    }
  };

  const handleDisconnectSpotify = () => {
    triggerHaptic(12);
    spotifySyncService.disconnect();
    setSpotifyError(null);
    setToastNotice('Spotify canlı takip bağlantısı kesildi.');
    window.setTimeout(() => setToastNotice(null), 2600);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!onDeleteAccount || deleteConfirmText.trim().toUpperCase() !== 'SIL') return;
    setIsDeletingAccount(true);
    setDeleteAccountError(null);
    const res = await onDeleteAccount();
    setIsDeletingAccount(false);
    if (!res.ok) {
      setDeleteAccountError(res.error || 'Hesap silinemedi, tekrar deneyin.');
      return;
    }
    setDeleteConfirmOpen(false);
    setShowSettingsModal(false);
  };

  const handleLoadPopularCollection = () => {
    triggerHaptic(25);
    if (onLoadPopularCollection) {
      onLoadPopularCollection();
      return;
    }
    const samplePls: UserPlaylist[] = [
      {
        id: 'pl-turkce-rock-klasikler',
        title: 'Türkçe Rock & Grunge Frekansları',
        description: 'Duman, Mor ve Ötesi, Teoman ve döneme damgasını vuran kült riff’ler.',
        coverUrl: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=500&auto=format&fit=crop&q=80',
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
        coverUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80',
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
        coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80',
        trackCount: 3,
        duration: '10:50',
        genre: 'Akustik & Lo-Fi',
        source: 'custom',
        tracks: [SAMPLE_SONGS[4], SAMPLE_SONGS[0], SAMPLE_SONGS[3]],
        isFavorite: false,
        updatedAt: 'Az önce',
      },
    ];
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('lisphere_user_playlists', JSON.stringify(samplePls));
      localStorage.setItem('lisphere_user_favorite_songs', JSON.stringify(SAMPLE_SONGS.slice(0, 4)));
    }
    setToastNotice('Popüler Türkçe Rock & Alternatif koleksiyonu kütüphanene eklendi.');
    setTimeout(() => setToastNotice(null), 3500);
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationStatusMessage, setLocationStatusMessage] = useState<string | null>(null);
  const [isAutoLocation, setIsAutoLocation] = useState(() => getSavedLocation().isAuto);
  const [manualCityInput, setManualCityInput] = useState(userProfile.city);
  const [geoPermissionState, setGeoPermissionState] = useState<GeolocationPermissionStatus>('prompt');

  React.useEffect(() => {
    checkGeolocationPermissionState().then((state) => {
      setGeoPermissionState(state);
    });
  }, [showLocationModal, showSettingsModal]);

  const handleDetectLiveLocation = async (): Promise<UserLocation | null> => {
    setIsDetectingLocation(true);
    setLocationStatusMessage(null);
    try {
      const res = await requestNativeGpsLocation();
      const loc = res.location;
      setGeoPermissionState(res.permissionState);
      setIsAutoLocation(true);
      setTempCity(loc.fullLocation);
      setManualCityInput(loc.fullLocation);
      if (onUpdateCity) {
        onUpdateCity(loc.fullLocation);
      }
      const label = res.gpsGranted
        ? `Cihaz GPS izni doğrulandı ve konum güncellendi: ${loc.fullLocation}`
        : res.errorReason
        ? `${res.errorReason} (${loc.fullLocation})`
        : `Şebeke/IP ile algılandı: ${loc.fullLocation}`;
      setLocationStatusMessage(label);
      setTimeout(() => setLocationStatusMessage(null), 6000);
      return loc;
    } catch (err: any) {
      setLocationStatusMessage(err?.message || 'Konum alınamadı.');
      return null;
    } finally {
      setIsDetectingLocation(false);
    }
  };

  const handleDetectIpLocation = async (): Promise<UserLocation | null> => {
    setIsDetectingLocation(true);
    setLocationStatusMessage(null);
    try {
      const loc = await detectLocationByIP();
      setIsAutoLocation(true);
      setTempCity(loc.fullLocation);
      setManualCityInput(loc.fullLocation);
      if (onUpdateCity) {
        onUpdateCity(loc.fullLocation);
      }
      setLocationStatusMessage(`Şebeke/IP ile konum belirlendi: ${loc.fullLocation}`);
      setTimeout(() => setLocationStatusMessage(null), 4500);
      return loc;
    } catch {
      setLocationStatusMessage('Şebeke konumu tespit edilemedi.');
      return null;
    } finally {
      setIsDetectingLocation(false);
    }
  };

  const handleSaveManualLocation = (cityToSave: string) => {
    const loc = setManualLocation(cityToSave);
    setIsAutoLocation(false);
    setTempCity(loc.fullLocation);
    setManualCityInput(loc.fullLocation);
    if (onUpdateCity) {
      onUpdateCity(loc.fullLocation);
    }
    setShowLocationModal(false);
  };

  const [draftAvatar, setDraftAvatar] = useState<string | null>(() => {
    if (userProfile.avatarUrl) return userProfile.avatarUrl;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('lisphere_user_avatar') || null;
    }
    return null;
  });
  const tempAvatarUrl = draftAvatar;

  React.useEffect(() => {
    setDraftAvatar(userProfile.avatarUrl || null);
  }, [userProfile.avatarUrl]);

  const applyAvatarImmediately = (newUrl: string | null) => {
    setDraftAvatar(newUrl);
    userProfile.avatarUrl = newUrl || undefined;
    if (typeof window !== 'undefined') {
      if (newUrl) {
        localStorage.setItem('lisphere_user_avatar', newUrl);
      } else {
        localStorage.removeItem('lisphere_user_avatar');
      }
    }
    if (onUpdateAvatar) {
      onUpdateAvatar(newUrl);
    }
  };

  const [activeLibraryTab, setActiveLibraryTab] = useState<'playlists' | 'favorites' | 'artists'>('playlists');
  const [visiblePlaylistsLimit, setVisiblePlaylistsLimit] = useState<number>(15);
  const [visibleFavoritesLimit, setVisibleFavoritesLimit] = useState<number>(15);
  const [visibleArtistsLimit, setVisibleArtistsLimit] = useState<number>(15);
  const [visibleChannelsLimit, setVisibleChannelsLimit] = useState<number>(15);
  const [artistFilterMode, setArtistFilterMode] = useState<'music_only' | 'all_channels'>('music_only');
  const [librarySearchQuery, setLibrarySearchQuery] = useState('');
  const [playlistModalSearch, setPlaylistModalSearch] = useState('');
  const [newArtistName, setNewArtistName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Automatic 256x256 center-cropped canvas compression before saving avatar to localStorage
  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!rawDataUrl) return;
      const img = new Image();
      img.onload = () => {
        try {
          const targetSize = 256;
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            applyAvatarImmediately(rawDataUrl);
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = Math.max(0, (img.width - minSide) / 2);
          const sy = Math.max(0, (img.height - minSide) / 2);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          applyAvatarImmediately(compressed);
        } catch {
          applyAvatarImmediately(rawDataUrl);
        }
      };
      img.onerror = () => {
        applyAvatarImmediately(rawDataUrl);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSyncYouTubeLibrary = async () => {
    setIsSyncingNow(true);
    if (onClearSyncError) onClearSyncError();
    try {
      if (hasActiveYouTubeToken && onSyncTaste) {
        await onSyncTaste();
      } else if (onGoogleSignIn) {
        await onGoogleSignIn();
      } else if (onSyncTaste) {
        await onSyncTaste();
      }
    } catch (err: any) {
      console.error('Senkronizasyon hatası:', err);
    } finally {
      setIsSyncingNow(false);
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const [weeklyFilter, setWeeklyFilter] = useState<'all' | 'genres' | 'artists'>('all');

  const [activePlayingPlaylistId, setActivePlayingPlaylistId] = useState<string | null>(null);
  const [artistPortraitMap, setArtistPortraitMap] = useState<Record<string, string>>({});

  // Sanitize favorite artists via strict Whitelist-First filter against ALL user library tracks
  const allUserLibraryTracks = useMemo(
    () => [...favoriteSongs, ...syncedPlaylists.flatMap((p) => p.tracks || [])],
    [favoriteSongs, syncedPlaylists]
  );

  // Side effect belongs in useEffect (never in render/useMemo)
  React.useEffect(() => {
    purgeNonMusicFromLocalStorage(favoriteSongs, syncedPlaylists);
  }, [favoriteSongs, syncedPlaylists]);

  // Unified Escape key dismiss for all ProfileTab inline modals
  useEffect(() => {
    const anyModalOpen =
      showSettingsModal || showLocationModal || showStoryCardModal || Boolean(viewingPlaylist);
    if (!anyModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showStoryCardModal) setShowStoryCardModal(false);
      else if (showSettingsModal) setShowSettingsModal(false);
      else if (showLocationModal) setShowLocationModal(false);
      else if (viewingPlaylist) setViewingPlaylist(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showSettingsModal, showLocationModal, showStoryCardModal, viewingPlaylist]);

  const sanitizedFavoriteArtists = useMemo(
    () => cleanNonMusicArtists(favoriteArtists, allUserLibraryTracks),
    [favoriteArtists, allUserLibraryTracks]
  );

  const filteredMusicArtists = useMemo(() => {
    const q = librarySearchQuery.trim().toLowerCase();
    if (!q) return sanitizedFavoriteArtists;
    return sanitizedFavoriteArtists.filter((a: string) => a.toLowerCase().includes(q));
  }, [sanitizedFavoriteArtists, librarySearchQuery]);

  const filteredSubscribedChannels = useMemo(() => {
    const q = librarySearchQuery.trim().toLowerCase();
    if (!q) return subscribedChannels;
    return subscribedChannels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) || ch.rawTitle.toLowerCase().includes(q)
    );
  }, [subscribedChannels, librarySearchQuery]);

  const getArtistAvatarInfo = (artistName: string) => {
    const lower = artistName.trim().toLowerCase();
    if (artistPortraitMap[lower]) {
      return { url: artistPortraitMap[lower] };
    }
    const matchedChannel = subscribedChannels.find(
      (c) => c.name.toLowerCase() === lower || c.rawTitle.toLowerCase() === lower
    );
    if (matchedChannel?.thumbnailUrl) {
      return { url: matchedChannel.thumbnailUrl };
    }
    const matchedSong = favoriteSongs.find((s) => s.artist.toLowerCase() === lower);
    if (matchedSong?.coverUrl) {
      return { url: matchedSong.coverUrl };
    }
    const matchedSample = SAMPLE_SONGS.find((s) => s.artist.toLowerCase() === lower);
    if (matchedSample?.coverUrl) {
      return { url: matchedSample.coverUrl };
    }
    for (const pl of syncedPlaylists) {
      const track = pl.tracks?.find((t) => t.artist.toLowerCase() === lower);
      if (track?.coverUrl) {
        return { url: track.coverUrl };
      }
    }
    const gradients = [
      'from-emerald-900 to-zinc-950',
      'from-stone-800 to-stone-950',
      'from-cyan-900 to-zinc-950',
      'from-zinc-700 to-zinc-950',
      'from-rose-900 to-zinc-950',
      'from-neutral-800 to-stone-950',
    ];
    let sum = 0;
    for (let i = 0; i < artistName.length; i++) {
      sum += artistName.charCodeAt(i);
    }
    const grad = gradients[sum % gradients.length];
    const words = artistName.split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? (words[0][0] + words[1][0]).toUpperCase()
        : artistName.substring(0, 2).toUpperCase();
    return { gradient: grad, initials };
  };

  // Live Real-Time Listening History subscribed to lisphere_play_history
  const [playHistory, setPlayHistory] = useState<ListeningHistoryStore>(() => getListeningHistory());

  React.useEffect(() => {
    return subscribeListeningHistory(setPlayHistory);
  }, []);

  const liveWeeklyHistory = useMemo(
    () => computeWeeklyHistoryStats(playHistory),
    [playHistory]
  );

  // Authentic library tracks synced by user (memoized to prevent per-render recomputation)
  const allWeeklyTracks = allUserLibraryTracks;

  const {
    hasRealListeningData,
    sortedWeeklyGenres,
    sortedWeeklyArtists,
    topGenreName,
    topArtistName,
    weeklyPersona,
    weeklyPersonaDesc,
    weeklyAnthemSong,
  } = useMemo(() => {
    const hasHistoryPlays =
      liveWeeklyHistory.weeklySeconds > 0 || liveWeeklyHistory.weeklyScrobbles > 0;
    const hasSyncedLibraryData =
      allWeeklyTracks.length > 0 || sanitizedFavoriteArtists.length > 0;
    const hasRealData = hasHistoryPlays || hasSyncedLibraryData;

    const genreTally = new Map<string, number>();
    if (liveWeeklyHistory.topGenres.length > 0) {
      liveWeeklyHistory.topGenres.forEach((g) => {
        const canonical = canonicalizeGenreLabel(g.genre) || g.genre.trim();
        if (!canonical) return;
        const weight = Math.max(1, g.plays || Math.ceil(g.seconds / 15));
        genreTally.set(canonical, (genreTally.get(canonical) || 0) + weight);
      });
    }
    if (allWeeklyTracks.length > 0) {
      allWeeklyTracks.forEach((track) => {
        const resolvedGenre = resolveSongGenre(track);
        if (resolvedGenre) {
          genreTally.set(resolvedGenre, (genreTally.get(resolvedGenre) || 0) + 1);
        }
      });
    }

    const genreColorPalette = [
      {
        bar: 'bg-lime-400',
        glow: 'shadow-[0_0_12px_rgba(163,230,53,0.35)]',
        text: 'text-lime-300',
        dot: 'bg-lime-400',
        badge: 'bg-lime-400/10 text-lime-400 border-lime-400/20',
      },
      {
        bar: 'bg-cyan-400',
        glow: 'shadow-[0_0_12px_rgba(34,211,238,0.35)]',
        text: 'text-cyan-300',
        dot: 'bg-cyan-400',
        badge: 'bg-cyan-400/10 text-cyan-400 border-cyan-400/20',
      },
      {
        bar: 'bg-amber-300',
        glow: 'shadow-[0_0_12px_rgba(251,191,36,0.35)]',
        text: 'text-[#D8EE78]',
        dot: 'bg-amber-300',
        badge: 'bg-amber-300/10 text-[#D8EE78] border-amber-300/20',
      },
      {
        bar: 'bg-rose-400',
        glow: 'shadow-[0_0_12px_rgba(251,113,133,0.35)]',
        text: 'text-rose-300',
        dot: 'bg-rose-400',
        badge: 'bg-rose-400/10 text-rose-400 border-rose-400/20',
      },
      {
        bar: 'bg-teal-300',
        glow: 'shadow-[0_0_12px_rgba(192,132,252,0.35)]',
        text: 'text-teal-300',
        dot: 'bg-teal-300',
        badge: 'bg-teal-400/10 text-teal-300 border-teal-400/20',
      },
    ];

    const topGenreBuckets = Array.from(genreTally.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([genre, count]) => ({ genre, count, weight: count }));

    const genres = allocateRoundedPercentages(topGenreBuckets).map((item, idx) => ({
      genre: item.genre,
      count: item.count,
      percentage: item.percentage,
      palette: genreColorPalette[idx % genreColorPalette.length],
    }));

    const artistTally = new Map<string, { count: number; playedSeconds: number; sampleSong?: Song }>();
    liveWeeklyHistory.topArtists.forEach((a) => {
      const cleanName = a.name.trim();
      if (!cleanName || cleanName === 'Bilinmeyen Sanatçı') return;
      const sampleRec = a.sampleTrack;
      const sampleSong: Song | undefined = sampleRec
        ? {
            id: sampleRec.id,
            title: sampleRec.title,
            artist: sampleRec.artist,
            album: sampleRec.album || 'Tekli',
            genre: sampleRec.genre,
            rawMediaTitle: `${sampleRec.artist} - ${sampleRec.title}`,
            coverUrl: sampleRec.coverUrl,
            coverGradient: sampleRec.coverGradient || 'from-stone-700 to-stone-950',
            durationSeconds: sampleRec.durationSeconds || 210,
            bpm: 118,
            keyNote: 'Am',
            catalogNumber: 'LS-LIVE',
            timelineMarkers: [],
            audioUrl: sampleRec.audioUrl,
            youtubeVideoId: sampleRec.youtubeVideoId,
            releaseYear: new Date().getFullYear(),
            soundType: 'indie',
          }
        : undefined;
      artistTally.set(cleanName, {
        count: Math.max(1, a.plays || Math.ceil(a.seconds / 15)),
        playedSeconds: a.seconds,
        sampleSong,
      });
    });

    // Batch-sanitize unique track artists once (O(N) instead of O(N^2))
    const uniqueRawTrackArtists: string[] = [];
    const seenRawArtist = new Set<string>();
    for (const track of allWeeklyTracks) {
      const a = track.artist?.trim();
      if (a && a !== 'YouTube Music' && a !== 'Bilinmeyen Sanatçı' && !seenRawArtist.has(a)) {
        seenRawArtist.add(a);
        uniqueRawTrackArtists.push(a);
      }
    }
    const cleanTrackArtistSet = new Set(
      cleanNonMusicArtists(uniqueRawTrackArtists, allWeeklyTracks).map((x) => x.toLowerCase())
    );

    allWeeklyTracks.forEach((track) => {
      const a = track.artist?.trim();
      if (a && cleanTrackArtistSet.has(a.toLowerCase())) {
        const existing = artistTally.get(a) || { count: 0, playedSeconds: 0 };
        artistTally.set(a, {
          count: existing.count + 1,
          playedSeconds: existing.playedSeconds,
          sampleSong: existing.sampleSong || track,
        });
      }
    });

    sanitizedFavoriteArtists.forEach((a) => {
      const clean = a.trim();
      if (!clean) return;
      const existing = artistTally.get(clean) || { count: 0, playedSeconds: 0 };
      artistTally.set(clean, {
        ...existing,
        count: existing.count + 2,
      });
    });

    const artists = Array.from(artistTally.entries())
      .sort((a, b) => b[1].playedSeconds - a[1].playedSeconds || b[1].count - a[1].count)
      .slice(0, 5)
      .map(([artist, data], idx) => ({
        rank: idx + 1,
        name: artist,
        tracksCount: data.count,
        playedSeconds: data.playedSeconds,
        sampleSong: data.sampleSong,
      }));

    const topGenre = genres[0]?.genre || 'Henüz belirlenmedi';
    const topArtist = artists[0]?.name || 'Henüz yok';

    let persona = 'Yeni Frekans Kaşifi';
    let personaDesc = 'Dinlediğin her parça ile müzikal auran canlı olarak şekilleniyor.';
    if (hasRealData) {
      persona = 'Eklektik Kaşif';
      personaDesc = 'Farklı müzikal dönemler ve soundlar arasında sezgisel bir denge kuruyor.';
      const lowerTop = topGenre.toLowerCase();
      if (lowerTop.includes('anadolu')) {
        persona = 'Anadolu Saykodelik';
        personaDesc = 'Geleneksel motifler ile modern psikedelik rock tınılarının kusursuz uyumu.';
      } else if (lowerTop.includes('rock') || lowerTop.includes('grunge')) {
        persona = 'Gece Rockerı';
        personaDesc = 'Gitar rifleri, analog davul vuruşları ve yüksek dinamizmli parçalar bu hafta zirvede.';
      } else if (lowerTop.includes('synth') || lowerTop.includes('wave') || lowerTop.includes('elektronik')) {
        persona = 'Synthwave Gezgini';
        personaDesc = 'Analog synth tınıları ve retro fütürist melodiler bu haftaki odaklanma akışını oluşturdu.';
      } else if (lowerTop.includes('indie') || lowerTop.includes('alternatif')) {
        persona = 'İndie Melankolisti';
        personaDesc = 'Derin lirikler, lo-fi dokular ve bağımsız alternatif melodiler bu hafta başrolde.';
      } else if (lowerTop.includes('akustik') || lowerTop.includes('lo-fi')) {
        persona = 'Akustik Gece Yolcusu';
        personaDesc = 'Sakin analog tınılar, sıcak vokaller ve odaklanma ritimleri bu haftanın imzası.';
      }
    }

    const topPlayedRecord = liveWeeklyHistory.topTracks[0]?.record;
    const topPlayedSong: Song | undefined = topPlayedRecord
      ? {
          id: topPlayedRecord.id,
          title: topPlayedRecord.title,
          artist: topPlayedRecord.artist,
          album: topPlayedRecord.album || 'Tekli',
          genre: topPlayedRecord.genre,
          rawMediaTitle: `${topPlayedRecord.artist} - ${topPlayedRecord.title}`,
          coverUrl: topPlayedRecord.coverUrl,
          coverGradient: topPlayedRecord.coverGradient || 'from-stone-700 to-stone-950',
          durationSeconds: topPlayedRecord.durationSeconds || 210,
          bpm: 118,
          keyNote: 'Am',
          catalogNumber: 'LS-LIVE',
          timelineMarkers: [],
          audioUrl: topPlayedRecord.audioUrl,
          youtubeVideoId: topPlayedRecord.youtubeVideoId,
          releaseYear: new Date().getFullYear(),
          soundType: 'indie',
        }
      : undefined;

    const anthemSong: Song | undefined =
      topPlayedSong ||
      favoriteSongs[0] ||
      allWeeklyTracks[0] ||
      artists[0]?.sampleSong;

    return {
      hasRealListeningData: hasRealData,
      sortedWeeklyGenres: genres,
      sortedWeeklyArtists: artists,
      topGenreName: topGenre,
      topArtistName: topArtist,
      weeklyPersona: persona,
      weeklyPersonaDesc: personaDesc,
      weeklyAnthemSong: anthemSong,
    };
  }, [liveWeeklyHistory, allWeeklyTracks, sanitizedFavoriteArtists, favoriteSongs]);

  // 100% Authentic Weekly Duration & Scrobble Counters (zero synthetic 22 saat / 1071 fallback)
  const weeklyScrobbleCount = liveWeeklyHistory.weeklyScrobbles;
  const weeklyTotalSeconds = liveWeeklyHistory.weeklySeconds;
  const weeklyHours = Math.floor(weeklyTotalSeconds / 3600);
  const weeklyRemainingMinutes = Math.floor((weeklyTotalSeconds % 3600) / 60);
  const weeklyRemainingSeconds = Math.floor(weeklyTotalSeconds % 60);

  const isDefaultTemplateSongId = (id?: string) =>
    id === 'song-duman' ||
    id === 'song-morveotesi' ||
    id === 'song-arctic' ||
    id === 'song-jakuzi' ||
    id === 'song-teoman' ||
    id === 'song-shepastaway';

  // Top 4 Signature Tracks Showcase (100% real user history & connected library — ZERO SAMPLE_SONGS fallback)
  const signatureTop4Tracks: Song[] = useMemo(() => {
    const historySongs: Song[] = liveWeeklyHistory.topTracks
      .map(({ record }) => ({
        id: record.id,
        title: record.title,
        artist: record.artist,
        album: record.album || 'Tekli',
        genre: record.genre,
        rawMediaTitle: `${record.artist} - ${record.title}`,
        coverUrl: record.coverUrl,
        coverGradient: record.coverGradient || 'from-zinc-700 to-zinc-900',
        durationSeconds: record.durationSeconds || 210,
        bpm: 118,
        keyNote: 'Am',
        catalogNumber: 'LS-LIVE',
        timelineMarkers: [],
        audioUrl: record.audioUrl,
        youtubeVideoId: record.youtubeVideoId,
        releaseYear: new Date().getFullYear(),
        soundType: 'indie' as const,
      }))
      .filter((t) => !isDefaultTemplateSongId(t.id));

    const realFavorites = favoriteSongs.filter((t) => t && !isDefaultTemplateSongId(t.id));
    const realWeekly = allWeeklyTracks.filter((t) => t && !isDefaultTemplateSongId(t.id));
    const pool = [...historySongs, ...realFavorites, ...realWeekly];
    const seen = new Set<string>();
    const top4: Song[] = [];
    for (const track of pool) {
      if (!track || !track.title) continue;
      const key = `${track.title.toLowerCase()}::${(track.artist || '').toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        top4.push(track);
      }
      if (top4.length >= 4) break;
    }
    return top4;
  }, [liveWeeklyHistory.topTracks, favoriteSongs, allWeeklyTracks]);

  // User-customized Top 4 Vitrin Tracks (persisted to LocalStorage)
  const [customTop4Tracks, setCustomTop4Tracks] = useState<(Song | null)[]>(() => {
    try {
      const saved = localStorage.getItem('lisphere_custom_top4_vitrin');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 4) {
          return parsed.map((item) =>
            item && !isDefaultTemplateSongId(item.id) ? item : null
          );
        }
      }
    } catch {}
    return [null, null, null, null];
  });

  // Sync customTop4Tracks whenever updated via global SongPickerModal
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem('lisphere_custom_top4_vitrin');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 4) {
          setCustomTop4Tracks(parsed);
          return;
        }
      }
      setCustomTop4Tracks([null, null, null, null]);
    } catch {}
  }, [signatureVitrinVersion]);

  const [editingTop4Slot, setEditingTop4Slot] = useState<number | null>(null);
  const [top4SearchQuery, setTop4SearchQuery] = useState('');

  // Combined Top 4 Vitrin Tracks: Custom pinned -> Real history/library -> Empty slot (null)
  const displayedTop4Tracks: (Song | null)[] = useMemo(() => {
    const usedKeys = new Set<string>();
    const result: (Song | null)[] = [null, null, null, null];

    for (let i = 0; i < 4; i++) {
      const pinned = customTop4Tracks[i];
      if (pinned && pinned.title) {
        result[i] = pinned;
        usedKeys.add(`${pinned.title.toLowerCase()}::${(pinned.artist || '').toLowerCase()}`);
      }
    }

    let fallbackCursor = 0;
    for (let i = 0; i < 4; i++) {
      if (result[i]) continue;
      while (fallbackCursor < signatureTop4Tracks.length) {
        const candidate = signatureTop4Tracks[fallbackCursor++];
        const key = `${candidate.title.toLowerCase()}::${(candidate.artist || '').toLowerCase()}`;
        if (!usedKeys.has(key)) {
          result[i] = candidate;
          usedKeys.add(key);
          break;
        }
      }
    }

    return result;
  }, [customTop4Tracks, signatureTop4Tracks]);

  // Combined catalog of user's real songs for fallback vitrin modal
  const allAvailableSongsForVitrin: Song[] = useMemo(() => {
    const combined = [
      ...favoriteSongs,
      ...(syncedPlaylists || []).flatMap((p) => p.tracks || []),
      ...allWeeklyTracks,
    ];
    const seen = new Set<string>();
    const list: Song[] = [];
    for (const s of combined) {
      if (!s || !s.title || isDefaultTemplateSongId(s.id)) continue;
      const key = `${s.title.toLowerCase()}::${(s.artist || '').toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(s);
      }
    }
    return list;
  }, [favoriteSongs, syncedPlaylists, allWeeklyTracks]);

  const handleAssignSongToTop4Slot = (song: Song, slotIndex: number) => {
    triggerHaptic(20);
    const updated = [...customTop4Tracks];
    updated[slotIndex] = song;
    setCustomTop4Tracks(updated);
    try {
      localStorage.setItem('lisphere_custom_top4_vitrin', JSON.stringify(updated));
    } catch {}
    setEditingTop4Slot(null);
    setTop4SearchQuery('');
    setToastNotice(`"${song.title}" #${slotIndex + 1} vitrinine atandı.`);
    setTimeout(() => setToastNotice(null), 3000);
  };

  // Fetch high-res 300x300bb portraits for Top Weekly Artists & Library Artists
  React.useEffect(() => {
    let cancelled = false;
    const candidates = [
      ...sortedWeeklyArtists.map((a) => a.name),
      ...sanitizedFavoriteArtists.slice(0, 12),
    ];
    const missing = candidates.filter(
      (name) => name && !artistPortraitMap[name.trim().toLowerCase()]
    );
    if (missing.length === 0) return;

    (async () => {
      for (const artistName of missing) {
        if (cancelled) break;
        const art = await getArtistArtwork(artistName, subscribedChannels);
        if (art && !cancelled) {
          setArtistPortraitMap((prev) => ({
            ...prev,
            [artistName.trim().toLowerCase()]: art,
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sortedWeeklyArtists, sanitizedFavoriteArtists, subscribedChannels]);

  // Story Card rendering & export now live in MomentAuraShareModal.tsx

  const openSettingsModal = (initialTab: 'profile' | 'account' = 'profile') => {
    setTempName(userProfile.youtubeAccount?.name || userProfile.name);
    setTempEmail(
      userProfile.youtubeAccount?.email || userProfile.email || ''
    );
    setTempHandle(
      userProfile.youtubeAccount?.handle ||
        (userProfile.name ? `@${userProfile.name.toLowerCase().replace(/[^a-z0-9]/g, '')}` : '@muziksever')
    );
    setTempBio(userProfile.bio);
    setTempCity(userProfile.city);
    setDraftAvatar(
      userProfile.avatarUrl ||
        (typeof window !== 'undefined' ? localStorage.getItem('lisphere_user_avatar') : null) ||
        null
    );
    setSettingsTab(initialTab);
    setShowSettingsModal(true);
  };

  React.useEffect(() => {
    if (shouldOpenSettings) {
      openSettingsModal('profile');
      onConsumeOpenSettings?.();
    }
  }, [shouldOpenSettings]);

  const handleSaveSettingsChanges = () => {
    const formattedHandle = tempHandle.trim()
      ? tempHandle.trim().startsWith('@')
        ? tempHandle.trim()
        : `@${tempHandle.trim()}`
      : '@muziksever';
    const nextName = tempName.trim() || userProfile.name;
    const nextEmail = tempEmail.trim();

    userProfile.name = nextName;
    userProfile.bio = tempBio;
    userProfile.city = tempCity;
    userProfile.email = nextEmail;
    userProfile.avatarUrl = draftAvatar || undefined;
    if (!userProfile.youtubeAccount) {
      userProfile.youtubeAccount = {
        name: nextName,
        email: nextEmail,
        handle: formattedHandle,
      };
    } else {
      userProfile.youtubeAccount.name = nextName;
      userProfile.youtubeAccount.email = nextEmail;
      userProfile.youtubeAccount.handle = formattedHandle;
    }

    if (onUpdateAccount) {
      onUpdateAccount({
        name: nextName,
        email: nextEmail,
        handle: formattedHandle,
      });
    }
    if (onUpdateBio) onUpdateBio(tempBio);
    if (onUpdateCity) onUpdateCity(tempCity);
    applyAvatarImmediately(draftAvatar);
    setShowSettingsModal(false);
    setToastNotice('Değişiklikler kaydedildi.');
    setTimeout(() => setToastNotice(null), 2800);
  };

  const activeProfileAvatar = draftAvatar || userProfile.avatarUrl;
  const isLibraryCompletelyEmpty =
    syncedPlaylists.length === 0 &&
    favoriteSongs.length === 0 &&
    sanitizedFavoriteArtists.length === 0 &&
    subscribedChannels.length === 0;

  const STUDIO_GENRE_BARS = [
    {
      bar: 'm3e-tone-transition bg-[#111113] dark:bg-[var(--m3-tonal-primary,#D8EE78)]',
      dot: 'm3e-tone-transition bg-[#111113] dark:bg-[var(--m3-tonal-primary,#D8EE78)]',
    },
    { bar: 'bg-[#16A34A] dark:bg-[#22C55E]', dot: 'bg-[#16A34A] dark:bg-[#22C55E]' },
    { bar: 'bg-[#52525B] dark:bg-zinc-400', dot: 'bg-[#52525B] dark:bg-zinc-400' },
    { bar: 'bg-[#ABA79E] dark:bg-zinc-500', dot: 'bg-[#ABA79E] dark:bg-zinc-500' },
    { bar: 'bg-[#B4B4BC] dark:bg-zinc-600', dot: 'bg-[#B4B4BC] dark:bg-zinc-600' },
  ];

  return (
    <div className="flex-1 flex flex-col px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-28 space-y-5 max-w-4xl lg:max-w-6xl mx-auto w-full relative">
      {/* Toast Notice Banner */}
      {toastNotice && (
        <div className="fixed bottom-36 lg:bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.12] text-[#111113] dark:text-[#F6F5F1] text-xs font-medium shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#22C55E] shrink-0" strokeWidth={1.75} />
          <span>{toastNotice}</span>
        </div>
      )}

      {/* Adaptive Dual-Layout: Single column on mobile (<1024px), 12-col split on desktop (>=1024px) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* ===================================================================
            LEFT 5 COLS ON DESKTOP: PROFILE CARD + WEEKLY LISTENING SUMMARY
           =================================================================== */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {/* 1. YÖN 3 ATMOSPHERIC PROFILE HERO CARD */}
          <section className="rounded-[28px] ls-hero-stage p-5 sm:p-6">
            <div className="flex items-start gap-4 min-w-0">
              {/* Left: Uploadable Avatar Circle (Empty dashed state when no photo) */}
              <button
                type="button"
                onClick={() => openSettingsModal('profile')}
                className="relative group cursor-pointer shrink-0 rounded-full focus:outline-none"
                title="Profil fotoğrafını güncelle"
                aria-label="Profil fotoğrafını güncelle"
              >
                {activeProfileAvatar ? (
                  <img
                    src={activeProfileAvatar}
                    alt={userProfile.name}
                    className="w-[72px] h-[72px] rounded-full object-cover object-top ring-2 ring-white/20 group-hover:opacity-90 transition shadow-md"
                  />
                ) : (
                  <div className="w-[72px] h-[72px] rounded-full border-2 border-dashed border-white/25 bg-white/[0.06] flex items-center justify-center text-white/60 group-hover:border-white/50 transition">
                    <UserIcon className="w-6 h-6 opacity-60" strokeWidth={1.5} />
                  </div>
                )}
                <span className="m3-tonal-cta absolute -bottom-0.5 -right-0.5 h-6 px-1.5 rounded-full border-2 border-[#171820] flex items-center justify-center gap-0.5 shadow-sm">
                  <Camera className="w-3 h-3" strokeWidth={2} />
                  <Plus className="w-2.5 h-2.5" strokeWidth={2.5} />
                </span>
              </button>

              {/* Middle: Bold Name, @handle · City */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <h1 className="m3-display-title text-xl sm:text-2xl text-white tracking-tight truncate leading-snug">
                  {userProfile.youtubeAccount?.name || userProfile.name}
                </h1>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums text-xs text-white/60">
                  <span className="truncate max-w-[160px]">
                    {userProfile.youtubeAccount?.handle || '@muziksever'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualCityInput(userProfile.city);
                      setShowLocationModal(true);
                    }}
                    className="inline-flex items-center gap-1 text-white/85 hover:text-white hover:underline underline-offset-2 cursor-pointer"
                    title="Şehri güncelle"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]/80 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{userProfile.city}</span>
                  </button>
                </div>

                {userProfile.bio && (
                  <p className="text-xs text-white/65 pt-1 line-clamp-2 leading-relaxed">
                    {userProfile.bio}
                  </p>
                )}
              </div>

              {/* Top-right: Single Settings Icon Button */}
              <button
                type="button"
                onClick={() => openSettingsModal('profile')}
                className="w-10 h-10 rounded-full ls-glass-chip text-white flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
                title="Profil ve Hesap Ayarları"
                aria-label="Ayarlar"
              >
                <Settings className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
          </section>

          {/* MOBILE-ONLY SEGMENTED SWITCHER (Hidden on desktop where both columns show together) */}
          <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-full ls-glass-panel">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setProfileSection('library');
              }}
              className={`min-h-[40px] py-2 px-3 rounded-full text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                profileSection === 'library'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Kütüphanem
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setProfileSection('insights');
              }}
              className={`min-h-[40px] py-2 px-3 rounded-full text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                profileSection === 'insights'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Haftalık Özet
            </button>
          </div>

          {/* 2. HAFTALIK DİNLEME ÖZETİ — REAL LISTENING ANALYTICS */}
          <div className={profileSection === 'insights' ? 'block' : 'hidden lg:block'}>
            <section className="rounded-[26px] ls-glass-panel p-5 space-y-5">
              {!hasRealListeningData ? (
                <div className="py-7 px-3 text-center flex flex-col items-center justify-center space-y-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#F1EFEA] dark:bg-[#272522] border border-[#E2DFD9] dark:border-white/[0.08] flex items-center justify-center text-[#111113] dark:text-[#F6F5F1]">
                    <Headphones className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <div className="tabular-nums text-xs uppercase tracking-wider text-[#63636B] dark:text-[#ABA79E]">
                      Haftalık Dinleme Özeti
                    </div>
                    <h2 className="text-base font-bold text-[#111113] dark:text-[#F6F5F1]">
                      Henüz dinleme verisi yok
                    </h2>
                    <p className="text-xs text-[#63636B] dark:text-[#ABA79E] leading-relaxed">
                      İlk parçanı açtığında gerçek dinleme süren ve tür dağılımın burada oluşmaya başlayacak.
                    </p>
                  </div>
                  {onOpenSongPicker && (
                    <button
                      type="button"
                      onClick={() => onOpenSongPicker()}
                      className="m3-tonal-cta px-4 py-2.5 min-h-[42px] rounded-xl shadow-sm text-xs font-semibold transition active:scale-95 flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>İlk Parçayı Başlat</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Header + Prominent Mono Listening Duration */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="tabular-nums text-xs uppercase tracking-wider text-[#63636B] dark:text-[#ABA79E]">
                        Haftalık Dinleme Özeti
                      </div>
                      <div className="m3-aura-metric text-3xl text-[#111113] dark:text-[#F6F5F1] inline-flex items-baseline gap-1.5">
                        {weeklyHours > 0 ? (
                          <>
                            <span>{weeklyHours}s</span>
                            <span>{weeklyRemainingMinutes}dk</span>
                          </>
                        ) : weeklyRemainingMinutes > 0 ? (
                          <>
                            <span>{weeklyRemainingMinutes}dk</span>
                            <span>{weeklyRemainingSeconds}sn</span>
                          </>
                        ) : weeklyTotalSeconds > 0 ? (
                          <span>{weeklyTotalSeconds}sn</span>
                        ) : (
                          <span>0dk</span>
                        )}
                      </div>
                      <p className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums">
                        {weeklyScrobbleCount > 0
                          ? `${weeklyScrobbleCount} parça · ${weeklyPersona}`
                          : weeklyPersona}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowStoryCardModal(true)}
                      className="px-3 py-2 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.1] text-[#111113] dark:text-[#F6F5F1] transition flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0 active:scale-95"
                      title="Dinleme özetini kart olarak paylaş"
                    >
                      <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Paylaş</span>
                    </button>
                  </div>

                  {/* Clean Warm Filter Segmented Control */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] text-xs">
                    {[
                      { id: 'all' as const, label: 'Genel' },
                      { id: 'genres' as const, label: 'Türler' },
                      { id: 'artists' as const, label: 'Sanatçılar' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setWeeklyFilter(tab.id)}
                        className={`py-1.5 rounded-lg font-semibold transition cursor-pointer border ${
                          weeklyFilter === tab.id
                            ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1] border-[#111113]/15 dark:border-white/15'
                            : 'text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] border-transparent'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Compact Secondary Metrics */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#272522]/70 border border-[#E8E6E1] dark:border-white/[0.06] space-y-0.5">
                      <div className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                        Zirvedeki Sanatçı
                      </div>
                      <div className="text-sm font-bold text-[#141416] dark:text-[#F6F5F1] truncate">
                        {topArtistName}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#272522]/70 border border-[#E8E6E1] dark:border-white/[0.06] space-y-0.5">
                      <div className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                        Baskın Tür
                      </div>
                      <div
                        title={topGenreName}
                        className="text-xs sm:text-sm leading-snug font-bold text-[#141416] dark:text-[#F6F5F1] line-clamp-2"
                      >
                        {topGenreName}
                      </div>
                    </div>
                  </div>

                  {/* Calm Studio Genre Distribution Bar */}
                  {(weeklyFilter === 'all' || weeklyFilter === 'genres') && sortedWeeklyGenres.length > 0 && (
                    <div className="space-y-3 pt-3 border-t border-[#E8E6E1] dark:border-white/[0.06]">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#141416] dark:text-[#F6F5F1]">
                          Tür Dağılımı
                        </h3>
                        <span className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums">
                          {sortedWeeklyGenres.length} tür
                        </span>
                      </div>

                      <div className="flex h-2 w-full rounded-full overflow-hidden bg-[#F1EFEA] dark:bg-white/[0.08] gap-0.5">
                        {sortedWeeklyGenres.map((item, idx) => {
                          const tone = STUDIO_GENRE_BARS[idx % STUDIO_GENRE_BARS.length];
                          return (
                            <div
                              key={idx}
                              style={{ width: `${item.percentage}%` }}
                              title={`${localizeGenreLabel(item.genre) || item.genre}: %${item.percentage}`}
                              className={`h-full first:rounded-l-full last:rounded-r-full transition-opacity duration-300 ${tone.bar}`}
                            />
                          );
                        })}
                      </div>

                      <div
                        className={`grid gap-2 ${
                          sortedWeeklyGenres.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {sortedWeeklyGenres.map((item, idx) => {
                          const tone = STUDIO_GENRE_BARS[idx % STUDIO_GENRE_BARS.length];
                          return (
                            <div
                              key={idx}
                              className="px-3 py-2 rounded-xl bg-[#FAF9F6] dark:bg-[#272522]/60 border border-[#E6E4DF] dark:border-white/[0.06] flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <span className={`w-2 h-2 rounded-full ${tone.dot} shrink-0`} />
                                <span className="text-xs font-medium text-[#111113] dark:text-[#F6F5F1] leading-snug break-words">
                                  {localizeGenreLabel(item.genre) || item.genre}
                                </span>
                              </div>
                              <span className="text-xs font-semibold text-[#63636B] dark:text-[#ABA79E] tabular-nums shrink-0">
                                %{item.percentage}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Top Artists List */}
                  {(weeklyFilter === 'all' || weeklyFilter === 'artists') && sortedWeeklyArtists.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-[#E8E6E1] dark:border-white/[0.06]">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#141416] dark:text-[#F6F5F1]">
                          Zirvedeki Sanatçılar
                        </h3>
                        <span className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                          Gerçek veri
                        </span>
                      </div>

                      <div className="space-y-2">
                        {sortedWeeklyArtists.map((artist) => {
                          const isFirst = artist.rank === 1;
                          const avatarInfo = getArtistAvatarInfo(artist.name);
                          return (
                            <div
                              key={artist.name}
                              className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#272522]/60 border border-[#E8E6E1] dark:border-white/[0.06] transition group"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-6 text-center text-xs font-semibold tabular-nums shrink-0 ${
                                    isFirst
                                      ? 'text-[#141416] dark:text-[#F6F5F1]'
                                      : 'text-[#63636B] dark:text-[#ABA79E]'
                                  }`}
                                >
                                  #{artist.rank}
                                </span>

                                {avatarInfo.url ? (
                                  <img
                                    src={avatarInfo.url}
                                    alt={artist.name}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-10 h-10 rounded-lg object-cover shrink-0 bg-zinc-900 border border-[#E8E6E1] dark:border-white/[0.08]"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg flex items-center justify-center tabular-nums font-semibold text-xs shrink-0 bg-[#F1EFEA] dark:bg-white/[0.08] text-[#141416] dark:text-[#F6F5F1]">
                                    {avatarInfo.initials}
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <div className="text-xs sm:text-sm font-semibold text-[#141416] dark:text-[#F6F5F1] truncate">
                                    {artist.name}
                                  </div>
                                  <div className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums">
                                    {artist.playedSeconds > 0
                                      ? `${Math.max(1, Math.round(artist.playedSeconds / 60))} dk dinlendi`
                                      : `${artist.tracksCount} parça`}
                                  </div>
                                </div>
                              </div>

                              {onStartArtistRadio && (
                                <button
                                  type="button"
                                  onClick={() => onStartArtistRadio(artist.name)}
                                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1D1A] hover:bg-[#F1EFEA] dark:hover:bg-white/[0.1] border border-[#E8E6E1] dark:border-white/[0.08] text-[#141416] dark:text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer min-h-[34px] shrink-0"
                                  title={`${artist.name} radyosunu başlat`}
                                >
                                  <Radio className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span className="hidden sm:inline">Radyo</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Highlight: Weekly Anthem */}
                  {weeklyFilter === 'all' && weeklyAnthemSong && (
                    <div className="pt-3 border-t border-[#E8E6E1] dark:border-white/[0.06]">
                      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#272522]/60 border border-[#E8E6E1] dark:border-white/[0.06]">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 border border-[#E8E6E1] dark:border-white/[0.08] shrink-0">
                            {weeklyAnthemSong.coverUrl ? (
                              <img
                                src={weeklyAnthemSong.coverUrl}
                                alt={weeklyAnthemSong.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className={`w-full h-full bg-gradient-to-tr ${weeklyAnthemSong.coverGradient}`} />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="tabular-nums text-xs uppercase tracking-wider text-[#63636B] dark:text-[#ABA79E]">
                              Haftanın Parçası
                            </div>
                            <div className="text-xs sm:text-sm font-bold text-[#141416] dark:text-[#F6F5F1] truncate">
                              {weeklyAnthemSong.title}
                            </div>
                            <div className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate">
                              {weeklyAnthemSong.artist}
                            </div>
                          </div>
                        </div>

                        {onPlaySong && (
                          <button
                            type="button"
                            onClick={() => onPlaySong(weeklyAnthemSong)}
                            className="m3-tonal-cta px-3.5 py-2 rounded-xl shadow-sm font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0 min-h-[36px] active:scale-95"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Çal</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>

        {/* ===================================================================
            RIGHT 7 COLS ON DESKTOP: İMZA 4 PARÇAM + KÜTÜPHANEM
           =================================================================== */}
        <div className={`lg:col-span-7 space-y-6 min-w-0 ${profileSection === 'library' ? 'block' : 'hidden lg:block'}`}>
          {/* 3. İMZA 4 PARÇAM (4-COLUMN VERTICAL SHOWCASE — ZERO MOBILE OVERFLOW) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-semibold text-[#F6F5F1] tracking-tight">
                İmza 4 Parçam
              </h2>
              <span className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                Çalmak için dokun
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {displayedTop4Tracks.map((track, idx) => {
                const rank = idx + 1;
                if (!track) {
                  return (
                    <button
                      key={`empty-slot-${idx}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic(15);
                        if (onPickSongForSignatureSlot) {
                          onPickSongForSignatureSlot(idx);
                        } else {
                          setEditingTop4Slot(idx);
                          setTop4SearchQuery('');
                        }
                      }}
                      className="aspect-[3/4] rounded-xl border-2 border-dashed border-[#ABA79E]/45 dark:border-white/20 hover:border-[#111113]/40 dark:hover:border-white/40 bg-[#FAF9F6] dark:bg-[#1E1D1A]/70 hover:bg-[#F1EFEA] dark:hover:bg-[#272522] flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer active:scale-[0.96] transition-colors group"
                      title={`#${rank} İmza Parçanı Ekle`}
                      aria-label={`#${rank} imza parçası ekle`}
                    >
                      <div className="w-8 h-8 rounded-full bg-[#111113]/[0.08] dark:bg-white/[0.10] border border-[#111113]/15 dark:border-white/15 flex items-center justify-center text-[#111113] dark:text-[#F6F5F1] group-hover:scale-105 transition-transform">
                        <Plus className="w-4 h-4" strokeWidth={2} />
                      </div>
                      <span className="text-xs font-semibold text-[#63636B] dark:text-[#ABA79E] group-hover:text-[#111113] dark:group-hover:text-[#F6F5F1] leading-tight">
                        Parça Ekle
                      </span>
                    </button>
                  );
                }

                const isCurrentlyPlaying = userProfile.currentSong?.id === track.id;
                return (
                  <div
                    key={track.id || idx}
                    onClick={() => {
                      triggerHaptic(15);
                      if (onPlaySong) onPlaySong(track);
                    }}
                    className={`keep-white-on-media aspect-[3/4] rounded-xl overflow-hidden relative border group cursor-pointer transition-transform duration-150 active:scale-95 ${
                      isCurrentlyPlaying
                        ? 'border-[#16A34A] dark:border-[#22C55E] ring-1 ring-[#16A34A]/40 dark:ring-[#22C55E]/40'
                        : 'border-[#E8E6E1] dark:border-white/[0.08]'
                    }`}
                    title={`${track.title} - ${track.artist} (Çalmak için dokun)`}
                  >
                    {track.coverUrl ? (
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#272522] flex items-center justify-center">
                        <Music className="w-5 h-5 text-white/50" strokeWidth={1.75} />
                      </div>
                    )}

                    {/* Clean bottom dark gradient scrim */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                    {/* Subtle Edit Slot Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic(20);
                        if (onPickSongForSignatureSlot) {
                          onPickSongForSignatureSlot(idx);
                        } else {
                          setEditingTop4Slot(idx);
                          setTop4SearchQuery('');
                        }
                      }}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition active:scale-95 border border-white/15 z-20 cursor-pointer"
                      title={`#${rank} İmza Parçasını Değiştir`}
                      aria-label={`İmza parça ${rank} değiştir`}
                    >
                      <Pencil className="w-3 h-3 text-white" strokeWidth={1.75} />
                    </button>

                    {/* Single-line white title at bottom */}
                    <div className="absolute bottom-2 left-2 right-2 z-10">
                      <div className="text-xs font-semibold text-white truncate leading-tight">
                        {track.title}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. KÜTÜPHANEM */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-[#F6F5F1] tracking-tight">
                  Kütüphanem
                </h2>
                <p className="text-xs text-[#63636B] dark:text-[#ABA79E] mt-0.5">
                  Listelerin · Favori parçaların · Sanatçıların
                </p>
              </div>
            </div>

            {isLibraryCompletelyEmpty ? (
              <div className="py-9 px-5 sm:px-8 rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.08] text-center space-y-4 shadow-[0_4px_20px_rgba(17,17,19,0.04)] dark:shadow-none">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F1EFEA] dark:bg-[#272522] border border-[#E2DFD9] dark:border-white/[0.08] flex items-center justify-center text-[#111113] dark:text-[#F6F5F1]">
                  <Library className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-[#111113] dark:text-[#F6F5F1] tracking-tight">
                    Kütüphaneni Oluştur
                  </h3>
                  <p className="text-xs text-[#63636B] dark:text-[#ABA79E] max-w-md mx-auto leading-relaxed">
                    Hesap bağlamadan çalma listesi linki yapıştırıp parçalarını ekle ya da örnek koleksiyonla hemen başla.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('account');
                      setShowSettingsModal(true);
                    }}
                    className="w-full sm:w-auto min-h-[42px] px-4 py-2.5 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.1] border border-[#E2DFD9] dark:border-white/[0.08] text-[#111113] dark:text-[#F6F5F1] font-semibold text-xs transition cursor-pointer flex items-center justify-center gap-2 active:scale-95"
                  >
                    <Link2 className="w-4 h-4" strokeWidth={1.75} />
                    <span>Liste Linki Ekle</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadPopularCollection}
                    className="m3-tonal-cta w-full sm:w-auto min-h-[42px] px-4 py-2.5 rounded-xl shadow-sm font-semibold text-xs transition cursor-pointer flex items-center justify-center gap-2 active:scale-95"
                  >
                    <Music className="w-4 h-4" strokeWidth={1.75} />
                    <span>Örnek Koleksiyonu Yükle</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Clean Studio Segmented Control (Listeler | Favoriler | Sanatçılar) */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] border border-[#E2DFD9] dark:border-white/[0.06]">
                  {[
                    { id: 'playlists' as const, label: 'Listeler', count: syncedPlaylists.length },
                    { id: 'favorites' as const, label: 'Favoriler', count: favoriteSongs.length },
                    { id: 'artists' as const, label: 'Sanatçılar', count: sanitizedFavoriteArtists.length },
                  ].map((tab) => {
                    const isActive = activeLibraryTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveLibraryTab(tab.id);
                          setLibrarySearchQuery('');
                        }}
                        className={`px-2.5 py-2 text-xs font-semibold rounded-lg min-h-[38px] whitespace-nowrap transition cursor-pointer flex items-center justify-center gap-1.5 border ${
                          isActive
                            ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1] border-[#111113]/15 dark:border-white/15'
                            : 'text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] border-transparent'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="text-xs opacity-75 tabular-nums">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Search Input for the active tab */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[#63636B] dark:text-[#ABA79E] absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="text"
                    value={librarySearchQuery}
                    onChange={(e) => setLibrarySearchQuery(e.target.value)}
                    placeholder={
                      activeLibraryTab === 'playlists'
                        ? 'Listelerde ara...'
                        : activeLibraryTab === 'favorites'
                        ? 'Favori parçalarda ara...'
                        : 'Sanatçılarda ara...'
                    }
                    className="w-full pl-10 pr-8 py-2.5 min-h-[42px] bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] placeholder:text-[#63636B] dark:placeholder:text-[#ABA79E] focus:outline-none focus:border-[#111113]/30 dark:border-white/30 transition"
                  />
                  {librarySearchQuery && (
                    <button
                      type="button"
                      onClick={() => setLibrarySearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#63636B] hover:text-[#111113] dark:text-[#ABA79E] dark:hover:text-[#F6F5F1] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>

                {/* ==================== SUB-TAB 1: ÇALMA LİSTELERİ ==================== */}
                {activeLibraryTab === 'playlists' && (() => {
                  const filteredPlaylists = syncedPlaylists.filter((p) =>
                    librarySearchQuery
                      ? p.title.toLowerCase().includes(librarySearchQuery.toLowerCase())
                      : true
                  );
                  const visiblePlaylists = filteredPlaylists.slice(0, visiblePlaylistsLimit);
                  const hasMorePlaylists = filteredPlaylists.length > visiblePlaylistsLimit;
                  const remainingPlaylists = filteredPlaylists.length - visiblePlaylistsLimit;

                  return (
                    <div className="space-y-4">
                      {syncedPlaylists.length === 0 ? (
                        <div className="py-8 px-4 rounded-2xl bg-[#FAF9F6] dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.08] text-center space-y-2.5">
                          <p className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                            Henüz çalma listen yok. Hesap bağlamadan çalma listesi linki yapıştırıp ekleyebilirsin.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSettingsTab('account');
                              setShowSettingsModal(true);
                            }}
                            className="m3-tonal-cta px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
                          >
                            Liste Linki Ekle
                          </button>
                        </div>
                      ) : filteredPlaylists.length === 0 ? (
                        <div className="py-8 text-center text-xs text-zinc-500">
                          Aramanızla eşleşen çalma listesi bulunamadı.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {visiblePlaylists.map((playlist) => {
                              const isPlayingThisPlaylist =
                                activePlayingPlaylistId === playlist.id ||
                                Boolean(
                                  userProfile.currentSong &&
                                    playlist.tracks?.some((t) => t.id === userProfile.currentSong?.id)
                                );
                              return (
                                <PlaylistRowItem
                                  key={playlist.id}
                                  playlist={playlist}
                                  isPlaying={isPlayingThisPlaylist}
                                  onView={(pl) => {
                                    setViewingPlaylist(pl);
                                    setPlaylistModalSearch('');
                                  }}
                                  onPlay={
                                    onPlayPlaylist
                                      ? (pl) => {
                                          setActivePlayingPlaylistId(pl.id);
                                          onPlayPlaylist(pl, false);
                                        }
                                      : undefined
                                  }
                                  onDelete={onDeletePlaylist}
                                />
                              );
                            })}
                          </div>

                          {hasMorePlaylists && (
                            <button
                              type="button"
                              onClick={() => setVisiblePlaylistsLimit((prev) => prev + 15)}
                              className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-white/[0.04] hover:bg-zinc-200/80 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.06] text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <span>Daha Fazla Liste Göster (+{Math.min(15, remainingPlaylists)})</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}

                {/* ==================== SUB-TAB 2: FAVORİ PARÇALAR ==================== */}
                {activeLibraryTab === 'favorites' && (() => {
                  const filteredSongs = favoriteSongs.filter((song) =>
                    librarySearchQuery
                      ? song.title.toLowerCase().includes(librarySearchQuery.toLowerCase()) ||
                        song.artist.toLowerCase().includes(librarySearchQuery.toLowerCase())
                      : true
                  );
                  const visibleSongs = filteredSongs.slice(0, visibleFavoritesLimit);
                  const hasMoreSongs = filteredSongs.length > visibleFavoritesLimit;
                  const remainingSongs = filteredSongs.length - visibleFavoritesLimit;

                  return (
                    <div className="space-y-4">
                      {favoriteSongs.length > 0 && onPlaySongsList && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-zinc-500 dark:text-zinc-400">
                            {favoriteSongs.length} şarkı
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onPlaySongsList(favoriteSongs, true)}
                              className="px-3 py-1.5 min-h-[36px] rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.1] text-[#111113] dark:text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <Shuffle className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                              <span>Karışık</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onPlaySongsList(favoriteSongs, false)}
                              className="m3-tonal-cta px-3.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Tümünü Çal</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {favoriteSongs.length === 0 ? (
                        <div className="py-8 px-4 rounded-2xl bg-zinc-50 dark:bg-white/[0.02] border border-zinc-200/80 dark:border-white/[0.06] text-center space-y-2">
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Henüz favori parçan yok. Dinlerken kalp ikonuna dokunarak anında ekleyebilirsin.
                          </p>
                        </div>
                      ) : filteredSongs.length === 0 ? (
                        <div className="py-8 text-center text-xs text-zinc-500">
                          Aramanızla eşleşen parça bulunamadı.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {visibleSongs.map((song, idx) => (
                              <FavoriteSongRowItem
                                key={song.id || idx}
                                song={song}
                                formattedDuration={formatDuration(song.durationSeconds)}
                                onPlay={onPlaySong}
                                onToggleFavorite={onToggleFavoriteSong}
                              />
                            ))}
                          </div>

                          {hasMoreSongs && (
                            <button
                              type="button"
                              onClick={() => setVisibleFavoritesLimit((prev) => prev + 15)}
                              className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-white/[0.04] hover:bg-zinc-200/80 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.06] text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <span>Daha Fazla Parça Göster (+{Math.min(15, remainingSongs)})</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}

                {/* ==================== SUB-TAB 3: SANATÇILAR ==================== */}
                {activeLibraryTab === 'artists' && (
                  <div className="space-y-4">
                    {subscribedChannels.length > 0 && (
                      <div className="flex items-center gap-1.5 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => setArtistFilterMode('music_only')}
                          className={`flex-1 py-2 px-3 rounded-full text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 ${
                            artistFilterMode === 'music_only'
                              ? 'm3-tonal-cta shadow-sm'
                              : 'text-[#ABA79E] hover:text-white'
                          }`}
                        >
                          <span>Müzik Sanatçıları</span>
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-black/15 font-bold tabular-nums">
                            {sanitizedFavoriteArtists.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setArtistFilterMode('all_channels')}
                          className={`flex-1 py-2 px-3 rounded-full text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 ${
                            artistFilterMode === 'all_channels'
                              ? 'm3-tonal-cta shadow-sm'
                              : 'text-[#ABA79E] hover:text-white'
                          }`}
                        >
                          <span>Tüm YouTube Kanalları</span>
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-black/15 font-bold tabular-nums">
                            {subscribedChannels.length}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Quick Add Custom Artist */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (newArtistName.trim() && onAddFavoriteArtist) {
                          onAddFavoriteArtist(newArtistName.trim());
                          setNewArtistName('');
                        }
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={newArtistName}
                        onChange={(e) => setNewArtistName(e.target.value)}
                        placeholder="Özel sanatçı ekle (örn: Daft Punk, Duman)..."
                        className="flex-1 px-3.5 py-2.5 min-h-[42px] bg-[#1E1D1A] border border-white/[0.09] rounded-full text-xs text-[#F6F5F1] placeholder-[#ABA79E]/70 focus:outline-none focus:border-[var(--m3-tonal-primary,#D8EE78)]/60"
                      />
                      <button
                        type="submit"
                        disabled={!newArtistName.trim()}
                        className="m3-tonal-cta px-5 py-2.5 min-h-[42px] rounded-full disabled:opacity-40 font-semibold text-xs transition cursor-pointer"
                      >
                        Ekle
                      </button>
                    </form>

                    {artistFilterMode === 'music_only' && (() => {
                      const filteredArtists = filteredMusicArtists;
                      const visibleArtists = filteredArtists.slice(0, visibleArtistsLimit);
                      const hasMoreArtists = filteredArtists.length > visibleArtistsLimit;
                      const remainingArtists = filteredArtists.length - visibleArtistsLimit;

                      return (
                        <>
                          {sanitizedFavoriteArtists.length === 0 ? (
                            <div className="py-8 px-4 rounded-2xl bg-zinc-50 dark:bg-white/[0.02] border border-zinc-200/80 dark:border-white/[0.06] text-center">
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                                Yukarıdan sevdiğin sanatçıları hemen ekleyebilir veya Ayarlar & Hesap üzerinden hesabını senkronize edebilirsin.
                              </p>
                            </div>
                          ) : filteredArtists.length === 0 ? (
                            <div className="py-8 text-center text-xs text-zinc-500">
                              Aramanızla eşleşen müzik sanatçısı bulunamadı.
                            </div>
                          ) : (
                            <>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {visibleArtists.map((artistName: string, idx: number) => {
                                  const avatarInfo = getArtistAvatarInfo(artistName);
                                  return (
                                    <FavoriteArtistRowItem
                                      key={idx}
                                      artistName={artistName}
                                      avatarInfo={avatarInfo}
                                      onStartRadio={onStartArtistRadio}
                                      onToggleFavorite={onToggleFavoriteArtist}
                                    />
                                  );
                                })}
                              </div>

                              {hasMoreArtists && (
                                <button
                                  type="button"
                                  onClick={() => setVisibleArtistsLimit((prev) => prev + 15)}
                                  className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-white/[0.04] hover:bg-zinc-200/80 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.06] text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                  <span>Daha Fazla Sanatçı Göster (+{Math.min(15, remainingArtists)})</span>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </>
                      );
                    })()}

                    {artistFilterMode === 'all_channels' && (() => {
                      const filteredChannels = filteredSubscribedChannels;
                      const visibleChannels = filteredChannels.slice(0, visibleChannelsLimit);
                      const hasMoreChannels = filteredChannels.length > visibleChannelsLimit;
                      const remainingChannels = filteredChannels.length - visibleChannelsLimit;

                      return (
                        <div className="space-y-3">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 px-1">
                            YouTube hesabınızda abone olduğunuz tüm kanallar ({subscribedChannels.length} kanal):
                          </div>

                          {filteredChannels.length === 0 ? (
                            <div className="py-8 text-center text-xs text-zinc-500">
                              Aramanızla eşleşen YouTube kanalı bulunamadı.
                            </div>
                          ) : (
                            <>
                              <div className="divide-y divide-zinc-200 dark:divide-white/[0.06] border-y border-zinc-200 dark:border-white/[0.06]">
                                {visibleChannels.map((ch, idx) => {
                                  const isAlreadyInFavorites = favoriteArtists.some(
                                    (a) => a.toLowerCase() === ch.name.toLowerCase()
                                  );

                                  return (
                                    <SubscribedChannelRowItem
                                      key={ch.channelId || idx}
                                      channel={ch}
                                      isAlreadyInFavorites={isAlreadyInFavorites}
                                      onStartRadio={onStartArtistRadio}
                                      onToggleFavorite={onToggleFavoriteArtist}
                                      onAddFavorite={onAddFavoriteArtist}
                                    />
                                  );
                                })}
                              </div>

                              {hasMoreChannels && (
                                <button
                                  type="button"
                                  onClick={() => setVisibleChannelsLimit((prev) => prev + 15)}
                                  className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-white/[0.04] hover:bg-zinc-200/80 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.06] text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                  <span>Daha Fazla Kanal Göster (+{Math.min(15, remainingChannels)})</span>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* =====================================================================
                MODAL: ÇALMA LİSTESİ DETAY & ŞARKILAR (SINIRSIZ SAYFALAMA)
               ===================================================================== */}
            {viewingPlaylist && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={viewingPlaylist.title}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setViewingPlaylist(null);
                }}
                className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md ls-modal-enter"
              >
          <div className="relative w-full max-w-lg ls-vinyl-glass rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[86vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-3.5 min-w-0">
                {viewingPlaylist.coverUrl ? (
                  <img
                    src={viewingPlaylist.coverUrl}
                    alt={viewingPlaylist.title}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-14 h-14 rounded-2xl object-cover shrink-0 bg-zinc-900"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl shrink-0 bg-gradient-to-br from-[#27231E] to-[#1E1D1A] border border-white/10 flex items-center justify-center text-[#D8EE78]/75">
                    <Music className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-heading font-bold text-white truncate">
                    {viewingPlaylist.title}
                  </h3>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {viewingPlaylist.tracks.length} parça · {viewingPlaylist.duration}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewingPlaylist(null)}
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={playlistModalSearch}
                onChange={(e) => setPlaylistModalSearch(e.target.value)}
                placeholder={`${viewingPlaylist.tracks.length} şarkı içinde ara...`}
                className="w-full pl-9 pr-8 py-2 bg-white/[0.03] border border-white/[0.08] rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/20"
              />
              {playlistModalSearch && (
                <button
                  type="button"
                  onClick={() => setPlaylistModalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-white/[0.06] flex-1 overflow-y-auto no-scrollbar pr-1">
              {viewingPlaylist.tracks
                .filter((t) =>
                  playlistModalSearch
                    ? t.title.toLowerCase().includes(playlistModalSearch.toLowerCase()) ||
                      t.artist.toLowerCase().includes(playlistModalSearch.toLowerCase())
                    : true
                )
                .map((track, idx) => {
                  const isTrackFavorited = favoriteSongs.some(
                    (fs) =>
                      fs.title.toLowerCase() === track.title.toLowerCase() &&
                      fs.artist.toLowerCase() === track.artist.toLowerCase()
                  );
                  return (
                    <div
                      key={track.id || idx}
                      onClick={() => onPlaySong && onPlaySong(track)}
                      className="py-2.5 flex items-center justify-between gap-3 group cursor-pointer hover:bg-white/[0.02] px-2 rounded-xl transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs text-zinc-500 tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-medium text-white truncate group-hover:text-[var(--m3-tonal-primary,#D8EE78)] transition">
                            {track.title}
                          </div>
                          <div className="text-xs text-zinc-500 truncate">
                            {track.artist}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs text-zinc-500 tabular-nums">
                          {formatDuration(track.durationSeconds)}
                        </span>
                        {onToggleFavoriteSong && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavoriteSong(track);
                            }}
                            className={`p-1.5 transition cursor-pointer ${
                              isTrackFavorited ? 'text-rose-500' : 'text-zinc-600 hover:text-rose-400'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isTrackFavorited ? 'fill-current' : ''}`} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-white/[0.06]">
              {onPlayPlaylist && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const pl = viewingPlaylist;
                      setViewingPlaylist(null);
                      onPlayPlaylist(pl, true);
                    }}
                    className="flex-1 py-2.5 rounded-full ls-vinyl-join-btn font-medium text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Shuffle className="m3e-tone-transition w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]" />
                    <span>Karışık Çal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const pl = viewingPlaylist;
                      setViewingPlaylist(null);
                      onPlayPlaylist(pl, false);
                    }}
                    className="flex-1 py-2.5 rounded-full m3-tonal-cta font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Tümünü Çal</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* (Profili Düzenle bölümü artık merkezi Ayarlar & Hesap modalının içinde yer alıyor) */}

      {/* Quick Location Settings Modal */}
      {showLocationModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E1D1A] border border-[#E6E4DF] dark:border-white/[0.1] rounded-2xl w-full max-w-md p-5 text-xs text-[#63636B] dark:text-[#ABA79E] shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-[#E6E4DF] dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1]">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-heading font-semibold text-[#111113] dark:text-[#F6F5F1] text-sm">Konum Ayarları</h3>
                  <p className="text-xs text-[#63636B] dark:text-[#ABA79E]">Canlı GPS algılama veya elle giriş</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLocationModal(false)}
                className="w-8 h-8 rounded-full bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.1] text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] flex items-center justify-center cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Current Status Box */}
            <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.07] flex items-center justify-between">
              <div>
                <div className="text-xs text-[#63636B] dark:text-[#ABA79E]">Mevcut Seçili Konum</div>
                <div className="text-sm font-semibold text-[#111113] dark:text-[#F6F5F1] flex items-center gap-2 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A] dark:bg-[#22C55E]" />
                  <span>{userProfile.city || 'Belirtilmedi'}</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                  geoPermissionState === 'granted'
                    ? 'bg-emerald-500/15 text-[#16A34A] dark:text-[#22C55E] border border-emerald-500/30'
                    : geoPermissionState === 'denied'
                    ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1] border border-[#111113]/20 dark:border-white/20'
                    : 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1] border border-[#111113]/20 dark:border-white/20'
                }`}>
                  {geoPermissionState === 'granted'
                    ? 'Site Konum İzni: Açık (GPS)'
                    : geoPermissionState === 'denied'
                    ? 'Site İzni: Kapalı (IP Aktif)'
                    : 'Site İzni: Sorulmaya Hazır'}
                </span>
                <span className="text-xs text-[#63636B] dark:text-[#ABA79E]">
                  {isAutoLocation ? 'Otomatik Konum' : 'Elle Ayarlandı'}
                </span>
              </div>
            </div>

            {/* Live GPS & Network IP Detection Zone */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={isDetectingLocation}
                onClick={async () => {
                  await handleDetectLiveLocation();
                }}
                className="m3-tonal-cta w-full py-3 px-4 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition shadow-sm disabled:opacity-50"
              >
                <Navigation className={`w-4 h-4 ${isDetectingLocation ? 'animate-spin' : ''}`} />
                <span>
                  {isDetectingLocation
                    ? 'Tarayıcı / Telefon Konumu Algılanıyor...'
                    : geoPermissionState === 'granted'
                    ? 'Canlı GPS Konumumu Güncelle'
                    : 'Tarayıcı / Telefon Konum İznini İste (GPS)'}
                </span>
              </button>

              <button
                type="button"
                disabled={isDetectingLocation}
                onClick={async () => {
                  await handleDetectIpLocation();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.1] text-[#111113] dark:text-[#F6F5F1] font-medium flex items-center justify-center gap-2 cursor-pointer transition border border-[#E2DFD9] dark:border-white/[0.08] disabled:opacity-50"
              >
                <Globe className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                <span>Şebeke / IP ile Otomatik Bul (İzin İstemez)</span>
              </button>

              <p className="text-xs text-[#63636B] dark:text-[#ABA79E] text-center">
                Üstteki butona dokunduğunuzda telefon ve web tarayıcınız "Konum İzni" penceresini açar ve site izinlerine Konum seçeneğini ekler.
              </p>
            </div>

            {/* Permission Troubleshooting Helper Box */}
            <div className="p-3 rounded-xl bg-[#111113]/[0.05] dark:bg-white/[0.06] border border-[#111113]/15 dark:border-white/15 text-[#63636B] dark:text-[#ABA79E] space-y-1">
              <div className="text-xs font-semibold text-[#111113] dark:text-[#F6F5F1] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Tarayıcı 'Konum İzni Reddedildi' Uyarısı Verirse:</span>
              </div>
              <ul className="text-xs text-[#63636B] dark:text-[#ABA79E] list-disc list-inside space-y-0.5 leading-relaxed">
                <li>
                  <strong className="text-[#111113] dark:text-[#F6F5F1]">Chrome:</strong> Adres çubuğundaki sol kilit simgesine dokunun → <strong className="text-[#111113] dark:text-[#F6F5F1]">İzinler</strong> → <strong className="text-[#111113] dark:text-[#F6F5F1]">Konum</strong> → <strong className="text-[#111113] dark:text-[#F6F5F1]">İzin Ver</strong>.
                </li>
                <li>
                  <strong className="text-[#111113] dark:text-[#F6F5F1]">Safari (iOS):</strong> Adres çubuğundaki <strong className="text-[#111113] dark:text-[#F6F5F1]">aA</strong> → <strong className="text-[#111113] dark:text-[#F6F5F1]">Web Sitesi Ayarları</strong> → <strong className="text-[#111113] dark:text-[#F6F5F1]">Konum: İzin Ver</strong>.
                </li>
                <li>
                  Veya yukarıdaki <strong className="text-[#111113] dark:text-[#F6F5F1]">"Şebeke / IP ile Otomatik Bul"</strong> butonuna dokunarak izin vermeden doğrudan bağlanabilirsiniz.
                </li>
              </ul>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3 py-0.5">
              <div className="flex-1 h-px bg-[#E6E4DF] dark:bg-white/10" />
              <span className="text-xs text-[#63636B] dark:text-[#ABA79E] uppercase tracking-wider font-semibold">veya Elle Yazın</span>
              <div className="flex-1 h-px bg-[#E6E4DF] dark:bg-white/10" />
            </div>

            {/* Manual Form */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualCityInput}
                  onChange={(e) => setManualCityInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveManualLocation(manualCityInput);
                    }
                  }}
                  placeholder="Örn: Kadıköy, İstanbul veya İzmir"
                  className="flex-1 px-3.5 py-2.5 bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] placeholder:text-[#63636B] dark:placeholder:text-[#ABA79E] focus:outline-none focus:border-[#111113]/30 dark:border-white/30"
                />
                <button
                  type="button"
                  onClick={() => handleSaveManualLocation(manualCityInput)}
                  className="px-4 py-2.5 bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#111113] dark:hover:bg-white dark:hover:text-[#121210] text-[#111113] dark:text-[#F6F5F1] hover:text-white font-medium rounded-xl cursor-pointer transition"
                >
                  Uygula
                </button>
              </div>

              {/* Quick suggestions */}
              <div className="space-y-1">
                <span className="text-xs text-[#63636B] dark:text-[#ABA79E] font-medium">Hızlı Şehir Seçenekleri:</span>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {[
                    'Selçuk, İzmir',
                    'İzmir, Alsancak',
                    'Antalya, Muratpaşa',
                    'Ankara, Çankaya',
                    'İstanbul, Kadıköy',
                    'İstanbul, Beşiktaş',
                    'Bursa, Nilüfer',
                    'Eskişehir, Tepebaşı',
                  ].map((cityOption) => (
                    <button
                      key={cityOption}
                      type="button"
                      onClick={() => handleSaveManualLocation(cityOption)}
                      className="px-2.5 py-1 rounded-lg bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-[#F6F5F1] hover:text-[#111113] dark:hover:text-white border border-[#E2DFD9] dark:border-white/[0.06] text-xs cursor-pointer transition"
                    >
                      {cityOption}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Status Feedback Message */}
            {locationStatusMessage && (
              <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.06] text-xs text-[#111113] dark:text-[#F6F5F1] flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1] shrink-0" />
                <span>{locationStatusMessage}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: MERKEZİ AYARLAR & HESAP (2 SEKMELİ — PROFİL BİLGİLERİ & HESAP)
         ===================================================================== */}
      {showSettingsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ayarlar ve Hesap"
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-backdrop-enter"
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className="relative w-full max-w-lg rounded-3xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden ls-vinyl-glass text-[#F6F5F1] animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Modal Header + 2-Tab Switcher */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] space-y-4 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.26)] flex items-center justify-center text-[var(--m3-tonal-primary,#D8EE78)]">
                    <Settings className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-heading font-bold text-white">
                      Ayarlar &amp; Hesap
                    </h3>
                    <p className="text-xs text-white/55">
                      Profil bilgilerin, konum, bulut hesap ve gizlilik
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="p-2 rounded-xl active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer text-white/55 hover:text-white hover:bg-white/[0.08]"
                  aria-label="Kapat"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Clean 2-Tab Selector (Yön 1 Smoked Champagne Tabs) */}
              <div
                role="tablist"
                aria-label="Ayarlar sekmeleri"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl border bg-white/[0.04] border-white/[0.08]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={settingsTab === 'profile'}
                  onClick={() => setSettingsTab('profile')}
                  className={`py-2 px-3 rounded-xl text-xs transition-[transform,background-color,color] duration-150 active:scale-[0.96] cursor-pointer flex items-center justify-center gap-1.5 border ${
                    settingsTab === 'profile'
                      ? 'm3-tonal-cta font-semibold border-transparent shadow-sm'
                      : 'bg-transparent border-transparent font-medium text-white/55 hover:text-white'
                  }`}
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Profil Bilgileri</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={settingsTab === 'account'}
                  onClick={() => setSettingsTab('account')}
                  className={`py-2 px-3 rounded-xl text-xs transition-[transform,background-color,color] duration-150 active:scale-[0.96] cursor-pointer flex items-center justify-center gap-1.5 border ${
                    settingsTab === 'account'
                      ? 'm3-tonal-cta font-semibold border-transparent shadow-sm'
                      : 'bg-transparent border-transparent font-medium text-white/55 hover:text-white'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Hesap &amp; Gizlilik</span>
                </button>
              </div>
            </div>

            {/* Scrollable Body (extra pb-10 prevents clipping above sticky footer on 712px viewports) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-6 pt-5 pb-10 space-y-5 text-xs">
              {settingsTab === 'profile' ? (
                <>
                  {/* Clean Uploadable Avatar Area (Zero Preset Stock Photos, Auto 256x256 Compression) */}
                  <div className="flex flex-col items-center text-center space-y-3 py-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="relative group cursor-pointer focus:outline-none"
                      title="Cihazından profil fotoğrafı yükle"
                    >
                      <div className="w-24 h-24 rounded-full border-2 border-dashed border-[#111113]/30 dark:border-white/30 p-1 group-hover:border-[#111113]/50 dark:group-hover:border-white/50 transition flex items-center justify-center bg-[#F1EFEA]/80 dark:bg-[#272522]">
                        {tempAvatarUrl ? (
                          <img
                            src={tempAvatarUrl}
                            alt="Profil Fotoğrafı"
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="avatar-circle w-full h-full rounded-full bg-gradient-to-br from-zinc-700 to-zinc-900 flex items-center justify-center text-white font-heading font-bold text-2xl">
                            {userProfile.avatarSeed || <UserIcon className="w-8 h-8" />}
                          </div>
                        )}
                      </div>
                      <span className="m3-tonal-cta absolute bottom-0.5 right-0.5 w-8 h-8 rounded-full border-2 border-white dark:border-[#1E1D1A] flex items-center justify-center shadow-lg group-hover:scale-105 transition">
                        {tempAvatarUrl ? <Camera className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                      </span>
                    </button>

                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#E6E4DF] dark:hover:bg-white/[0.12] border border-[#E2DFD9] dark:border-white/[0.08] text-[#111113] dark:text-[#F6F5F1] font-semibold flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                        <span>Fotoğraf Yükle</span>
                      </button>

                      {draftAvatar && (
                        <button
                          type="button"
                          onClick={() => applyAvatarImmediately(null)}
                          className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-500 dark:text-rose-400 font-semibold flex items-center gap-1 cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Kaldır</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Profile Fields: Name, @handle, Bio, City */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[#63636B] dark:text-[#ABA79E] font-semibold flex items-center gap-1.5">
                        <UserIcon className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                        <span>Görünen İsim</span>
                      </label>
                      <input
                        type="text"
                        value={tempName}
                        onChange={(e) => setTempName(e.target.value)}
                        placeholder="İsminiz"
                        className="w-full px-3.5 py-2.5 bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] focus:outline-none focus:border-[#111113]/40 dark:focus:border-white/30"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[#63636B] dark:text-[#ABA79E] font-semibold flex items-center gap-1.5">
                        <AtSign className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                        <span>Kullanıcı Adı</span>
                      </label>
                      <input
                        type="text"
                        value={tempHandle}
                        onChange={(e) => setTempHandle(e.target.value)}
                        placeholder="@kullaniciadi"
                        className="w-full px-3.5 py-2.5 bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] focus:outline-none focus:border-[#111113]/40 dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[#63636B] dark:text-[#ABA79E] font-semibold block">
                      Hakkımda (Bio)
                    </label>
                    <textarea
                      rows={3}
                      value={tempBio}
                      onChange={(e) => setTempBio(e.target.value)}
                      placeholder="Müzik zevkinden veya favori türlerinden kısaca bahset..."
                      className="w-full p-3 bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] focus:outline-none focus:border-[#111113]/40 dark:focus:border-white/30 resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[#63636B] dark:text-[#ABA79E] font-semibold flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#111113] dark:text-[#F6F5F1]" />
                        <span>Şehir / Konum</span>
                      </label>
                      <button
                        type="button"
                        disabled={isDetectingLocation}
                        onClick={async () => {
                          const loc = await handleDetectLiveLocation();
                          if (loc) {
                            setTempCity(loc.fullLocation);
                          }
                        }}
                        className="text-xs text-[#111113] dark:text-[#F6F5F1] hover:underline font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Navigation className={`w-3 h-3 ${isDetectingLocation ? 'animate-spin' : ''}`} />
                        <span>{isDetectingLocation ? 'Bulunuyor...' : 'Canlı GPS Al'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={tempCity}
                      onChange={(e) => setTempCity(e.target.value)}
                      placeholder="Örn: İstanbul, Kadıköy"
                      className="w-full px-3.5 py-2.5 bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] rounded-xl text-xs text-[#111113] dark:text-[#F6F5F1] focus:outline-none focus:border-[#111113]/40 dark:focus:border-white/30"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[
                        { label: 'İstanbul', value: 'İstanbul, Kadıköy' },
                        { label: 'İzmir', value: 'İzmir, Alsancak' },
                        { label: 'Ankara', value: 'Ankara, Çankaya' },
                        { label: 'Antalya', value: 'Antalya, Muratpaşa' },
                        { label: 'Eskişehir', value: 'Eskişehir, Tepebaşı' },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setTempCity(opt.value)}
                          className="px-2.5 py-1 rounded-lg bg-[#F1EFEA] dark:bg-[#272522] hover:bg-[#111113]/[0.08] dark:bg-white/[0.10] border border-[#E2DFD9] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F6F5F1] transition cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {locationStatusMessage && (
                      <p className="text-xs text-[#63636B] dark:text-[#ABA79E] pt-0.5">
                        {locationStatusMessage}
                      </p>
                    )}
                  </div>

                  {/* Görünüm & Atmosfer — Dinamik Müzik Tonu (M3E 2s Slow Full-Page Wash Toggle) */}
                  {onToggleDynamicTone && (
                    <div className="pt-3 border-t border-white/[0.08]">
                      <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.09] flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F6F5F1]">
                            <Sparkles className="m3e-tone-transition w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                            <span>Dinamik Müzik Tonu</span>
                          </div>
                          <p className="text-[11px] text-[#ABA79E] leading-relaxed">
                            {dynamicToneEnabled
                              ? 'Şarkı değiştikçe albüm kapağının renk tonu ~2 saniyede yumuşakça sayfayı kaplar.'
                              : 'Sabit Lisphere Narenciye-Altın imza tonu aktif.'}
                          </p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={dynamicToneEnabled}
                          aria-label="Dinamik Müzik Tonu"
                          onClick={() => {
                            triggerHaptic(14);
                            onToggleDynamicTone(!dynamicToneEnabled);
                          }}
                          className={`m3e-tone-transition relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition cursor-pointer active:scale-95 ${
                            dynamicToneEnabled
                              ? 'bg-[var(--m3-tonal-primary,#D8EE78)] border-transparent'
                              : 'bg-white/[0.12] border-white/[0.16]'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
                              dynamicToneEnabled
                                ? 'translate-x-6 bg-[#161B06]'
                                : 'translate-x-1 bg-[#F6F5F1]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Section 1: Görünürlük & Gizlilik Modu (Herkese Açık | Sadece Arkadaşlar | Hayalet Mod) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[#F6F5F1]">
                          Frekans Görünürlüğü
                        </h4>
                        <p className="text-xs font-normal text-[#ABA79E]">
                          Seni canlı şarkı odalarında ve zaman rayında kimlerin görebileceğini seç
                        </p>
                      </div>
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-lg bg-[#272522] border border-white/[0.08] text-[#F6F5F1] shrink-0">
                        {userProfile.privacyMode === 'private'
                          ? 'Hayalet Mod'
                          : userProfile.privacyMode === 'friends_only'
                          ? 'Sadece Arkadaşlar'
                          : 'Herkese Açık'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          {
                            id: 'public' as const,
                            label: 'Herkese Açık',
                            desc: 'Tüm canlı odalarda görünür',
                            icon: <Globe className="w-4 h-4 text-[#16A34A] dark:text-[#22C55E]" />,
                          },
                          {
                            id: 'friends_only' as const,
                            label: 'Sadece Arkadaşlar',
                            desc: 'Yalnızca arkadaşların görür',
                            icon: <Users className="w-4 h-4 text-[#111113] dark:text-[#F6F5F1]" />,
                          },
                          {
                            id: 'private' as const,
                            label: 'Hayalet Mod',
                            desc: 'Odada tamamen görünmez',
                            icon: <EyeOff className="w-4 h-4 text-[#63636B] dark:text-[#ABA79E]" />,
                          },
                        ] as const
                      ).map((modeOpt) => {
                        const isSelected = (userProfile.privacyMode || 'public') === modeOpt.id;
                        return (
                          <button
                            key={modeOpt.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(15);
                              onUpdatePrivacyMode(modeOpt.id);
                            }}
                            className={`p-3 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1.5 active:scale-95 ${
                              isSelected
                                ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] border-[#111113]/35 dark:border-white/35 text-[#111113] dark:text-[#F6F5F1] shadow-sm ring-1 ring-[#111113]/20 dark:ring-white/25'
                                : 'bg-[#FAF9F6] dark:bg-[#272522] border-[#E6E4DF] dark:border-white/[0.06] text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1]'
                            }`}
                          >
                            {modeOpt.icon}
                            <div className="min-w-0">
                              <div
                                className={`text-xs font-semibold leading-tight ${
                                  isSelected
                                    ? 'text-[#111113] dark:text-[#F6F5F1]'
                                    : 'text-[#63636B] dark:text-[#ABA79E]'
                                }`}
                              >
                                {modeOpt.label}
                              </div>
                              <div className="text-xs text-[#63636B] dark:text-[#ABA79E] hidden sm:block mt-0.5">
                                {modeOpt.desc}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section 2: Lisphere Hesabı & Bulut Senkron (Google Kimliği) */}
                  <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <h4 className="text-xs font-semibold text-[#F6F5F1] flex items-center gap-2">
                          <UserIcon className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                          <span>Lisphere Hesabı &amp; Bulut Senkron</span>
                        </h4>
                        <p className="text-xs text-[#ABA79E]">
                          Saniye İzleri, arkadaşlık ve sohbetlerin cihazlar arasında senkron kalır
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
                          isGoogleAuthenticated
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-white/[0.08] text-[#ABA79E]'
                        }`}
                      >
                        {isGoogleAuthenticated ? 'Aktif' : 'Misafir'}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {isGoogleAuthenticated && googleUser?.photoUrl ? (
                          <img
                            src={googleUser.photoUrl}
                            alt={googleUser.name}
                            className="w-10 h-10 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#ABA79E] shrink-0">
                            <UserIcon className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F6F5F1] truncate">
                            {isGoogleAuthenticated && googleUser?.name
                              ? googleUser.name
                              : userProfile.youtubeAccount?.name || userProfile.name}
                          </div>
                          <div className="text-xs text-[#ABA79E] truncate">
                            {isGoogleAuthenticated && googleUser?.email
                              ? googleUser.email
                              : userProfile.youtubeAccount?.email ||
                                userProfile.email ||
                                'Bulut senkronizasyonu için giriş yapılmadı'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                        {isGoogleAuthenticated ? (
                          <>
                            {hasActiveYouTubeToken && onSyncTaste && (
                              <button
                                type="button"
                                disabled={isGoogleLoading || isSyncingNow}
                                onClick={handleSyncYouTubeLibrary}
                                className="flex-1 py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#F6F5F1] font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer min-h-[38px]"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    isSyncingNow
                                      ? 'animate-spin text-[var(--m3-tonal-primary,#D8EE78)]'
                                      : ''
                                  }`}
                                />
                                <span>{isSyncingNow ? 'Yenileniyor...' : 'Kütüphaneyi Yenile'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isGoogleLoading || isSyncingNow}
                              onClick={onGoogleSignIn}
                              className="flex-1 py-2 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-[#F6F5F1]/85 text-xs font-medium transition cursor-pointer min-h-[38px]"
                            >
                              Hesap Değiştir
                            </button>

                            {onGoogleSignOut && (
                              <button
                                type="button"
                                disabled={isGoogleLoading}
                                onClick={onGoogleSignOut}
                                className="py-2 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition cursor-pointer min-h-[38px]"
                              >
                                Oturumu Kapat
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isGoogleLoading}
                            onClick={onGoogleSignIn}
                            className="w-full py-2.5 px-4 rounded-full m3-tonal-cta font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer min-h-[42px]"
                          >
                            {isGoogleLoading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Bağlanıyor...</span>
                              </>
                            ) : (
                              <>
                                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    fill="#4285F4"
                                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                  />
                                  <path
                                    fill="#34A853"
                                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                  />
                                  <path
                                    fill="#FBBC05"
                                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                                  />
                                  <path
                                    fill="#EA4335"
                                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                  />
                                </svg>
                                <span>Google ile Giriş Yap</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {syncDiagnosticError && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center justify-between gap-2">
                        <span>{syncDiagnosticError}</span>
                        {onClearSyncError && (
                          <button
                            type="button"
                            onClick={onClearSyncError}
                            className="text-zinc-400 hover:text-white cursor-pointer"
                            aria-label="Hata mesajını kapat"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 2.2: Sıfır OAuth Çalma Listesi Linki İçe Aktar */}
                  {onImportPlaylist && (
                    <div className="space-y-2.5 pt-4 border-t border-white/[0.08]">
                      <div className="space-y-0.5">
                        <h4 className="text-xs font-semibold text-[#F6F5F1] flex items-center gap-2">
                          <Link2 className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                          <span>Çalma Listesi Linki İçe Aktar</span>
                        </h4>
                        <p className="text-[11px] text-[#ABA79E] leading-relaxed">
                          Hesap bağlamadan YouTube veya YouTube Music çalma listesi linkini yapıştırıp kütüphanene ekle.
                        </p>
                      </div>

                      <form onSubmit={handleImportPlaylistLinkSubmit} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={playlistUrlInput}
                          onChange={(e) => {
                            setPlaylistUrlInput(e.target.value);
                            if (playlistImportError) setPlaylistImportError(null);
                          }}
                          placeholder="https://music.youtube.com/playlist?list=..."
                          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-[#121210]/70 border border-white/[0.10] text-xs text-[#F6F5F1] placeholder:text-[#ABA79E]/60 focus:outline-none focus:border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.45)]"
                        />
                        <button
                          type="submit"
                          disabled={!playlistUrlInput.trim() || isImportingPlaylistUrl}
                          className="m3-tonal-cta px-4 py-2.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-45 cursor-pointer flex items-center gap-1.5 min-h-[38px]"
                        >
                          {isImportingPlaylistUrl ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Ekle</span>
                        </button>
                      </form>

                      {playlistImportError && (
                        <p className="text-[11px] text-rose-300">{playlistImportError}</p>
                      )}
                    </div>
                  )}

                  {/* Section 2.5: Canlı Dış Oynatıcı Senkronu (Yalnızca aktif/yapılandırılmış bir kanal varsa gösterilir) */}
                  {showExternalSyncSection && (
                    <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <h4 className="text-xs font-semibold text-white flex items-center gap-2">
                            <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>Canlı Dış Oynatıcı Senkronu</span>
                          </h4>
                          <p className="text-xs text-[#ABA79E]">
                            Aktif eşlikçi kanalındaki parçayı otomatik takip eder
                          </p>
                        </div>
                        {externalChannels.externalPlaybackActive && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">
                            Senkron Aktif
                          </span>
                        )}
                      </div>

                      <div className="rounded-2xl bg-white/[0.025] border border-white/[0.06] divide-y divide-white/[0.06]">
                        {(externalChannels.spotifyConnected || hasConfiguredSpotifyOAuth) && (
                          <div className="p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                                  <Disc3 className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white truncate">
                                    Spotify Canlı Takip
                                  </div>
                                  <div className="text-xs text-[#ABA79E] truncate">
                                    {externalChannels.spotifyConnected
                                      ? externalChannels.spotifyDisplayName
                                        ? `${externalChannels.spotifyDisplayName} · Canlı dinleniyor`
                                        : 'Canlı dinleniyor'
                                      : 'Anlık parça takibi'}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {externalChannels.spotifyConnected ? (
                                  <>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-xs font-semibold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                      <span>Bağlı</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={handleDisconnectSpotify}
                                      className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition cursor-pointer"
                                    >
                                      Kes
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={spotifyConnecting}
                                    onClick={handleConnectSpotify}
                                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                                  >
                                    {spotifyConnecting ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Bağlanıyor...</span>
                                      </>
                                    ) : (
                                      <span>Bağla</span>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            {spotifyError && (
                              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#ABA79E] flex items-center justify-between gap-2">
                                <span>{spotifyError}</span>
                                <button
                                  type="button"
                                  onClick={() => setSpotifyError(null)}
                                  className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {externalChannels.chromeExtensionConnected && (
                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-rose-500/12 border border-rose-500/25 flex items-center justify-center text-rose-400 shrink-0">
                                <Puzzle className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  Chrome Eklentisi
                                </div>
                                <div className="text-xs text-[#ABA79E] truncate">
                                  Tarayıcı eklentisi canlı sinyal gönderiyor
                                </div>
                              </div>
                            </div>

                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-xs font-semibold shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span>Bağlı</span>
                            </span>
                          </div>
                        )}

                        {externalChannels.mobileBridgeLive && (
                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.28)] flex items-center justify-center text-[var(--m3-tonal-primary,#D8EE78)] shrink-0">
                                <Smartphone className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  Android Eşlikçi Köprüsü
                                </div>
                                <div className="text-xs text-[#ABA79E] truncate">
                                  Cihazdan canlı şarkı yakalama aktif
                                </div>
                              </div>
                            </div>

                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-xs font-semibold shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span>Bağlı</span>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Section 3: Güvenlik, Engellenenler & KVKK (Store Compliance) */}
                  <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F6F5F1]">
                      <Shield className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)]" />
                      <span>Güvenlik, Engellenenler &amp; Gizlilik</span>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-3">
                      <p className="text-[11px] text-[#ABA79E] leading-relaxed">
                        Lisphere hassas GPS konum takibi yapmaz; profil görünürlüğün ve saniye
                        izlerin tamamen kendi kontrolündedir. İstediğin kişiyi engelleyebilir veya
                        hesabını tek dokunuşla kalıcı olarak silebilirsin.
                      </p>

                      {/* Legal & Policy Links (KVKK / Store Compliance) */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-[#121210]/60 border border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(12);
                              setActiveLegalDoc('privacy');
                            }}
                            className="flex items-center gap-1.5 min-w-0 text-left text-[11px] font-semibold text-[#F6F5F1] hover:text-[var(--m3-tonal-primary,#D8EE78)] transition cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                            <span className="truncate">Gizlilik Politikası</span>
                          </button>
                          <a
                            href="/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Gizlilik Politikasını yeni sekmede aç"
                            className="text-[#ABA79E] hover:text-white transition shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-[#121210]/60 border border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(12);
                              setActiveLegalDoc('terms');
                            }}
                            className="flex items-center gap-1.5 min-w-0 text-left text-[11px] font-semibold text-[#F6F5F1] hover:text-[var(--m3-tonal-primary,#D8EE78)] transition cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                            <span className="truncate">Kullanım Koşulları</span>
                          </button>
                          <a
                            href="/terms"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Kullanım Koşullarını yeni sekmede aç"
                            className="text-[#ABA79E] hover:text-white transition shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>

                      {/* Blocked Users Management */}
                      <div className="pt-2 border-t border-white/[0.06] space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#F6F5F1] flex items-center gap-1.5">
                            <Ban className="w-3.5 h-3.5 text-[#ABA79E]" />
                            <span>Engellenen Kullanıcılar</span>
                          </span>
                          <span className="text-[#ABA79E] tabular-nums">
                            {blockedUserIds.length} kişi
                          </span>
                        </div>

                        {blockedUserIds.length === 0 ? (
                          <div className="text-[11px] text-[#ABA79E]/80">
                            Engellenmiş kullanıcı bulunmuyor.
                          </div>
                        ) : (
                          <div className="space-y-1.5 max-h-32 overflow-y-auto no-scrollbar">
                            {blockedUserIds.map((blockedId) => (
                              <div
                                key={blockedId}
                                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#121210]/60 border border-white/[0.06]"
                              >
                                <span className="text-xs text-[#F6F5F1] truncate">
                                  Kullanıcı ({blockedId.slice(0, 12)})
                                </span>
                                {onUnblockUser && (
                                  <button
                                    type="button"
                                    onClick={() => onUnblockUser(blockedId)}
                                    className="text-[11px] font-semibold text-[var(--m3-tonal-primary,#D8EE78)] hover:underline cursor-pointer shrink-0"
                                  >
                                    Engeli Kaldır
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Account Sign-Out & Permanent Deletion (Apple 5.1.1v / Google Play Data Deletion) */}
                  <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
                    {onLogout && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          setShowSettingsModal(false);
                          onLogout();
                        }}
                        className="w-full min-h-[44px] py-2.5 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-[#F6F5F1] font-semibold text-xs flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Çıkış Yap</span>
                      </button>
                    )}

                    {onDeleteAccount && (
                      <div className="space-y-2">
                        {!deleteConfirmOpen ? (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(16);
                              setDeleteConfirmOpen(true);
                              setDeleteConfirmText('');
                              setDeleteAccountError(null);
                            }}
                            className="w-full min-h-[42px] py-2.5 px-4 rounded-full bg-rose-500/10 hover:bg-rose-500/18 border border-rose-500/25 text-rose-400 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Hesabımı ve Tüm Verilerimi Kalıcı Olarak Sil</span>
                          </button>
                        ) : (
                          <div
                            ref={deleteConfirmRef}
                            className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2.5"
                          >
                            <div className="text-xs font-bold text-rose-300">
                              Hesabını kalıcı olarak silmek istediğine emin misin?
                            </div>
                            <p className="text-[11px] text-rose-200/80 leading-relaxed">
                              Bu işlem geri alınamaz. Bulut profilin, saniye izlerin ve yerel
                              kayıtların silinir. Onaylamak için aşağıya <strong>SIL</strong> yaz.
                            </p>
                            <input
                              type="text"
                              value={deleteConfirmText}
                              onChange={(e) => setDeleteConfirmText(e.target.value)}
                              placeholder="Onaylamak için SIL yaz..."
                              className="w-full px-3 py-2 rounded-xl bg-[#121210] border border-rose-500/35 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                            />
                            {deleteAccountError && (
                              <p className="text-[11px] text-rose-300">{deleteAccountError}</p>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmOpen(false)}
                                className="flex-1 py-2 rounded-full bg-white/[0.08] text-xs font-semibold text-white cursor-pointer"
                              >
                                Vazgeç
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isDeletingAccount ||
                                  deleteConfirmText.trim().toUpperCase() !== 'SIL'
                                }
                                onClick={handleConfirmDeleteAccount}
                                className="flex-1 py-2 rounded-full bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                {isDeletingAccount ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                                <span>Kalıcı Olarak Sil</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Sticky Bottom Footer: Değişiklikleri Kaydet */}
            <div className="sticky bottom-0 px-6 py-3.5 bg-[#1E1D1A]/95 backdrop-blur-md border-t border-white/[0.08] flex items-center gap-2.5 shrink-0 z-20">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 min-h-[44px] py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-white/80 hover:text-white font-semibold text-xs transition cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleSaveSettingsChanges}
                className="m3-tonal-cta flex-1 min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs shadow-sm active:scale-[0.98] cursor-pointer"
              >
                Değişiklikleri Kaydet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: M3E MÜZİKAL AURA & FREKANS KİMLİK KARTI (9:16 PNG STORY)
         ===================================================================== */}
      <MomentAuraShareModal
        isOpen={showStoryCardModal}
        mode="aura"
        auraData={{
          userName: userProfile.youtubeAccount?.name || userProfile.name || 'Dinleyici',
          userHandle: userProfile.youtubeAccount?.handle || '@lisphere',
          auraTitle: weeklyPersona,
          auraDesc: weeklyPersonaDesc,
          topGenres: sortedWeeklyGenres.map((g) => g.genre),
          topArtists: sortedWeeklyArtists.map((a) => a.name),
          weeklyMinutes: weeklyHours * 60 + weeklyRemainingMinutes,
          momentsCount: getTotalMomentDropsCount(),
        }}
        onClose={() => setShowStoryCardModal(false)}
        onShowToast={(msg) => {
          setToastNotice(msg);
          window.setTimeout(() => setToastNotice(null), 3000);
        }}
      />

      {/* =====================================================================
          TOP 4 VİTRİN ŞARKI SEÇİCİ MODAL
         ===================================================================== */}
      {editingTop4Slot !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setEditingTop4Slot(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md ls-vinyl-glass rounded-[28px] p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
              <div>
                <h3 className="m3-display-title text-base font-extrabold text-[#F6F5F1] flex items-center gap-2">
                  <span>Vitrin #{editingTop4Slot + 1} İçin Parça Seç</span>
                </h3>
                <p className="text-xs text-[#ABA79E] mt-0.5">
                  Kütüphanenden, favorilerinden veya haftalık parçalarından seç
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTop4Slot(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-[#ABA79E] hover:text-[#F6F5F1] flex items-center justify-center transition cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#ABA79E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={top4SearchQuery}
                onChange={(e) => setTop4SearchQuery(e.target.value)}
                placeholder="Şarkı veya sanatçı adı ara..."
                className="w-full pl-10 pr-3.5 py-2.5 rounded-full bg-[#121210]/70 border border-white/[0.10] text-xs text-[#F6F5F1] placeholder-[#ABA79E]/70 focus:outline-none focus:border-[var(--m3-tonal-primary,#D8EE78)]"
                autoFocus
              />
            </div>

            {/* Song List */}
            <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5 divide-y divide-white/[0.06]">
              {allAvailableSongsForVitrin
                .filter((s) => {
                  if (!top4SearchQuery.trim()) return true;
                  const q = top4SearchQuery.toLowerCase();
                  return (
                    s.title.toLowerCase().includes(q) ||
                    s.artist.toLowerCase().includes(q) ||
                    (s.album && s.album.toLowerCase().includes(q))
                  );
                })
                .map((song, idx) => {
                  const isSelected = displayedTop4Tracks[editingTop4Slot]?.id === song.id;
                  return (
                    <div
                      key={`${song.id}-${idx}`}
                      onClick={() => handleAssignSongToTop4Slot(song, editingTop4Slot)}
                      className={`m3e-tone-transition pt-2.5 pb-2.5 px-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition ${
                        isSelected
                          ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.36)] text-[var(--m3-tonal-primary,#D8EE78)]'
                          : 'hover:bg-white/[0.06] text-[#F6F5F1]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#272522] shrink-0 relative">
                          {song.coverUrl ? (
                            <img src={song.coverUrl} alt={song.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className={`w-full h-full bg-gradient-to-br ${song.coverGradient || 'from-stone-800 to-black'} flex items-center justify-center`}>
                              <Music className="w-4 h-4 text-white/60" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{song.title}</div>
                          <div className="text-xs text-[#ABA79E] truncate">{song.artist}</div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5">
                        {isSelected ? (
                          <span className="m3-tonal-cta text-xs font-bold px-2.5 py-0.5 rounded-full">
                            Seçili
                          </span>
                        ) : (
                          <span className="m3e-tone-transition text-xs font-semibold text-[var(--m3-tonal-primary,#D8EE78)] hover:underline">
                            Ata +
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
          </>,
          document.body
        )}
      <LegalDocumentModal
        docType={activeLegalDoc}
        onChangeDocType={setActiveLegalDoc}
        onClose={() => setActiveLegalDoc(null)}
      />
    </div>
  );
});
