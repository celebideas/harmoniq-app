import React, { useEffect, useState } from 'react';

interface AmbientBackdropProps {
  coverUrl?: string | null;
  songId?: string;
  extractedColor?: string;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = React.memo(
  ({ coverUrl, songId, extractedColor }) => {
    const [ambientCover, setAmbientCover] = useState<{
      active: string | null;
      prev: string | null;
    }>({
      active: coverUrl || null,
      prev: null,
    });

    useEffect(() => {
      const nextUrl = coverUrl || null;
      setAmbientCover((curr) => {
        if (curr.active === nextUrl) return curr;
        return { active: nextUrl, prev: curr.active };
      });
    }, [coverUrl, songId]);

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
              ? `radial-gradient(circle at 30% 18%, ${extractedColor}24 0%, rgba(18, 19, 22, 0.94) 68%)`
              : '#121316',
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
            className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-[0.22] transition-opacity duration-700 ease-out transform-gpu will-change-[opacity]"
          />
        )}
        <div className="absolute inset-0 bg-[#121316]/82" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-[#121316]/65 to-[#121316]" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
