import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Search,
  MessageCircle,
  MapPin,
  Music,
  Play,
} from 'lucide-react';
import { Song, LoungeUser, PlatformType } from '../types';
import { sanitizeFormattedLocation } from '../services/locationService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  song: Song;
  listeners: LoungeUser[];
  onSelectUser: (user: LoungeUser) => void;
  onStartChatWithUser: (user: LoungeUser) => void;
  onStartCoListen?: (user: LoungeUser) => void;
  onToggleFriend?: (user: LoungeUser) => void;
  activePlatform: PlatformType;
  themeMode?: 'dark' | 'light';
}

export const LiveRoomListenersModal: React.FC<Props> = ({
  isOpen,
  onClose,
  song,
  listeners,
  onSelectUser,
  onStartChatWithUser,
  onStartCoListen,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | '1km' | '5km' | 'city' | 'kadikoy' | 'ytm' | 'friends'
  >('all');
  const [coverError, setCoverError] = useState(false);

  useEffect(() => {
    setCoverError(false);
  }, [song.coverUrl, song.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const filteredListeners = useMemo(() => {
    return listeners.filter((user) => {
      const formattedCity = sanitizeFormattedLocation(user.city);
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        user.name.toLowerCase().includes(q) ||
        formattedCity.toLowerCase().includes(q) ||
        user.city.toLowerCase().includes(q) ||
        (user.bio && user.bio.toLowerCase().includes(q)) ||
        (user.statusBubble && user.statusBubble.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (filterMode === '1km') return user.distanceKm <= 1.0;
      if (filterMode === '5km') return user.distanceKm <= 5.0;
      if (filterMode === 'city') return user.distanceKm <= 15.0;
      if (filterMode === 'kadikoy') {
        const lowerCity = `${formattedCity} ${user.city}`.toLowerCase();
        return lowerCity.includes('kadıköy') || lowerCity.includes('moda');
      }
      if (filterMode === 'ytm') return user.platform === 'youtube_music';
      if (filterMode === 'friends') return user.friendStatus === 'friends';

      return true;
    }).sort((a, b) => a.currentSecond - b.currentSecond);
  }, [listeners, searchQuery, filterMode]);

  if (!isOpen) return null;

  const activeChipClass = 'm3-tonal-cta font-semibold rounded-full shadow-sm';
  const inactiveChipClass =
    'bg-white/[0.05] text-[#9898A3] hover:text-[#FFFFFF] hover:bg-white/[0.10] rounded-full font-medium transition-colors';

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-xl animate-backdrop-enter"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl ls-vinyl-glass rounded-[28px] p-5 sm:p-6 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden space-y-4 text-[#FFFFFF] animate-modal-enter"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Song Cover Thumbnail with Clean Fallback */}
            <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 shadow-sm ring-1 ring-white/[0.10]">
              {song.coverUrl && !coverError ? (
                <img
                  src={song.coverUrl}
                  alt={song.album || song.title}
                  onError={() => setCoverError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${
                    song.coverGradient || 'from-zinc-700 to-zinc-900'
                  } flex items-center justify-center text-white`}
                >
                  <Music className="w-5 h-5" />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9898A3]">
                  Canlı Dinleyici Odası
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-white/[0.06] text-[#FFFFFF]">
                  {listeners.length} aktif
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-heading font-extrabold truncate mt-0.5 text-[#FFFFFF]">
                {song.title} ·{' '}
                <span className="font-normal text-[#9898A3]">{song.artist}</span>
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.05] text-[#9898A3] hover:text-[#FFFFFF] hover:bg-white/[0.10] active:scale-[0.96] transition flex items-center justify-center shrink-0 cursor-pointer"
            title="Kapat"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[#9898A3]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Odadaki kişiler arasında ara (İsim, şehir, not...)"
            className="w-full pl-11 pr-10 py-2.5 rounded-full text-xs bg-white/[0.05] focus:bg-white/[0.08] border border-transparent focus:border-white/[0.15] text-[#FFFFFF] placeholder-[#9898A3] transition focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#9898A3] hover:text-[#FFFFFF] cursor-pointer"
              aria-label="Aramayı temizle"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Quick Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-6 text-xs [mask-image:linear-gradient(to_right,black_90%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,black_90%,transparent_100%)]">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 cursor-pointer ${
              filterMode === 'all' ? activeChipClass : inactiveChipClass
            }`}
          >
            Tüm Dinleyiciler (<span className="font-mono">{listeners.length}</span>)
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('1km')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 flex items-center gap-1.5 cursor-pointer ${
              filterMode === '1km' ? activeChipClass : inactiveChipClass
            }`}
          >
            <MapPin className="w-3 h-3 shrink-0" />
            <span>1 km (Yürüme)</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('5km')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 flex items-center gap-1.5 cursor-pointer ${
              filterMode === '5km' ? activeChipClass : inactiveChipClass
            }`}
          >
            <MapPin className="w-3 h-3 shrink-0" />
            <span>5 km (İlçe)</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('kadikoy')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 cursor-pointer ${
              filterMode === 'kadikoy' ? activeChipClass : inactiveChipClass
            }`}
          >
            Kadıköy
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('ytm')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 flex items-center gap-1.5 cursor-pointer ${
              filterMode === 'ytm' ? activeChipClass : inactiveChipClass
            }`}
          >
            <Play className="w-3 h-3 shrink-0 fill-current" />
            <span>YouTube Music</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('friends')}
            className={`px-3.5 py-1.5 active:scale-[0.96] transition shrink-0 cursor-pointer ${
              filterMode === 'friends' ? activeChipClass : inactiveChipClass
            }`}
          >
            Arkadaşlarım
          </button>
        </div>

        {/* Fixed Top Summary Row */}
        <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-xs text-[#9898A3]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-400" />
            <span className="font-semibold truncate text-[#FFFFFF]">
              <span className="font-mono">{filteredListeners.length}</span> kişi şu an bu parçada
            </span>
          </div>
          <span className="text-[11px] font-mono uppercase tracking-wider shrink-0">
            Sırala: Saniye
          </span>
        </div>

        {/* Scrollable Symmetric Studio List of Active Listeners */}
        <div className="flex-1 overflow-y-auto no-scrollbar space-y-2 pr-1">
          {filteredListeners.length > 0 ? (
            filteredListeners.map((user) => {
              const displayCity = sanitizeFormattedLocation(user.city);

              return (
                <div
                  key={user.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.035] hover:bg-white/[0.07] transition-colors"
                >
                  {/* Left: Thin Emerald Live Ring Avatar + Name + City, District */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUser(user);
                      onClose();
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.name}
                          className="w-9 h-9 rounded-full object-cover ring-[1.5px] ring-emerald-400/80 ring-offset-2 ring-offset-[#111115]"
                        />
                      ) : (
                        <div
                          className={`avatar-circle w-9 h-9 rounded-full bg-gradient-to-tr ${user.avatarGradient} flex items-center justify-center text-white font-bold text-xs ring-[1.5px] ring-emerald-400/80 ring-offset-2 ring-offset-[#111115]`}
                        >
                          {user.avatarSeed}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate text-[#FFFFFF]">
                        {user.name}
                      </div>
                      <div className="text-xs text-[#9898A3] truncate">{displayCity}</div>
                    </div>
                  </button>

                  {/* Middle/Right: Monospace Second Badge + Compact Equal Katıl & Chat Buttons */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-full bg-white/[0.06] text-[#FFFFFF]">
                      {formatTime(user.currentSecond)}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        if (onStartCoListen) {
                          onStartCoListen(user);
                        } else {
                          onSelectUser(user);
                        }
                        onClose();
                      }}
                      className="m3-tonal-cta h-8 px-3.5 rounded-full text-xs font-semibold transition active:scale-95 cursor-pointer"
                      title={`${user.name} ile birlikte dinle`}
                    >
                      Katıl
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onStartChatWithUser(user);
                        onClose();
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[#FFFFFF] transition active:scale-95 cursor-pointer"
                      title={`${user.name} ile sohbet et`}
                      aria-label={`${user.name} ile sohbet et`}
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center space-y-2 rounded-2xl bg-white/[0.035]">
              <p className="text-xs text-[#9898A3]">
                {searchQuery
                  ? `"${searchQuery}" aramasına uygun dinleyici bulunamadı.`
                  : 'Seçili filtreye uygun dinleyici bulunamadı.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterMode('all');
                }}
                className="text-xs hover:underline font-semibold cursor-pointer text-[#FFFFFF]"
              >
                Filtreleri Temizle
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
