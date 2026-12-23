import React, { useEffect, useState } from 'react';

interface AmbientBackdropProps {
  coverUrl?: string | null;
  songId?: string;
  extractedColor?: string;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = React.memo(
  ({ coverUrl, songId, extractedColor }) => {
    const normalizedCover = coverUrl?.trim() || null;
    const [ambientCover, setAmbientCover] = useState<{
      active: string | null;
      prev: string | null;
    }>({
      active: normalizedCover,
      prev: null,
    });

    useEffect(() => {
      setAmbientCover((curr) => {
        if (curr.active === normalizedCover) return curr;
        return { active: normalizedCover, prev: curr.active };
      });
    }, [normalizedCover, songId]);

    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none will-change-transform transform-gpu bg-[#0B0C0F]"
        style={{ contain: 'layout paint' }}
        aria-hidden="true"
      >
        {/* Dual-tone organic ambient wash (sage/secondary top-left + warm primary top-right) */}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: extractedColor
              ? `radial-gradient(ellipse 68% 48% at 18% 14%, rgba(var(--m3-tonal-secondary-rgb, 134, 201, 176), 0.24) 0%, transparent 62%), radial-gradient(ellipse 64% 52% at 84% 24%, rgba(var(--m3-tonal-primary-rgb, 240, 198, 148), 0.22) 0%, transparent 64%), radial-gradient(ellipse 55% 40% at 50% 0%, ${extractedColor}24 0%, transparent 70%)`
              : `radial-gradient(ellipse 65% 45% at 20% 15%, rgba(134, 201, 176, 0.14) 0%, transparent 62%), radial-gradient(ellipse 60% 45% at 82% 20%, rgba(240, 198, 148, 0.14) 0%, transparent 62%)`,
          }}
        />
        {ambientCover.prev && (
          <img
            src={ambientCover.prev}
            alt=""
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-0 transition-opacity duration-700 ease-out transform-gpu will-change-[opacity]"
          />
        )}
        {ambientCover.active && (
          <img
            key={ambientCover.active}
            src={ambientCover.active}
            alt=""
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover blur-[88px] scale-125 opacity-[0.34] saturate-125 transition-opacity duration-700 ease-out transform-gpu will-change-[opacity]"
          />
        )}
        {/* Deep Obsidian atmospheric vignette keeping upper warmth alive */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0C0F]/35 via-[#0B0C0F]/68 to-[#0B0C0F]" />
        {/* Fine analog film grain for tactile studio warmth */}
        <div className="lh-grain absolute inset-0" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
