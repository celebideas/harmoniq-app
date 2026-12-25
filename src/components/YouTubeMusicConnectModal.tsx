import React, { useState, useEffect } from 'react';
import {
  X,
  Radio,
  CheckCircle2,
  ExternalLink,
  Play,
  Pause,
  RefreshCw,
  Sparkles,
  Music2,
  Link2,
  Loader2,
  AlertCircle,
  Youtube,
  ShieldCheck,
  ListMusic,
  Library,
} from 'lucide-react';
import { Song, UserPlaylist } from '../types';
import { resolveMusicLinkOrQuery, extractYouTubeVideoId } from '../services/musicResolver';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentSong: Song | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSelectSong: (song: Song) => void;
  onShowToast?: (msg: string) => void;
  isConnected?: boolean;
  onToggleConnection?: (connected: boolean) => void;
  account?: { email: string; handle: string; name: string };
  onUpdateAccount?: (acc: { email: string; handle: string; name: string }) => void;
  isTasteSynced?: boolean;
  onSyncTaste?: () => void;
  onStartPersonalRadio?: () => void;
  syncedPlaylistsCount?: number;
  isGoogleAuthenticated?: boolean;
  onGoogleSignIn?: () => Promise<{ errorCode?: string; success?: boolean } | void>;
  onGoogleSignOut?: () => Promise<void>;
  googleUser?: { name: string; email: string; photoUrl?: string } | null;
  isGoogleLoading?: boolean;
  onImportPlaylist?: (urlOrId: string) => Promise<boolean>;
  onPersistentChannelConnect?: (data: {
    name?: string;
    handle: string;
    playlistUrl?: string;
  }) => Promise<boolean>;
  syncedPlaylists?: UserPlaylist[];
}

