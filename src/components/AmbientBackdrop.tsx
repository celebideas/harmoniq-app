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

    // Unmount faded-out previous cover texture once crossfade completes so only 1 blurred image stays in GPU memory
    useEffect(() => {
      if (!ambientCover.prev) return;
      const timer = window.setTimeout(() => {
        setAmbientCover((curr) => (curr.prev ? { ...curr, prev: null } : curr));
      }, 760);
      return () => window.clearTimeout(timer);
    }, [ambientCover.prev]);

    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#09090B]"
        style={{ contain: 'layout paint' }}
        aria-hidden="true"
      >
        {/* Yön 1 Warm Cinematic Vinyl Halo radiating softly behind the stage */}
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{
            background: extractedColor
              ? `radial-gradient(ellipse 58% 52% at 46% 32%, rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.22) 0%, rgba(var(--m3-tonal-secondary-rgb, 200, 174, 130), 0.08) 42%, transparent 74%), radial-gradient(ellipse 48% 42% at 50% 24%, ${extractedColor}20 0%, transparent 68%)`
              : `radial-gradient(ellipse 56% 50% at 48% 32%, rgba(243, 226, 196, 0.16) 0%, rgba(180, 146, 98, 0.06) 44%, transparent 74%)`,
          }}
        />
        {ambientCover.prev && (
          <img
            src={ambientCover.prev}
            alt=""
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 w-full h-full object-cover blur-[64px] lg:blur-[96px] scale-125 opacity-0 transition-opacity duration-700 ease-out transform-gpu"
          />
        )}
        {ambientCover.active && (
          <img
            key={ambientCover.active}
            src={ambientCover.active}
            alt=""
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 w-full h-full object-cover blur-[68px] lg:blur-[104px] scale-125 opacity-[0.24] saturate-110 transition-opacity duration-700 ease-out transform-gpu"
          />
        )}
        {/* Deep Vinyl Studio Vignette — keeps center warm and outer edges ultra-quiet */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 68% at 48% 34%, rgba(9, 9, 11, 0.18) 0%, rgba(9, 9, 11, 0.72) 66%, rgba(9, 9, 11, 0.96) 100%)',
          }}
        />
        {/* Fine analog film grain (desktop only to keep mobile GPU cool) */}
        <div className="lh-grain hidden lg:block absolute inset-0" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
