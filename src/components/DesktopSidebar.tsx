import React, { useMemo } from 'react';
import {
  AudioLines,
  Compass,
  MessageCircle,
  User,
  Settings,
  Smartphone,
  Radio,
} from 'lucide-react';
import { PrivacyMode, Song, UserPlaylist, UserProfile } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';
import { NavTab } from './BottomNav';
import { ListenHubLogo } from './ListenHubLogo';
import { triggerHaptic } from '../services/themeService';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings?: () => void;
  onOpenInstallModal?: () => void;
  unreadCount: number;
  liveListenersCount: number;
  isPlaying: boolean;
  privacyMode?: PrivacyMode;
  onChangePrivacyMode?: (mode: PrivacyMode) => void;
  userProfile: UserProfile;
  themeMode?: 'dark' | 'light';
  onToggleTheme?: () => void;
  syncedPlaylists?: UserPlaylist[];
  onPlayPlaylist?: (playlist: UserPlaylist) => void;
  onSelectQuickSong?: (song: Song) => void;
}

const DEFAULT_LIBRARY_SHORTCUTS: Array<{
  id: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  song: Song;
}> = [
  {
    id: 'quick-gece',
    title: 'Gece Akorları',
    subtitle: 'Synth & Indie',
    coverUrl: '/covers/jakuzi.jpg',
    song: SAMPLE_SONGS[3],
  },
  {
    id: 'quick-sokak',
    title: 'Sokak Ritmi',
    subtitle: 'Rock & Grunge',
    coverUrl: '/covers/arctic.jpg',
    song: SAMPLE_SONGS[2],
  },
];

export const DesktopSidebar: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenInstallModal,
  unreadCount,
  liveListenersCount,
  userProfile,
  syncedPlaylists = [],
  onPlayPlaylist,
  onSelectQuickSong,
}) => {
  const navItems = useMemo<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[]>(
    () => [
      {
        id: 'lounge',
        label: 'Sahne',
        icon: <AudioLines className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />,
      },
      {
        id: 'rooms',
        label: 'Keşfet',
        icon: <Compass className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />,
      },
      {
        id: 'chat',
        label: 'Sohbet',
        icon: <MessageCircle className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />,
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      {
        id: 'profile',
        label: 'Ben',
        icon: <User className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />,
      },
    ],
    [unreadCount]
  );

  const visiblePlaylists = useMemo(() => syncedPlaylists.slice(0, 3), [syncedPlaylists]);

  return (
    <aside
      aria-label="Masaüstü Navigasyon"
      className="hidden lg:flex flex-col fixed left-0 top-0 bottom-[88px] w-64 z-30 border-r border-white/[0.07] px-4 py-5 select-none justify-between bg-[#0C0D11]/92 backdrop-blur-2xl text-[#F6F6F8]"
    >
      {/* TOP: ListenHub Brand + Navigation + Live Badge + KÜTÜPHANEN */}
      <div className="space-y-4 overflow-y-auto no-scrollbar">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('lounge');
          }}
          className="w-full flex items-center gap-3 px-2 py-1 rounded-2xl cursor-pointer group active:scale-[0.97] transition text-left"
        >
          <span
            className="w-8 h-8 flex items-center justify-center shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #F3C48A)' }}
          >
            <ListenHubLogo className="w-7 h-7" />
          </span>
          <span className="m3-display-title text-[21px] tracking-tight text-white leading-none">
            ListenHub
          </span>
        </button>

        {/* Primary 4 Navigation Items — Active Tab is Solid Warm Tonal Pill (Matches yon3_masaustu_sahne) */}
        <nav className="space-y-1" aria-label="Ana Bölümler">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onSelectTab(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full px-3.5 py-2.5 rounded-2xl text-sm flex items-center justify-between gap-3 active:scale-[0.97] transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'm3-tonal-cta font-bold shadow-[0_8px_22px_rgba(0,0,0,0.35)]'
                    : 'text-white/60 hover:text-white hover:bg-white/[0.05] font-medium'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>

                {item.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                      isActive
                        ? 'bg-black/20 text-[#0B0C0F]'
                        : 'bg-[var(--m3-tonal-primary,#F3C48A)] text-[#0B0C0F]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Emerald Live Audience Status Pill (Matches yon3_masaustu_sahne) */}
        <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/[0.09] border border-emerald-400/25 flex items-center gap-2.5 text-xs font-semibold text-emerald-300">
          <Radio className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" strokeWidth={2} />
          <span className="tabular-nums truncate">{liveListenersCount} kişi canlı</span>
        </div>

        {/* KÜTÜPHANEN Quick Shortcuts (Matches yon3_masaustu_sahne) */}
        <div className="pt-2 space-y-2.5">
          <div className="px-2 text-[11px] font-bold uppercase tracking-[0.09em] text-white/40">
            Kütüphanen
          </div>

          <div className="space-y-1">
            {visiblePlaylists.length > 0
              ? visiblePlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      if (onPlayPlaylist) {
                        onPlayPlaylist(pl);
                      } else {
                        onSelectTab('profile');
                      }
                    }}
                    className="w-full px-2 py-2 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition cursor-pointer group"
                  >
                    <img
                      src={pl.coverUrl || '/covers/jakuzi.jpg'}
                      alt={pl.title}
                      className="w-9 h-9 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-white/85 group-hover:text-white truncate">
                        {pl.title}
                      </div>
                      <div className="text-[11px] text-white/45 truncate">
                        {pl.trackCount} parça
                      </div>
                    </div>
                  </button>
                ))
              : DEFAULT_LIBRARY_SHORTCUTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      if (onSelectQuickSong) {
                        onSelectQuickSong(item.song);
                      } else {
                        onSelectTab('rooms');
                      }
                    }}
                    className="w-full px-2 py-2 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition cursor-pointer group"
                  >
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="w-9 h-9 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-white/85 group-hover:text-white truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-white/45 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
          </div>
        </div>
      </div>

      {/* BOTTOM: Compact APK Trigger + User Account Bar */}
      <div className="pt-3 border-t border-white/[0.07] space-y-2">
        {onOpenInstallModal && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenInstallModal();
            }}
            className="w-full px-3.5 py-2.5 rounded-xl lh-glass-chip text-white/80 hover:text-white flex items-center gap-2.5 text-xs font-semibold transition active:scale-[0.97] cursor-pointer"
          >
            <Smartphone className="w-4 h-4 shrink-0" strokeWidth={1.8} />
            <span className="truncate">Mobil Uygulama / APK</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            if (onOpenSettings) {
              onOpenSettings();
            } else {
              onSelectTab('profile');
            }
          }}
          title="Ayarlar & Hesap"
          className="w-full p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] flex items-center gap-2.5 text-left active:scale-[0.97] transition cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 ring-1 ring-white/15">
            {userProfile.avatarUrl ? (
              <img
                src={userProfile.avatarUrl}
                alt={userProfile.name}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="avatar-circle w-full h-full bg-[#1C1D24] flex items-center justify-center text-white text-xs font-semibold">
                {userProfile.avatarSeed}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold tracking-tight truncate text-white">
              {userProfile.youtubeAccount?.name || userProfile.name}
            </div>
            <div className="text-[11px] font-normal text-white/50 truncate">
              {userProfile.youtubeAccount?.handle || userProfile.city || 'Ayarlar & Hesap'}
            </div>
          </div>
          <Settings
            className="w-4 h-4 transition-colors shrink-0 text-white/45 group-hover:text-white"
            strokeWidth={1.8}
          />
        </button>
      </div>
    </aside>
  );
});
