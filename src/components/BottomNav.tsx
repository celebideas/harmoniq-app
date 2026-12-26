import React, { useMemo } from 'react';
import {
  AudioLines,
  Compass,
  MessageCircle,
  User,
  SkipBack,
  SkipForward,
  Plus,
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
  onOpenQuickAction?: () => void;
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
  onOpenQuickAction,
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
        className="lg:hidden fixed inset-x-0 bottom-0 h-12 z-30 pointer-events-none bg-gradient-to-t from-[#121210] via-[#121210]/85 to-transparent"
      />
      <div className="lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3.5 right-3.5 z-40 max-w-md mx-auto select-none text-[#F6F5F1] space-y-2">
        {/* UPPER FLOATING MINI PLAYER PILL (when off Sahne) */}
        {showMiniPlayerStrip && currentSong && (
          <div className="rounded-[24px] ls-pill-dock overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 gap-2.5">
              <div
                onClick={() => {
                  triggerHaptic(15);
                  onOpenNowPlaying?.();
                }}
                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group active:scale-[0.97] transition-transform"
                title="Tam Ekran Oynatıcıyı Aç"
              >
                <div className="relative w-10 h-10 rounded-[14px] overflow-hidden bg-[#1E1D1A] shrink-0 ring-1 ring-white/15">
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
                  <div className="text-xs font-semibold truncate text-[#F6F5F1]">
                    {currentSong.title}
                  </div>
                  <div className="text-[11px] truncate mt-0.5 text-[#ABA79E]">
                    {currentSong.artist}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onPrevSong && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(15);
                      onPrevSong();
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center active:scale-[0.95] transition cursor-pointer text-white/65 hover:text-white hover:bg-white/[0.08]"
                    aria-label="Önceki Şarkı"
                    title="Önceki Şarkı"
                  >
                    <SkipBack className="w-4 h-4" strokeWidth={1.85} />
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

        {/* LOWER TIER: M3E DETACHED FLOATING PILL TOOLBAR + SQUIRCLE + FAB */}
        <div className="flex items-center gap-2.5">
          <nav
            aria-label="Ana Navigasyon Çubuğu"
            className="flex-1 rounded-full ls-pill-dock p-1.5 grid grid-cols-4 gap-1"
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
                  className={`m3e-tone-transition relative flex flex-col items-center justify-center min-h-[48px] py-1.5 px-1.5 rounded-full cursor-pointer active:scale-[0.94] border ${
                    isActive
                      ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.32)] text-[var(--m3-tonal-primary,#D8EE78)] font-semibold'
                      : 'text-[#ABA79E] hover:text-[#F6F5F1] font-medium border-transparent'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    <IconComp
                      className="w-[19px] h-[19px]"
                      strokeWidth={isActive ? 2.1 : 1.75}
                    />

                    {item.badge !== undefined && (
                      <span className="m3e-tone-transition absolute -top-1.5 -right-3 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold leading-none tabular-nums flex items-center justify-center ring-2 ring-[#1E1D1A] bg-[var(--m3-tonal-primary,#D8EE78)] text-[#161B06]">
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

          {onOpenQuickAction && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(16);
                onOpenQuickAction();
              }}
              aria-label="Şarkı ara veya ekle"
              title="Şarkı ara ve başlat"
              className="m3-tonal-cta w-[56px] h-[56px] rounded-[20px] shrink-0 flex items-center justify-center cursor-pointer active:scale-[0.92] shadow-[0_14px_34px_rgba(var(--m3-tonal-primary-rgb,216,238,120),0.24),0_10px_24px_rgba(0,0,0,0.58)]"
            >
              <Plus className="w-6 h-6" strokeWidth={2.25} />
            </button>
          )}
        </div>
      </div>
    </>
  );
});
