import React, { useMemo } from 'react';
import {
  AudioLines,
  Compass,
  MessageCircle,
  User,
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
        className="h-[2px] w-full cursor-pointer overflow-hidden bg-white/10"
        title="Şarkıda sar"
      >
        <div
          className="h-full w-full origin-left will-change-transform lh-rail-gradient"
          style={{
            transform: `scaleX(${progressRatio})`,
          }}
        />
      </div>
    );
  }
);
MiniPlayerProgressBar.displayName = 'MiniPlayerProgressBar';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  unreadCount: number;
  liveCount?: number;
  currentSong?: Song | null;
  isPlaying?: boolean;
  currentSecond?: number;
  isAudioLoading?: boolean;
  themeMode?: 'dark' | 'light';
  onTogglePlay?: () => void;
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
      {
        id: 'lounge',
        label: 'Sahne',
        IconComponent: AudioLines,
      },
      {
        id: 'rooms',
        label: 'Keşfet',
        IconComponent: Compass,
      },
      {
        id: 'chat',
        label: 'Sohbet',
        IconComponent: MessageCircle,
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      {
        id: 'profile',
        label: 'Ben',
        IconComponent: User,
      },
    ],
    [unreadCount]
  );

  const showMiniPlayerStrip = activeTab !== 'lounge' && Boolean(currentSong);

  return (
    <>
      <div
        aria-hidden="true"
        className="lg:hidden fixed inset-x-0 bottom-0 h-10 z-30 pointer-events-none bg-gradient-to-t from-[#0B0C0F] via-[#0B0C0F]/85 to-transparent"
      />
      <nav
        aria-label="Birleşik Medya ve Navigasyon Konsolu"
        className="lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3.5 right-3.5 z-40 max-w-md mx-auto rounded-[28px] lh-pill-dock overflow-hidden select-none text-[#F6F6F8]"
      >
        {/* UPPER TIER: MINI PLAYER STRIP (when browsing Keşfet / Sohbet / Ben) */}
        {showMiniPlayerStrip && currentSong && (
          <div className="relative border-b border-white/[0.07]">
            <div className="flex items-center justify-between px-3.5 py-2.5 gap-3">
              <div
                onClick={() => {
                  triggerHaptic(15);
                  onOpenNowPlaying?.();
                }}
                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group active:scale-[0.97] transition-transform duration-100 ease-out"
                title="Tam Ekran Oynatıcıyı Aç"
              >
                <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#1C1D24] shrink-0 ring-1 ring-white/15">
                  {currentSong.coverUrl ? (
                    <img
                      src={currentSong.coverUrl}
                      alt={currentSong.album}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate text-white">
                    {currentSong.title}
                  </div>
                  <div className="text-[11px] truncate mt-0.5 text-white/55">
                    {currentSong.artist}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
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
                    className="w-9 h-9 rounded-full flex items-center justify-center active:scale-[0.95] transition cursor-pointer text-white/65 hover:text-white hover:bg-white/[0.08]"
                    aria-label="Sonraki Şarkı"
                    title="Sonraki Şarkı"
                  >
                    <SkipForward className="w-4 h-4" strokeWidth={1.85} />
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

        {/* LOWER TIER: FLOATING PILL DOCK TABS (Matches yon3_mobil_sahne) */}
        <div className="grid grid-cols-4 gap-1 p-1.5">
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
                className={`relative flex flex-col items-center justify-center min-h-[54px] py-1.5 px-2 rounded-[22px] transition-all duration-200 cursor-pointer active:scale-[0.95] ${
                  isActive
                    ? 'bg-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.22)] border border-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.36)] text-[#FFF3E3] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-white/55 hover:text-white/90 font-medium border border-transparent'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <IconComp
                    className="w-5 h-5"
                    strokeWidth={isActive ? 2.1 : 1.75}
                  />

                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-3 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold leading-none tabular-nums flex items-center justify-center ring-2 ring-[#16171D] bg-[var(--m3-tonal-primary,#F3C48A)] text-[#0B0C0F]">
                      {item.badge}
                    </span>
                  )}
                </div>

                <span className="text-[11px] mt-1 tracking-normal leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
});