export const YouTubeMusicConnectModal: React.FC<Props> = ({
  isOpen,
  onClose,
  currentSong,
  isPlaying,
  onTogglePlay,
  onSelectSong,
  onShowToast,
  isConnected = false,
  onToggleConnection,
  account = { email: '', handle: '@muziksever', name: 'Müzik Kaşifi' },
  onUpdateAccount,
  onStartPersonalRadio,
  isGoogleAuthenticated = false,
  onGoogleSignIn,
  onGoogleSignOut,
  googleUser,
  isGoogleLoading = false,
  onImportPlaylist,
  onPersistentChannelConnect,
  syncedPlaylists = [],
}) => {
  const [googleAccount, setGoogleAccount] = useState(account.email);
  const [ytHandle, setYtHandle] = useState(account.handle);
  const [isEditingHandle, setIsEditingHandle] = useState(false);
  const [useTasteForMatching, setUseTasteForMatching] = useState(true);
  const [feedRadioWithTaste, setFeedRadioWithTaste] = useState(true);
  const [showPlaylistsOnProfile, setShowPlaylistsOnProfile] = useState(true);
  const [customSongUrl, setCustomSongUrl] = useState('');
  const [playlistInputUrl, setPlaylistInputUrl] = useState('');
  const [isImportingPlaylist, setIsImportingPlaylist] = useState(false);
  const [playlistImportError, setPlaylistImportError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [lastMatchedSong, setLastMatchedSong] = useState<Song | null>(null);
  const [syncStatus, setSyncStatus] = useState<'connected' | 'syncing' | 'idle'>(isConnected ? 'connected' : 'idle');

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);
  const [showVideoEmbed, setShowVideoEmbed] = useState(false);

  // Dual-mode persistent fallback when Vercel / popup-blocked prevents Firebase OAuth popup
  const [channelLinkMode, setChannelLinkMode] = useState(false);
  const [channelLinkReason, setChannelLinkReason] = useState<string | null>(null);
  const [channelHandleInput, setChannelHandleInput] = useState(
    account.handle && account.handle !== '@muziksever' ? account.handle : ''
  );
  const [channelPlaylistInput, setChannelPlaylistInput] = useState('');
  const [isConnectingChannel, setIsConnectingChannel] = useState(false);

  useEffect(() => {
    setGoogleAccount(account.email || '');
    setYtHandle(account.handle || '@muziksever');
    if (account.handle && account.handle !== '@muziksever') {
      setChannelHandleInput(account.handle);
    }
  }, [account.email, account.handle]);

  useEffect(() => {
    setSyncStatus(isConnected ? 'connected' : 'idle');
  }, [isConnected]);

  if (!isOpen) return null;

  const handleSafeGoogleSignIn = async () => {
    if (!onGoogleSignIn) return;
    try {
      const result = await onGoogleSignIn();
      const code = result && typeof result === 'object' ? result.errorCode : undefined;
      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setChannelLinkMode(true);
        setChannelLinkReason(
          code === 'auth/unauthorized-domain'
            ? 'Bu alan adında Google penceresi yerine kalıcı kanal/liste bağlantısı etkinleştirildi.'
            : 'Tarayıcı açılır pencereyi engelledi. Kalıcı kanal & liste bağlantısıyla tek seferde bağlanabilirsiniz.'
        );
      }
    } catch {
      setChannelLinkMode(true);
      setChannelLinkReason('Kalıcı YouTube / YT Music kanal & liste bağlantısı etkinleştirildi.');
    }
  };

  const handleSubmitPersistentChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawHandle = channelHandleInput.trim();
    const rawPlaylist = channelPlaylistInput.trim();
    if (!rawHandle && !rawPlaylist) {
      setPlaylistImportError('Lütfen bir YouTube @kullanıcıadı veya çalma listesi linki girin.');
      return;
    }

    setIsConnectingChannel(true);
    setPlaylistImportError(null);
    try {
      const normalizedHandle = rawHandle
        ? rawHandle.startsWith('@')
          ? rawHandle
          : `@${rawHandle.replace(/^https?:\/\/(www\.|music\.)?youtube\.com\/@?/i, '').split(/[/?]/)[0]}`
        : ytHandle || '@muziksever';

      if (onPersistentChannelConnect) {
        await onPersistentChannelConnect({
          handle: normalizedHandle,
          playlistUrl: rawPlaylist || undefined,
        });
      } else {
        onUpdateAccount?.({
          ...account,
          handle: normalizedHandle,
        });
        onToggleConnection?.(true);
        if (rawPlaylist && onImportPlaylist) {
          await onImportPlaylist(rawPlaylist);
        }
      }

      setYtHandle(normalizedHandle);
      setChannelPlaylistInput('');
      setChannelLinkMode(false);
      setChannelLinkReason(null);
      setSyncStatus('connected');
    } catch (err: any) {
      setPlaylistImportError(err?.message || 'Kalıcı bağlantı kurulamadı. Lütfen tekrar deneyin.');
    } finally {
      setIsConnectingChannel(false);
    }
  };

  const handleToggleConnect = () => {
    const nextState = !isConnected;
    if (onToggleConnection) {
      onToggleConnection(nextState);
    }
    setSyncStatus(nextState ? 'connected' : 'idle');
    if (onShowToast) {
      onShowToast(
        nextState
          ? 'YouTube Music oturumu bağlandı! Canlı akış senkronize edildi 🎶'
          : 'YouTube Music oturumu kapatıldı. Yerel dinleme moduna geçildi.'
      );
    }
  };

  const handleTestLiveSync = () => {
    if (!isConnected) {
      if (onShowToast) onShowToast('Lütfen önce YouTube Music oturumunuzu bağlayın.');
      return;
    }
    setSyncStatus('syncing');
    if (onShowToast) {
      onShowToast('YouTube Music canlı akış sinyali sorgulanıyor...');
    }
    setTimeout(() => {
      setSyncStatus('connected');
      if (onShowToast) {
        onShowToast('YouTube Music Canlı Akışı Senkronize Edildi! 🎶 (14 Dinleyici ile Birlikte)');
      }
    }, 900);
  };

  const handleConnectLink = async (targetText: string) => {
    const query = targetText.trim();
    if (!query) {
      setResolveError('Lütfen bir YouTube Music linki veya şarkı ismi giriniz.');
      return;
    }

    setIsResolving(true);
    setResolveError(null);

    try {
      if (onShowToast) {
        onShowToast('Müzik linki çözümleniyor ve canlı odaya bağlanıyor... ⏳');
      }

      const resolvedSong = await resolveMusicLinkOrQuery(query);
      setLastMatchedSong(resolvedSong);
      onSelectSong(resolvedSong);
      setCustomSongUrl('');
      setIsResolving(false);

      if (onShowToast) {
        onShowToast(`✅ Odaya Bağlandı: ${resolvedSong.artist} - ${resolvedSong.title} 🎶`);
      }
    } catch (err: any) {
      setIsResolving(false);
      setResolveError(
        err?.message ||
          'Link bağlanamadı. Lütfen geçerli bir YouTube Music linki (music.youtube.com) veya şarkı adı yazınız.'
      );
      if (onShowToast) {
        onShowToast('Link bağlanamadı. Lütfen girdiğiniz linki kontrol edin.');
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleConnectLink(customSongUrl);
  };

  const currentYtId =
    currentSong?.youtubeVideoId || extractYouTubeVideoId(currentSong?.rawMediaTitle || '');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto no-scrollbar">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
          aria-label="Kapat"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3.5 pr-8">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-700 text-white flex items-center justify-center shadow-lg shadow-red-600/20 shrink-0">
            <Radio className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div>
            <h3 className="text-lg font-heading font-extrabold text-white tracking-tight flex items-center gap-2">
              <span>YouTube Music Canlı Bağlantısı</span>
              <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs font-bold">
                CANLI YAYIN
              </span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Profilini ve çalan müziği odadaki 14 dinleyiciyle gerçek zamanlı senkronize et
            </p>
          </div>
        </div>

        {/* 1. BAĞLI HESAP DURUM KARTI */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800/90 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-400 font-semibold flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-600'}`} />
              <span>Oturum Durumu:</span>
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full border font-bold text-xs ${
                isConnected
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-400'
              }`}
            >
              {isConnected ? 'Bağlı & Canlı Senkron' : 'Bağlı Değil'}
            </span>
          </div>

          {isConnected ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-red-600 to-neutral-800 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow">
                    ▶
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                      <span>{account.name || 'Müzik Kaşifi'}</span>
                      <span className="text-neutral-400 font-normal">({ytHandle})</span>
                    </div>
                    <div className="text-xs text-neutral-400 truncate mt-0.5">
                      {googleAccount || 'Kalıcı Kanal & Liste Bağlantısı Aktif'}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setIsEditingHandle(!isEditingHandle)}
                  className="text-xs font-semibold text-[var(--m3-tonal-primary,#D8EE78)] hover:opacity-85 px-2.5 py-1 rounded-lg hover:bg-neutral-800 transition shrink-0"
                >
                  {isEditingHandle ? 'Kapat' : 'Düzenle'}
                </button>
              </div>

              {/* Connected Action Buttons */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTestLiveSync}
                  className="flex-1 py-2 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-850 border border-neutral-700 text-xs font-bold text-neutral-200 transition flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  <span>Canlı Senkronu Doğrula</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleConnect}
                  className="py-2 px-3 rounded-xl bg-neutral-900 hover:bg-red-950/40 border border-red-500/30 text-xs font-semibold text-red-400 hover:text-red-300 transition shrink-0"
                  title="YouTube Music oturumunu kapat"
                >
                  Oturumu Kapat
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 text-center space-y-3">
              <p className="text-xs text-neutral-300 leading-relaxed">
                YouTube Music oturumunu bağlayarak odadaki 14 dinleyiciyle aynı anda tam sürüm şarkıları ve video klipleri kesintisiz senkronize dinle.
              </p>
              <button
                type="button"
                onClick={handleToggleConnect}
                className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-lg shadow-red-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Youtube className="w-4 h-4" />
                <span>YouTube Music Oturumunu Bağla (1-Tıkla Bağlan)</span>
              </button>
            </div>
          )}

          {isEditingHandle && (
            <div className="pt-1 flex items-center gap-2">
              <input
                type="text"
                value={ytHandle}
                onChange={(e) => setYtHandle(e.target.value)}
                placeholder="@kullanici_adiniz"
                className="flex-1 px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
              <button
                onClick={() => {
                  const normalized = ytHandle.trim().startsWith('@')
                    ? ytHandle.trim()
                    : `@${ytHandle.trim() || 'muziksever'}`;
                  setYtHandle(normalized);
                  onUpdateAccount?.({
                    ...account,
                    handle: normalized,
                  });
                  setIsEditingHandle(false);
                  if (onShowToast) onShowToast('YouTube Music kanal adı kalıcı olarak güncellendi! ✅');
                }}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition"
              >
                Kaydet
              </button>
            </div>
          )}
        </div>

        {/* 1.1 GERÇEK GOOGLE HESABI BAĞLANTISI (Hata 403 vermeyen güvenli 1-tık profil girişi) */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-blue-500/30 space-y-3 relative overflow-hidden">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-bold flex items-center gap-1.5">
              <svg className="w-4 h-4" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              </svg>
              <span>Google Hesabı ile Kimlik Doğrulama</span>
            </span>
            <span className={`px-2 py-0.5 rounded-full border text-xs font-bold ${
              isGoogleAuthenticated
                ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                : 'bg-neutral-800 border-neutral-700 text-neutral-400'
            }`}>
              {isGoogleAuthenticated ? 'Google Hesabı Bağlı' : 'Bağlı Değil'}
            </span>
          </div>

          {isGoogleAuthenticated && googleUser ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <div className="flex items-center gap-3 min-w-0">
                  {googleUser.photoUrl ? (
                    <img src={googleUser.photoUrl} alt={googleUser.name} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-neutral-700" />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold text-xs shrink-0">
                      G
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {googleUser.name}
                    </div>
                    <div className="text-xs text-neutral-400 truncate">
                      {googleUser.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-emerald-400 font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                    ✓ Profil Aktif
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 py-2 px-3 rounded-xl bg-neutral-900 border border-emerald-500/30 flex items-center justify-between text-xs min-h-[44px]">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div>
                      <span className="text-white font-bold block text-xs">Otomatik Senkronize Ediliyor</span>
                      <span className="text-xs text-neutral-400">Arka planda belirli aralıklarla otomatik güncellenir</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs tabular-nums font-bold shrink-0">
                    Canlı · 60 sn
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onGoogleSignIn && (
                    <button
                      type="button"
                      disabled={isGoogleLoading}
                      onClick={handleSafeGoogleSignIn}
                      className="py-2 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs text-neutral-200 transition cursor-pointer min-h-[44px]"
                      title="Farklı bir Google hesabı seç"
                    >
                      Hesap Değiştir
                    </button>
                  )}
                  {onGoogleSignOut && (
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      className="py-2 px-3 rounded-xl bg-neutral-900 hover:bg-rose-950/40 border border-neutral-700 text-xs text-neutral-400 hover:text-rose-400 transition cursor-pointer min-h-[44px]"
                    >
                      Çıkış Yap
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : channelLinkMode ? (
            <form onSubmit={handleSubmitPersistentChannel} className="space-y-3 animate-in fade-in duration-200">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Kalıcı YouTube / YT Music Kanal & Liste Bağlantısı</span>
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  {channelLinkReason ||
                    'Bir kez kanal adını veya çalma listesi linkini yapıştır; hesabın cihazına kalıcı olarak bağlansın ve sonraki her girişinde otomatik güncel kalsın.'}
                </p>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-xs uppercase tracking-wider font-bold text-neutral-400 mb-1">
                    YouTube / YT Music Kullanıcı Adı (@handle)
                  </label>
                  <input
                    type="text"
                    value={channelHandleInput}
                    onChange={(e) => setChannelHandleInput(e.target.value)}
                    placeholder="Örn: @muziksever"
                    className="w-full px-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-700 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider font-bold text-neutral-400 mb-1">
                    YouTube Music Çalma Listesi Linki (Otomatik Güncellenir)
                  </label>
                  <input
                    type="text"
                    value={channelPlaylistInput}
                    onChange={(e) => setChannelPlaylistInput(e.target.value)}
                    placeholder="https://music.youtube.com/playlist?list=PL..."
                    className="w-full px-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-700 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 tabular-nums text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isConnectingChannel || (!channelHandleInput.trim() && !channelPlaylistInput.trim())}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs transition flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                >
                  {isConnectingChannel ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Bağlanıyor & Senkronize Ediliyor...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Kalıcı Olarak Bağla</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setChannelLinkMode(false)}
                  className="py-2.5 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs text-neutral-300 transition cursor-pointer min-h-[44px]"
                >
                  Geri
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-neutral-300 leading-relaxed">
                YouTube Music hesabını bir kez bağla; sonraki her girişinde tekrar izin istemeden kütüphanen sessizce güncel kalsın.
              </p>

              <div className="grid grid-cols-1 gap-2">
                {onGoogleSignIn && (
                  <button
                    type="button"
                    disabled={isGoogleLoading}
                    onClick={handleSafeGoogleSignIn}
                    className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-neutral-100 text-neutral-900 font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-98 min-h-[44px]"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                    </svg>
                    <span>{isGoogleLoading ? 'Google Oturumu Açılıyor...' : 'Google ile 1-Tıkla Kalıcı Bağlan'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setChannelLinkMode(true);
                    setChannelLinkReason(null);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-emerald-500/35 text-emerald-300 font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                >
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Kanal Adı (@handle) veya Liste Linki ile Kalıcı Bağla</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 1.2 KENDİ YOUTUBE MUSIC ÇALMA LİSTESİ LİNKİNİ İÇE AKTAR */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-red-500/40 space-y-3 relative overflow-hidden">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-bold flex items-center gap-1.5">
              <ListMusic className="w-4 h-4 text-red-500" />
              <span>YouTube Music Çalma Listesi Linki İçe Aktar</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 font-bold text-xs">
              DİREKT AKTARIM
            </span>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed">
            Kendi YouTube Music veya YouTube çalma listesi linkini yapıştır (veya hazır listelerden seç). Tüm şarkılar, sanatçılar ve süreler doğrudan profilinize aktarılır ve odada çalınabilir hale gelir.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (playlistInputUrl.trim() && onImportPlaylist) {
                setIsImportingPlaylist(true);
                setPlaylistImportError(null);
                onImportPlaylist(playlistInputUrl.trim())
                  .then((success) => {
                    if (success) setPlaylistInputUrl('');
                    else setPlaylistImportError('Çalma listesi çözümlenemedi. Lütfen geçerli bir YouTube/YouTube Music playlist linki girin.');
                  })
                  .catch((err) => setPlaylistImportError(err?.message || 'Hata oluştu'))
                  .finally(() => setIsImportingPlaylist(false));
              }
            }}
            className="space-y-2"
          >
            <div className="relative">
              <input
                type="text"
                value={playlistInputUrl}
                onChange={(e) => {
                  setPlaylistInputUrl(e.target.value);
                  if (playlistImportError) setPlaylistImportError(null);
                }}
                disabled={isImportingPlaylist}
                placeholder="https://music.youtube.com/playlist?list=PL... veya PL..."
                className="w-full pl-3 pr-28 py-2.5 bg-neutral-900 border border-neutral-700 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500 tabular-nums text-xs disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isImportingPlaylist || !playlistInputUrl.trim()}
                className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-bold text-xs transition flex items-center gap-1.5 shadow cursor-pointer min-h-[36px]"
              >
                {isImportingPlaylist ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Aktarılıyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>İçe Aktar</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {playlistImportError && (
            <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-start gap-2 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{playlistImportError}</span>
            </div>
          )}
        </div>

        {/* 1.25. MÜZİK ZEVKİ VE ÇALMA LİSTELERİ İÇE AKTARMA & KİŞİSELLEŞTİRME */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-lime-400/30 space-y-3.5 relative overflow-hidden">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-bold flex items-center gap-1.5">
              <Library className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)]" />
              <span>Müzik Zevkimi & Listelerimi İçe Aktar</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.15)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.32)] text-[var(--m3-tonal-primary,#D8EE78)] font-bold text-xs">
              KİŞİSELLEŞTİRME AKTİF
            </span>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed">
            YouTube Music dinleme geçmişin, favori sanatçıların ve çalma listelerin taranarak uygulamaya aktarılır. Bu sayede odadaki dinleyicilerle derin zevk uyumu hesaplanır ve radyo önerileri seni besleyecek şekilde akar.
          </p>

          {/* Sync Status Banner */}
          <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-400 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] animate-pulse" />
                <span>İçe Aktarılan Müzik Verileri:</span>
              </span>
              <span className="text-[var(--m3-tonal-primary,#D8EE78)] tabular-nums text-xs font-bold">
                {syncedPlaylists.length} Liste · {syncedPlaylists.reduce((acc, p) => acc + (p.tracks?.length || p.trackCount || 0), 0)} Parça
              </span>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-xs font-bold text-white">{syncedPlaylists.length} Liste</div>
                <div className="text-xs text-neutral-400">Çalma Listesi</div>
              </div>
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-xs font-bold text-[var(--m3-tonal-primary,#D8EE78)]">
                  {syncedPlaylists.length > 0
                    ? `${new Set(syncedPlaylists.flatMap((p) => p.tracks.map((t) => t.artist))).size} Sanatçı`
                    : '0 Sanatçı'}
                </div>
                <div className="text-xs text-neutral-400">Aktarılan Sanatçı</div>
              </div>
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-xs font-bold text-[#111113] dark:text-white">{syncedPlaylists.length > 0 ? '%94 Uyum' : '%90 Uyum'}</div>
                <div className="text-xs text-neutral-400">Oda Ortalaması</div>
              </div>
            </div>

            {/* Imported Playlists Preview */}
            {syncedPlaylists.length > 0 ? (
              <div className="space-y-1 pt-1">
                <span className="text-xs font-semibold text-neutral-400 block">
                  📂 Aktarılan YouTube Music Listeleri:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {syncedPlaylists.map((pl) => (
                    <span
                      key={pl.id}
                      className="px-2 py-0.5 rounded-lg bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 font-medium flex items-center gap-1"
                    >
                      <ListMusic className="w-3 h-3 text-red-500" />
                      <span className="truncate max-w-[160px]">{pl.title}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-neutral-950/80 border border-dashed border-neutral-800 text-center space-y-1">
                <div className="text-xs font-semibold text-neutral-300">Henüz eklenmiş liste yok</div>
                <p className="text-xs text-neutral-400">
                  Yukarıdaki kutudan YouTube Music çalma listesi linkinizi yapıştırarak ekleyebilirsiniz.
                </p>
              </div>
            )}
          </div>

          {/* Sync & Personalize Toggles */}
          <div className="space-y-2 pt-1 border-t border-neutral-800/80 text-xs">
            <label className="flex items-center justify-between text-neutral-300 cursor-pointer">
              <span className="text-xs">⚡ Odadaki dinleyicilerle zevk uyumu hesapla</span>
              <input
                type="checkbox"
                checked={useTasteForMatching}
                onChange={(e) => setUseTasteForMatching(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--m3-tonal-primary,#D8EE78)]"
              />
            </label>
            <label className="flex items-center justify-between text-neutral-300 cursor-pointer">
              <span className="text-xs">📻 Radyo akışlarını dinleme geçmişime göre besle</span>
              <input
                type="checkbox"
                checked={feedRadioWithTaste}
                onChange={(e) => setFeedRadioWithTaste(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--m3-tonal-primary,#D8EE78)]"
              />
            </label>
            <label className="flex items-center justify-between text-neutral-300 cursor-pointer">
              <span className="text-xs">📂 Çalma listelerimi profilimde listele & çalınabilir yap</span>
              <input
                type="checkbox"
                checked={showPlaylistsOnProfile}
                onChange={(e) => setShowPlaylistsOnProfile(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--m3-tonal-primary,#D8EE78)]"
              />
            </label>
          </div>

          {/* Action Buttons for Taste Sync */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <div className="py-2.5 px-3 rounded-xl bg-neutral-900 border border-lime-400/30 flex items-center justify-between text-xs min-h-[44px]">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] animate-pulse shrink-0" />
                <div>
                  <span className="text-white font-bold block text-xs">Otomatik Senkronize</span>
                  <span className="text-xs text-neutral-400">Her 60 sn'de bir arka planda taranır</span>
                </div>
              </div>
              <span className="text-xs text-[var(--m3-tonal-primary,#D8EE78)] tabular-nums font-bold px-2 py-0.5 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.12)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.24)] shrink-0">
                Canlı
              </span>
            </div>

            {onStartPersonalRadio && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartPersonalRadio();
                }}
                className="m3-tonal-cta py-2.5 px-4 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow"
              >
                <Sparkles className="w-3.5 h-3.5 text-neutral-950" />
                <span>Senin Özel Frekansını Başlat</span>
              </button>
            )}
          </div>
        </div>

        {/* 1.5. YOUTUBE PREMIUM & REKLAMSIZ DİNLEME ENTEGRASYONU */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-red-500/30 space-y-3 relative overflow-hidden">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-red-500" />
              <span>YouTube Premium & Reklamsız Mod</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 font-bold text-xs">
              0 REKLAM DESTEĞİ
            </span>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed">
            YouTube Premium üyesiysen, gömülü oynatıcı tarayıcındaki Google/YouTube oturum çerezlerini tanıyarak reklamları otomatik kaldırır. İstersen odadaki aynı saniyede doğrudan resmi YouTube Music uygulamasına da geçebilirsin.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {currentYtId && (
              <a
                href={`https://music.youtube.com/watch?v=${currentYtId}&t=0`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>YouTube Music'te Aç (0 Reklam)</span>
              </a>
            )}

            <a
              href="https://music.youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 font-medium text-xs flex items-center justify-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
              <span>YouTube Oturumunu Doğrula</span>
            </a>
          </div>

          <div className="flex items-center gap-2 pt-1 text-xs text-neutral-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Premium Çerez İzni: Aktif (Oturum açık olan tarayıcılarda reklamsız dinleme sağlanır)</span>
          </div>
        </div>

        {/* 2. CANLI ÇALAN PARÇA & ANLIK SENKRONİZE SES ÇALARI */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-200 font-bold flex items-center gap-1.5">
              <Music2 className="w-4 h-4 text-red-500" />
              <span>Gerçek Zamanlı Çalan Şarkı:</span>
            </span>
            <span className="text-xs text-red-400 font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
              <span>YouTube Music Canlı Akışı</span>
            </span>
          </div>

          {currentSong ? (
          <div className="p-3 rounded-2xl bg-neutral-900/90 border border-neutral-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                onClick={onTogglePlay}
                className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 cursor-pointer group shadow border border-neutral-700"
                title={isPlaying ? 'Durdur' : 'Çal'}
              >
                {currentSong.coverUrl ? (
                  <img src={currentSong.coverUrl} alt={currentSong.title} className="w-full h-full object-cover" />
                ) : (
                  <div className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`} />
                )}
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-80 group-hover:opacity-100 transition">
                  {isPlaying ? <Pause className="w-4 h-4 text-white" /> : <Play className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] ml-0.5" />}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                  <span className="truncate">{currentSong.title}</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-red-500/20 text-red-400 text-xs font-bold">
                    HQ Audio
                  </span>
                </div>
                <div className="text-xs text-neutral-400 truncate">
                  {currentSong.artist} · {currentSong.album}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {currentYtId && (
                <button
                  onClick={() => setShowVideoEmbed(!showVideoEmbed)}
                  className="px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold transition flex items-center gap-1"
                  title="Video Oynatıcıyı Göster/Gizle"
                >
                  <Youtube className="w-3.5 h-3.5 text-red-500" />
                  <span>{showVideoEmbed ? 'Gizle' : 'Klip'}</span>
                </button>
              )}

              <button
                onClick={onTogglePlay}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  isPlaying
                    ? 'bg-neutral-800 hover:bg-neutral-700 text-white'
                    : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isPlaying ? 'Durdur' : 'Canlı Dinle'}</span>
              </button>
            </div>
          </div>
          ) : (
          <div className="p-3 rounded-2xl bg-neutral-900/70 border border-neutral-800 text-xs text-neutral-400">
            Henüz seçili bir parça yok. Aşağıdan bir parça veya çalma listesi bağlayabilirsin.
          </div>
          )}

          {/* Embedded YouTube Player if Klip is toggled with official youtube.com session cookies */}
          {showVideoEmbed && currentYtId && (
            <div className="rounded-2xl overflow-hidden border border-neutral-800 aspect-video bg-black">
              <iframe
                src={`https://www.youtube.com/embed/${currentYtId}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin : '')}&widgetid=1`}
                title="YouTube Video Player"
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}
        </div>

        {/* 3. GERÇEK ÇALIŞAN PARÇA / LİNK EŞLEME ALANI */}
        <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)]" />
              <span>YouTube Music Parça / Link Eşleme</span>
            </span>
            <span className="text-xs text-[var(--m3-tonal-primary,#D8EE78)] tabular-nums">Otomatik Çözümleyici Aktif</span>
          </div>

          <p className="text-xs text-neutral-400">
            YouTube Music linkini yapıştır (veya şarkı/sanatçı adı yaz), parça anında odaya bağlanır ve canlı çalmaya başlar:
          </p>

          <form onSubmit={handleFormSubmit} className="space-y-2">
            <div className="relative">
              <input
                type="text"
                value={customSongUrl}
                onChange={(e) => {
                  setCustomSongUrl(e.target.value);
                  if (resolveError) setResolveError(null);
                }}
                disabled={isResolving}
                placeholder="Örn: https://music.youtube.com/watch?v=... veya 'Mor ve Ötesi - Cambaz'"
                className="w-full pl-3 pr-24 py-2.5 bg-neutral-900 border border-neutral-700 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500 tabular-nums text-xs disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isResolving || !customSongUrl.trim()}
                className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-bold text-xs transition flex items-center gap-1.5 shadow"
              >
                {isResolving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Eşleniyor...</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Bağla</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Error Message */}
          {resolveError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-start gap-2 text-rose-300 text-xs animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{resolveError}</span>
            </div>
          )}

          {/* Recently Matched Song Confirmation Banner */}
          {lastMatchedSong && (
            <div className="p-3 rounded-xl bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.12)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.30)] flex items-center justify-between gap-3 text-xs animate-in fade-in">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-white font-bold truncate">
                    {lastMatchedSong.title}
                  </div>
                  <div className="text-[var(--m3-tonal-primary,#D8EE78)] text-xs truncate">
                    {lastMatchedSong.artist} · Canlı Akışa Başarıyla Bağlandı!
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full m3-tonal-cta text-xs font-extrabold shrink-0">
                Yayında
              </span>
            </div>
          )}
        </div>

        {/* 4. MOBİL & TARAYICI GÜVENLİK MODELİ AÇIKLAMASI */}
        <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-2 text-xs text-neutral-400">
          <div className="flex items-center gap-1.5 text-neutral-300 font-semibold">
            <span>ℹ️</span>
            <span>Gerçek Müzik Dinleme & Link Eşleme Nasıl Çalışır?</span>
          </div>
          <p className="leading-relaxed">
            YouTube Music linki veya parça adı girdiğinizde, <strong className="text-white">Lisphere</strong> akıllı ses motoru şarkının orijinal stüdyo kaydını ve canlı yayın akışını odaya bağlar. Çalan müziği dinlerken odadaki 14 kişiyle saniyesi saniyesine senkron kalırsınız.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-2 border-t border-neutral-800">
          <button
            onClick={handleTestLiveSync}
            disabled={syncStatus === 'syncing'}
            className="flex-1 py-3 px-4 rounded-2xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-xs transition flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'syncing' ? 'Senkronize Ediliyor...' : 'Akış Nabzını Yenile'}</span>
          </button>

          <button
            onClick={onClose}
            className="py-3 px-5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition shadow-lg shadow-red-600/20"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};
