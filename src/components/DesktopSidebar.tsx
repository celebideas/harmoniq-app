import React, { useMemo } from 'react';
import {
  AudioLines,
  Compass,
  MessageCircle,
  User,
  Smartphone,
} from 'lucide-react';
import { PrivacyMode, Song, UserPlaylist, UserProfile } from '../types';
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

export const DesktopSidebar: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenInstallModal,
  unreadCount,
  userProfile,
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
        icon: <AudioLines className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />,
      },
      {
        id: 'rooms',
        label: 'Keşfet',
        icon: <Compass className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />,
      },
      {
        id: 'chat',
        label: 'Sohbet',
        icon: <MessageCircle className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />,
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      {
        id: 'profile',
        label: 'Ben',
        icon: <User className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />,
      },
    ],
    [unreadCount]
  );

  return (
    <aside
      aria-label="Masaüstü Navigasyon"
      className="hidden lg:flex flex-col fixed left-4 top-4 bottom-[96px] w-[216px] z-30 rounded-[24px] lh-vinyl-glass px-4 py-5 select-none justify-between text-[#F6F5F1]"
    >
      {/* TOP: Quiet ListenHub Brand + Translucent Active Champagne Nav (Matches yon1_masaustu_sahne) */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('lounge');
          }}
          className="w-full flex items-center gap-2.5 px-2 py-1 rounded-xl cursor-pointer active:scale-[0.97] transition text-left"
        >
          <span
            className="w-7 h-7 flex items-center justify-center shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #F3E2C4)' }}
          >
            <ListenHubLogo className="w-6 h-6" />
          </span>
          <span className="text-[18px] font-semibold tracking-tight text-white leading-none">
            ListenHub
          </span>
        </button>

        <div className="border-t border-white/[0.07]" />

        <nav className="space-y-1.5" aria-label="Ana Bölümler">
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
                className={`w-full px-3.5 py-2.5 rounded-[14px] text-sm flex items-center justify-between gap-3 active:scale-[0.97] transition-all duration-150 cursor-pointer border ${
                  isActive
                    ? 'bg-[rgba(var(--m3-tonal-primary-rgb,243,226,196),0.14)] border-[rgba(var(--m3-tonal-primary-rgb,243,226,196),0.32)] text-[#FFF7E8] font-medium shadow-[inset_0_1px_0_rgba(255,248,230,0.14)]'
                    : 'text-white/55 hover:text-white hover:bg-white/[0.04] font-normal border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>

                {item.badge !== undefined && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 bg-[var(--m3-tonal-primary,#F3E2C4)] text-[#0B0B0D]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* BOTTOM: Quiet APK Trigger + Minimal User Row with Single Warm Active Dot (Matches yon1_masaustu_sahne) */}
      <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
        {onOpenInstallModal && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenInstallModal();
            }}
            className="w-full px-3 py-2 rounded-xl text-white/45 hover:text-white/85 hover:bg-white/[0.04] flex items-center gap-2.5 text-xs font-medium transition cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Mobil / APK</span>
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
          className="w-full px-2 py-1.5 rounded-xl hover:bg-white/[0.04] flex items-center justify-between gap-2.5 text-left active:scale-[0.98] transition cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 ring-1 ring-white/20 bg-[#1D1C1A]">
              {userProfile.avatarUrl ? (
                <img
                  src={userProfile.avatarUrl}
                  alt={userProfile.name}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white/90 text-[11px] font-semibold">
                  {userProfile.avatarSeed}
                </div>
              )}
            </div>
            <span className="text-[13px] font-medium text-white/85 group-hover:text-white truncate">
              {(userProfile.youtubeAccount?.name || userProfile.name).split(' ')[0]}
            </span>
          </div>

          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: 'var(--m3-tonal-primary, #F3E2C4)',
              boxShadow: '0 0 8px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.7)',
            }}
          />
        </button>
      </div>
    </aside>
  );
});
