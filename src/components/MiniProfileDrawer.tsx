import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Radio,
  MapPin,
  Music,
  Sparkles,
  UserPlus,
  UserCheck,
  Clock,
  Lock,
  Globe,
  Check,
  MoreVertical,
  Ban,
  Flag,
  ChevronRight,
} from 'lucide-react';
import { LoungeUser, Song } from '../types';
import { sanitizeFormattedLocation } from '../services/locationService';
import { submitSafetyReport } from '../services/momentDropsService';
import { submitCloudSafetyReport } from '../services/cloudMomentDropsService';
import { localizeGenreLabel } from '../services/listeningHistoryService';

const BLOCKED_USERS_STORAGE_KEY = 'lisphere_blocked_users';
const REPORT_CATEGORIES = ['Spam / Bot', 'Rahatsız Edici Dil', 'Sahte Profil'] as const;

interface Props {
  user: LoungeUser | null;
  song: Song | null;
  cloudUid?: string | null;
  onClose: () => void;
  onSendFrequency: (user: LoungeUser, icebreakerText?: string) => void;
  onToggleFriend?: (user: LoungeUser) => void;
  onAcceptIncomingRequest?: (user: LoungeUser) => void;
  onBlockUser?: (user: LoungeUser) => void;
  onShowToast?: (message: string) => void;
  themeMode?: 'dark' | 'light';
}

const stripStrayEmojis = (text: string) =>
  text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s{2,}/g, ' ').trim();

