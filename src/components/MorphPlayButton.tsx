import React from 'react';
import { Loader2, Pause, Play } from 'lucide-react';

export type MorphPlayButtonSize = 'sm' | 'md' | 'lg' | 'xl';

interface MorphPlayButtonProps {
  isPlaying: boolean;
  isLoading?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: MorphPlayButtonSize;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

const SIZE_STYLES: Record<
  MorphPlayButtonSize,
  {
    box: string;
    playingRadius: string;
    icon: string;
    playOffset: string;
  }
> = {
  sm: {
    box: 'w-9 h-9',
    playingRadius: 'rounded-[12px]',
    icon: 'w-4 h-4',
    playOffset: 'translate-x-[1px]',
  },
  md: {
    box: 'w-10 h-10',
    playingRadius: 'rounded-[13px]',
    icon: 'w-4 h-4',
    playOffset: 'translate-x-[1px]',
  },
  lg: {
    box: 'w-12 h-12',
    playingRadius: 'rounded-[16px]',
    icon: 'w-5 h-5',
    playOffset: 'translate-x-[1px]',
  },
  xl: {
    box: 'w-16 h-16 min-h-[64px] min-w-[64px]',
    playingRadius: 'rounded-[20px]',
    icon: 'w-6 h-6',
    playOffset: 'translate-x-[1.5px]',
  },
};

/**
 * Material 3 Expressive shape-morphing transport button:
 * - Paused: crisp circle (`rounded-[999px]`) in studio white (`#FFFFFF` / `#0B0B0D`)
 * - Playing: soft squircle morph with spring curve in dynamic WCAG-safe `--m3-tonal-primary`
 * - Stacked Play/Pause icons cross-scale & rotate smoothly without abrupt DOM swaps.
 */
export const MorphPlayButton: React.FC<MorphPlayButtonProps> = React.memo(
  ({
    isPlaying,
    isLoading = false,
    onClick,
    size = 'lg',
    ariaLabel,
    title,
    className = '',
  }) => {
    const s = SIZE_STYLES[size];
    const resolvedLabel = ariaLabel || (isPlaying ? 'Duraklat' : 'Oynat');
    const resolvedTitle = title || resolvedLabel;

    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={resolvedLabel}
        aria-pressed={isPlaying}
        title={resolvedTitle}
        style={{
          backgroundColor: 'var(--m3-tonal-primary, #F3E2C4)',
          color: 'var(--m3-on-tonal-primary, #0B0B0D)',
          boxShadow: isPlaying
            ? '0 0 32px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.34), 0 8px 24px rgba(0, 0, 0, 0.45)'
            : '0 0 22px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.18), 0 6px 18px rgba(0, 0, 0, 0.38)',
        }}
        className={`m3-morph-btn relative inline-flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.93] hover:brightness-95 ${
          s.box
        } ${
          isPlaying ? s.playingRadius : 'rounded-[999px]'
        } ${className}`}
      >
        {isLoading ? (
          <Loader2 className={`${s.icon} animate-spin`} strokeWidth={2} />
        ) : (
          <span className="relative flex items-center justify-center w-full h-full">
            <Play
              className={`${s.icon} ${s.playOffset} fill-current absolute transition-all duration-200 ease-out ${
                isPlaying
                  ? 'opacity-0 scale-50 rotate-12 pointer-events-none'
                  : 'opacity-100 scale-100 rotate-0'
              }`}
              strokeWidth={1.75}
            />
            <Pause
              className={`${s.icon} fill-current absolute transition-all duration-200 ease-out ${
                isPlaying
                  ? 'opacity-100 scale-100 rotate-0'
                  : 'opacity-0 scale-50 -rotate-12 pointer-events-none'
              }`}
              strokeWidth={1.75}
            />
          </span>
        )}
      </button>
    );
  }
);

MorphPlayButton.displayName = 'MorphPlayButton';
