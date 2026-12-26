import React, { useMemo } from 'react';
import {
  AudioLines,
  Compass,
  MessageCircle,
  User,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Song } from '../types';
import { triggerHaptic } from '../services/themeService';
import { usePlaybackTime } from '../services/playbackTimeStore';
import { MorphPlayButton } from './MorphPlayButton';

export type NavTab = 'lounge' | 'rooms' | 'chat' | 'profile';

interface MiniPlayerProgressBarProps {
  durationSeconds: number;
  onSeekSecond?: (sec: number) => void;
}

const MiniPlayerProgressBar: React.FC<MiniPlayerProgressBarProps> = React.memo(
  ({ durationSeconds, onSeekSecond }) => {
    const { currentTime, duration: storeDuration } = usePlaybackTime();
    const safeDuration = Math.max(1, durationSeconds || storeDuration || 1);
    const progressRatio = Math.min(1, Math.max(0, currentTime / safeDuration));

    return (
      <div
        onClick={(e) => {
          if (!onSeekSecond) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          onSeekSecond(Math.round(ratio * safeDuration));
        }}
        className="py-2 -my-2 w-full cursor-pointer group"
        title="Şarkıda sar"
      >
        <div className="h-[2.5px] w-full overflow-hidden bg-white/10">
          <div
            className="h-full w-full origin-left will-change-transform ls-rail-gradient"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </div>
    );
  }
);
MiniPlayerProgressBar.displayName = 'MiniPlayerProgressBar';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  unreadCount: number;
  currentSong?: Song | null;
  isPlaying?: boolean;
  isAudioLoading?: boolean;
  onTogglePlay?: () => void;
  onPrevSong?: () => void;
  onNextSong?: () => void;
  onOpenNowPlaying?: () => void;
  onSeekSecond?: (sec: number) => void;
}

export const BottomNav: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  unreadCount,
  currentSong,
  isPlaying = false,
  isAudioLoading = false,
  onTogglePlay,
  onPrevSong,
  onNextSong,
  onOpenNowPlaying,
  onSeekSecond,
}) => {
  const navItems = useMemo<{
    id: NavTab;
    label: string;
    IconComponent: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: number | string;
  }[]>(
    () => [
      { id: 'lounge', label: 'Sahne', IconComponent: AudioLines },
      { id: 'rooms', label: 'Keşfet', IconComponent: Compass },
      {
        id: 'chat',
        label: 'Sohbet',
        IconComponent: MessageCircle,
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      { id: 'profile', label: 'Ben', IconComponent: User },
    ],
    [unreadCount]
  );

  const showMiniPlayerStrip = activeTab !== 'lounge' && Boolean(currentSong);

  return (
    <>
      <div
        aria-hidden="true"
        className="lg:hidden fixed inset-x-0 bottom-0 h-16 z-30 pointer-events-none bg-gradient-to-t from-[#08080A] via-[#08080A]/85 to-transparent"
      />
      <div className="lg:hidden fixed bottom-[max(0.6rem,env(safe-area-inset-bottom))] left-3.5 right-3.5 z-40 max-w-md mx-auto select-none text-white space-y-2">
        {/* UPPER FLOATING COVER-TINTED GLASS MINI PLAYER (when off Sahne) */}
        {showMiniPlayerStrip && currentSong && (
          <div className="rounded-[22px] ls-pill-dock overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 gap-2">
              <div
                onClick={() => {
                  triggerHaptic(15);
                  onOpenNowPlaying?.();
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group active:scale-[0.97] transition-transform"
                title="Tam Ekran Oynatıcıyı Aç"
              >
                <div className="relative w-10 h-10 rounded-[11px] overflow-hidden bg-[#141418] shrink-0 shadow-md">
                  {currentSong.coverUrl ? (
                    <img
                      src={currentSong.coverUrl}
                      alt={currentSong.album}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`} />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold truncate text-white leading-tight">
                    {currentSong.title}
                  </div>
                  <div className="text-[11px] truncate mt-0.5 text-[#9898A3] leading-tight">
                    {currentSong.artist}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {onPrevSong && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(15);
                      onPrevSong();
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center active:scale-[0.95] transition cursor-pointer text-white/75 hover:text-white hover:bg-white/[0.09]"
                    aria-label="Önceki Şarkı"
                    title="Önceki Şarkı"
                  >
                    <SkipBack className="w-4 h-4 fill-current" strokeWidth={1.75} />
                  </button>
                )}

                <MorphPlayButton
                  size="sm"
                  isPlaying={isPlaying}
                  isLoading={isAudioLoading}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic(20);
                    onTogglePlay?.();
                  }}
                />

                {onNextSong && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(15);
                      onNextSong();
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center active:scale-[0.95] transition cursor-pointer text-white/75 hover:text-white hover:bg-white/[0.09]"
                    aria-label="Sonraki Şarkı"
                    title="Sonraki Şarkı"
                  >
                    <SkipForward className="w-4 h-4 fill-current" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            </div>

            <MiniPlayerProgressBar
              durationSeconds={currentSong.durationSeconds || 1}
              onSeekSecond={onSeekSecond}
            />
          </div>
        )}

        {/* LOWER TIER: BORDERLESS OBSIDIAN FLOATING 4-TAB BAR */}
        <nav
          aria-label="Ana Navigasyon Çubuğu"
          className="w-full rounded-full bg-[#101014]/90 backdrop-blur-2xl border border-white/[0.07] shadow-[0_18px_44px_rgba(0,0,0,0.88)] p-1.5 grid grid-cols-4 gap-1"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const IconComp = item.IconComponent;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onSelectTab(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[46px] py-1.5 px-2 rounded-full cursor-pointer active:scale-[0.94] transition ${
                  isActive
                    ? 'bg-white/[0.11] text-white font-semibold'
                    : 'text-[#8C8C96] hover:text-white/85 font-medium'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <IconComp
                    className="w-[18px] h-[18px]"
                    strokeWidth={isActive ? 2.15 : 1.7}
                  />

                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-3 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold leading-none tabular-nums flex items-center justify-center ring-2 ring-[#101014] bg-white text-[#08080A]">
                      {item.badge}
                    </span>
                  )}
                </div>

                <span className="text-[10.5px] mt-1 tracking-normal leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
});
