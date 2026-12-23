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
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none will-change-transform transform-gpu"
        style={{ contain: 'layout paint' }}
        aria-hidden="true"
      >
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: extractedColor
              ? `radial-gradient(circle at 30% 18%, ${extractedColor}30 0%, rgba(11, 11, 13, 0.94) 68%)`
              : '#0B0B0D',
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
            className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-[0.28] transition-opacity duration-700 ease-out transform-gpu will-change-[opacity]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0D]/45 via-[#0B0B0D]/72 to-[#0B0B0D]" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