export const MiniProfileDrawer: React.FC<Props> = ({
  user,
  song,
  cloudUid = null,
  onClose,
  onSendFrequency,
  onToggleFriend,
  onAcceptIncomingRequest,
  onBlockUser,
  onShowToast,
}) => {
  const [friendActionSent, setFriendActionSent] = useState(false);
  const [hasLikedStatus, setHasLikedStatus] = useState(user?.hasLikedStatus || false);
  const [statusLikesCount, setStatusLikesCount] = useState(user?.statusLikesCount ?? 0);
  const [coverError, setCoverError] = useState(false);
  const [showSafetyMenu, setShowSafetyMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const safetyMenuRef = useRef<HTMLDivElement>(null);

  const displaySong = user?.currentSong || song;

  useEffect(() => {
    setHasLikedStatus(user?.hasLikedStatus || false);
    setStatusLikesCount(user?.statusLikesCount ?? 0);
    setFriendActionSent(false);
    setShowSafetyMenu(false);
    setShowReportModal(false);
  }, [user?.id]);

  useEffect(() => {
    setCoverError(false);
  }, [displaySong?.coverUrl, displaySong?.id]);

  useEffect(() => {
    if (!user) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [user, onClose]);

  useEffect(() => {
    if (!showSafetyMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (safetyMenuRef.current && !safetyMenuRef.current.contains(e.target as Node)) {
        setShowSafetyMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [showSafetyMenu]);

  if (!user) return null;

  const handleBlockClick = () => {
    setShowSafetyMenu(false);
    setShowReportModal(false);
    try {
      const raw = localStorage.getItem(BLOCKED_USERS_STORAGE_KEY);
      const parsed: string[] = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(parsed)
        ? parsed.includes(user.id)
          ? parsed
          : [...parsed, user.id]
        : [user.id];
      localStorage.setItem(BLOCKED_USERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    if (onBlockUser) {
      onBlockUser(user);
    } else {
      onShowToast?.('Bu kullanıcı engellendi');
    }
    onClose();
  };

  const handleSubmitReport = (category: string) => {
    submitSafetyReport({
      targetUserId: user.id,
      targetUserName: user.name,
      category,
    });
    void submitCloudSafetyReport({
      reporterUid: cloudUid,
      targetUserId: user.uid || user.id,
      targetUserName: user.name,
      category,
      contextSongId: displaySong?.id,
    });
    setShowReportModal(false);
    setShowSafetyMenu(false);
    onShowToast?.('Şikayetin kaydedildi, incelemeye alındı');
  };

  const displayCity = sanitizeFormattedLocation(user.city);
  const cleanedStatusBubble = user.statusBubble ? stripStrayEmojis(user.statusBubble) : '';

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const getPlatformLabel = (p: string) => {
    switch (p) {
      case 'youtube_music':
        return { name: 'YouTube Music', color: 'text-rose-400' };
      case 'spotify':
        return { name: 'Spotify', color: 'text-emerald-400' };
      case 'apple_music':
        return { name: 'Apple Music', color: 'text-pink-400' };
      default:
        return { name: 'Lisphere', color: 'text-[#9898A3]' };
    }
  };

  const platformInfo = getPlatformLabel(user.platform);

  const handleFriendClick = () => {
    if (user.friendStatus === 'pending_received' && onAcceptIncomingRequest) {
      onAcceptIncomingRequest(user);
      return;
    }
    if (onToggleFriend) {
      onToggleFriend(user);
      if (user.friendStatus === 'none') {
        setFriendActionSent(true);
        setTimeout(() => setFriendActionSent(false), 1800);
      }
    }
  };

  const isPendingSent = user.friendStatus === 'pending' || friendActionSent;
  const isPendingReceived = user.friendStatus === 'pending_received';
  const isFriends = user.friendStatus === 'friends';

  const drawerContent = (
    <div
      className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-xl animate-backdrop-enter select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg ls-vinyl-glass rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[86vh] overflow-y-auto no-scrollbar pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#FFFFFF] animate-modal-enter"
      >
        <div className="sm:hidden w-10 h-1 rounded-full mx-auto -mt-1 mb-3 bg-white/20" />

        {/* Top Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <div
                className={`avatar-circle w-14 h-14 rounded-full bg-gradient-to-tr ${user.avatarGradient} flex items-center justify-center text-white font-bold text-lg shadow-md overflow-hidden ${
                  user.isOnline
                    ? 'ring-[1.5px] ring-emerald-400/80 ring-offset-2 ring-offset-[#111115]'
                    : 'ring-1 ring-white/10'
                }`}
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  user.avatarSeed
                )}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="m3-display-title text-lg truncate text-[#FFFFFF]">
                  {user.name}
                  {!user.isRealUser && user.age ? `, ${user.age}` : ''}
                </h3>
                {user.isRealUser && (
                  <span className="text-xs font-semibold tracking-wide text-emerald-400">
                    · Gerçek Üye
                  </span>
                )}
              </div>

              <div className="text-xs mt-0.5 flex items-center gap-1.5 flex-wrap text-[#9898A3]">
                {user.handle && <span className="font-mono tabular-nums text-xs">{user.handle}</span>}
                {user.handle && <span>·</span>}
                <span className={`font-medium ${platformInfo.color}`}>{platformInfo.name}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  {user.privacyMode === 'private' ? (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>Gizli</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-3 h-3" />
                      <span>Açık</span>
                    </>
                  )}
                </span>
              </div>

              <div className="text-xs mt-1 flex items-center gap-1.5 text-[#9898A3]">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-white/75" />
                <span className="truncate">{displayCity}</span>
                {!user.isRealUser && (
                  <>
                    <span>·</span>
                    <span className="font-mono font-semibold shrink-0 tabular-nums text-[#FFFFFF]">
                      {user.distanceKm} km yakında
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleFriendClick}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 transition active:scale-[0.96] min-h-[40px] cursor-pointer ${
                isFriends
                  ? 'bg-emerald-500/12 border border-emerald-400/25 text-emerald-400'
                  : isPendingReceived
                  ? 'm3-tonal-cta shadow-sm'
                  : isPendingSent
                  ? 'bg-white/[0.08] text-white/85'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-[#FFFFFF]'
              }`}
              title={
                isFriends
                  ? 'Arkadaşlıktan çıkarmak için tıkla'
                  : isPendingReceived
                  ? 'Arkadaşlık isteğini kabul et'
                  : isPendingSent
                  ? 'Gönderilen isteği geri çek'
                  : 'Arkadaşlık isteği gönder'
              }
            >
              {isFriends ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Arkadaşsınız</span>
                </>
              ) : isPendingReceived ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Kabul Et</span>
                </>
              ) : isPendingSent ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-white/85" />
                  <span>İstek Yollandı</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5 text-white" />
                  <span>Arkadaş Ekle</span>
                </>
              )}
            </button>

            <div ref={safetyMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowSafetyMenu((prev) => !prev)}
                className="w-10 h-10 rounded-full bg-white/[0.05] active:scale-[0.96] transition flex items-center justify-center cursor-pointer text-[#9898A3] hover:text-[#FFFFFF] hover:bg-white/[0.10]"
                aria-label="Güvenlik seçenekleri"
                aria-expanded={showSafetyMenu}
                title="Seçenekler"
              >
                <MoreVertical className="w-4 h-4" strokeWidth={1.85} />
              </button>

              {showSafetyMenu && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-2xl ls-vinyl-glass shadow-2xl p-1.5 z-50 space-y-1">
                  <button
                    type="button"
                    onClick={handleBlockClick}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition cursor-pointer flex items-center gap-2.5"
                  >
                    <Ban className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                    <span>Engelle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSafetyMenu(false);
                      setShowReportModal(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-[#FFFFFF] hover:bg-white/[0.08] transition cursor-pointer flex items-center gap-2.5"
                  >
                    <Flag className="w-3.5 h-3.5 text-white/85 shrink-0" strokeWidth={1.85} />
                    <span>Şikayet Et</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-white/[0.05] active:scale-[0.96] transition flex items-center justify-center cursor-pointer text-[#9898A3] hover:text-[#FFFFFF] hover:bg-white/[0.10]"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Current Playback Card */}
        <div className="p-4 rounded-2xl bg-white/[0.04] space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl overflow-hidden ring-1 ring-white/[0.10] shrink-0 shadow-sm">
              {displaySong?.coverUrl && !coverError ? (
                <img
                  src={displaySong.coverUrl}
                  alt={displaySong.album || displaySong.title}
                  onError={() => setCoverError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${
                    displaySong?.coverGradient || 'from-zinc-700 to-zinc-900'
                  } flex items-center justify-center text-white`}
                >
                  <Music className="w-5 h-5" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#9898A3]">Şarkıdaki Konumu</span>
                <span className="font-mono font-semibold text-xs tabular-nums text-[#FFFFFF]">
                  {formatTime(user.currentSecond)} / {formatTime(displaySong?.durationSeconds || 220)}
                </span>
              </div>
              <div className="text-sm font-semibold truncate mt-0.5 text-[#FFFFFF]">
                {displaySong?.title || 'Canlı Dinleme'}
              </div>
              <div className="text-xs truncate text-[#9898A3]">
                {displaySong
                  ? `${displaySong.artist} · ${localizeGenreLabel(displaySong.genre, 'Alternatif')}`
                  : 'Lisphere Ağı'}
              </div>
            </div>
          </div>

          {cleanedStatusBubble && (
            <div className="p-3 rounded-2xl bg-black/30 space-y-2">
              <p className="text-xs font-medium leading-relaxed text-[#FFFFFF]">
                &ldquo;{cleanedStatusBubble}&rdquo;
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-xs font-mono tabular-nums text-[#9898A3]">
                  {statusLikesCount > 0
                    ? `${statusLikesCount} dinleyici katıldı`
                    : 'İlk katılan sen ol'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (hasLikedStatus) {
                      setHasLikedStatus(false);
                      setStatusLikesCount((prev) => Math.max(0, prev - 1));
                    } else {
                      setHasLikedStatus(true);
                      setStatusLikesCount((prev) => prev + 1);
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition active:scale-[0.96] cursor-pointer ${
                    hasLikedStatus
                      ? 'm3-tonal-cta shadow-sm'
                      : 'bg-white/[0.07] hover:bg-white/[0.14] text-[#FFFFFF]'
                  }`}
                >
                  <span>{hasLikedStatus ? 'Katıldın' : '+1 Katılıyorum'}</span>
                  {statusLikesCount > 0 && (
                    <span className="font-mono tabular-nums">({statusLikesCount})</span>
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-xs pt-0.5 text-[#9898A3]">
            <span className="truncate">{displaySong?.album || 'Lisphere'}</span>
            <span className="flex items-center gap-1.5 font-medium shrink-0 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {user.isOnline ? 'Canlı Dinliyor' : 'Yakın zamanda aktifti'}
            </span>
          </div>
        </div>

        {/* Personalized Taste Compatibility Bar (Pure Studio Monochrome) */}
        <div className="p-3.5 rounded-2xl bg-white/[0.04] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-1.5 text-[#FFFFFF]">
              <Sparkles className="w-3.5 h-3.5 text-white" />
              <span>Müzik Frekansı Uyumu</span>
            </span>
            <span className="font-mono font-bold tabular-nums text-xs text-[#FFFFFF]">
              %{user.compatibilityScore || 94} Eşleşme
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full overflow-hidden bg-white/[0.08]">
            <div
              className="h-full w-full rounded-full origin-left transition-transform duration-300 bg-white"
              style={{ transform: `scaleX(${Math.min(1, Math.max(0, (user.compatibilityScore || 94) / 100))})` }}
            />
          </div>

          <div className="text-xs flex items-center gap-1 text-[#9898A3]">
            <span className="font-semibold shrink-0 text-[#FFFFFF]">Ortak Frekans:</span>
            <span className="font-medium truncate text-white/85">
              {user.sharedWithUserArtists && user.sharedWithUserArtists.length > 0
                ? user.sharedWithUserArtists.join(', ')
                : user.topGenres && user.topGenres.length > 0
                ? user.topGenres.map((g) => localizeGenreLabel(g) || g).join(', ')
                : user.topArtists.slice(0, 3).join(', ')}
            </span>
          </div>
        </div>

        {/* Bio */}
        {user.bio && <p className="text-xs leading-relaxed text-white/75">{user.bio}</p>}

        {/* Shared Artists / Genres */}
        {(user.topGenres?.length || user.topArtists.length) > 0 && (
          <div className="space-y-1.5 text-xs">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9898A3]">
              {user.topGenres && user.topGenres.length > 0
                ? 'Favori Türler & Sanatçılar'
                : 'Favori Sanatçılar'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(user.topGenres && user.topGenres.length > 0
                ? user.topGenres.map((g) => localizeGenreLabel(g) || g)
                : user.topArtists
              ).map((item, idx) => (
                <span
                  key={idx}
                  className="px-3 py-1 rounded-full bg-white/[0.05] text-white/90 text-xs font-medium"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Müzikal Buzkırıcılar */}
        <div className="space-y-2 pt-3 border-t border-white/[0.06]">
          <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9898A3] block">
            Hızlı Müzikal Buzkırıcı
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                onSendFrequency(
                  user,
                  `Ben de ${formatTime(user.currentSecond)} saniyesindeyim, harika zamanlama!`
                )
              }
              className="p-3 rounded-2xl bg-white/[0.045] hover:bg-white/[0.09] text-left transition active:scale-[0.98] font-medium min-h-[44px] cursor-pointer text-[#FFFFFF]"
            >
              &ldquo;Bu saniyede ben de varım!&rdquo;
            </button>
            <button
              type="button"
              onClick={() =>
                onSendFrequency(user, 'Bu şarkı bittikten sonra sıradaki parçayı sen önerir misin?')
              }
              className="p-3 rounded-2xl bg-white/[0.045] hover:bg-white/[0.09] text-left transition active:scale-[0.98] font-medium min-h-[44px] cursor-pointer text-[#FFFFFF]"
            >
              &ldquo;Sıradaki şarkıyı sen öner&rdquo;
            </button>
          </div>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={() => onSendFrequency(user)}
          className="studio-btn-primary w-full py-3.5 px-4 rounded-full m3-tonal-cta font-semibold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] min-h-[48px] cursor-pointer"
        >
          <Radio className="w-4 h-4 stroke-[2.25]" />
          <span>Frekans Gönder ve Sohbeti Aç</span>
        </button>
      </div>

      {/* Compact Report Dialog (3 Clear Categories) */}
      {showReportModal && (
        <div
          className="fixed inset-0 z-[135] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setShowReportModal(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[28px] ls-vinyl-glass shadow-2xl p-5 space-y-4 animate-modal-enter"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white/[0.08] text-[#FFFFFF] flex items-center justify-center shrink-0">
                  <Flag className="w-4 h-4" strokeWidth={1.85} />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[#FFFFFF]">Şikayet Et</h4>
                  <p className="text-xs text-[#9898A3]">
                    {user.name} için şikayet nedenini seç
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] text-[#9898A3] hover:text-[#FFFFFF] hover:bg-white/[0.12] flex items-center justify-center transition cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {REPORT_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => handleSubmitReport(category)}
                  className="w-full px-4 py-3 rounded-2xl bg-white/[0.045] hover:bg-white/[0.10] text-left text-xs font-semibold text-[#FFFFFF] transition cursor-pointer flex items-center justify-between"
                >
                  <span>{category}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#9898A3]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawerContent, document.body) : drawerContent;
};
