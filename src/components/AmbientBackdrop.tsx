import React, { useEffect, useRef, useState } from 'react';

interface AmbientBackdropProps {
  coverUrl?: string | null;
  songId?: string;
  extractedColor?: string;
  tonalPrimaryRgb?: string;
  tonalSecondaryRgb?: string;
  dynamicToneEnabled?: boolean;
}

interface WashLayer {
  id: number;
  primaryRgb: string;
  secondaryRgb: string;
  accentHex: string;
  coverUrl: string | null;
  entering: boolean;
}

const DEFAULT_PRIMARY_RGB = '216, 238, 120';
const DEFAULT_SECONDARY_RGB = '168, 194, 120';
const DEFAULT_ACCENT_HEX = '#D8EE78';

/**
 * Material 3 Expressive Slow Full-Page Dynamic Tone Wash (~2.0s GPU crossfade)
 * When the active track changes, the new album's refined HCT atmospheric wash blooms
 * gently from the center behind the album artwork and gradually envelops the canvas
 * with zero overshoot (M3E Effects Spring), while the previous wash dissolves softly
 * and unmounts cleanly to keep mobile GPU memory minimal.
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = React.memo(
  ({
    coverUrl,
    songId,
    extractedColor,
    tonalPrimaryRgb,
    tonalSecondaryRgb,
    dynamicToneEnabled = true,
  }) => {
    const normalizedCover = dynamicToneEnabled ? coverUrl?.trim() || null : null;
    const targetPrimaryRgb =
      dynamicToneEnabled && tonalPrimaryRgb ? tonalPrimaryRgb : DEFAULT_PRIMARY_RGB;
    const targetSecondaryRgb =
      dynamicToneEnabled && tonalSecondaryRgb ? tonalSecondaryRgb : DEFAULT_SECONDARY_RGB;
    const targetAccentHex =
      dynamicToneEnabled && extractedColor ? extractedColor : DEFAULT_ACCENT_HEX;

    const layerCounterRef = useRef(1);
    const [layers, setLayers] = useState<{ active: WashLayer; prev: WashLayer | null }>(() => ({
      active: {
        id: 1,
        primaryRgb: targetPrimaryRgb,
        secondaryRgb: targetSecondaryRgb,
        accentHex: targetAccentHex,
        coverUrl: normalizedCover,
        entering: false,
      },
      prev: null,
    }));

    useEffect(() => {
      setLayers((curr) => {
        const same =
          curr.active.primaryRgb === targetPrimaryRgb &&
          curr.active.secondaryRgb === targetSecondaryRgb &&
          curr.active.accentHex === targetAccentHex &&
          curr.active.coverUrl === normalizedCover;
        if (same) return curr;

        const nextId = ++layerCounterRef.current;
        return {
          prev: { ...curr.active, entering: false },
          active: {
            id: nextId,
            primaryRgb: targetPrimaryRgb,
            secondaryRgb: targetSecondaryRgb,
            accentHex: targetAccentHex,
            coverUrl: normalizedCover,
            entering: true,
          },
        };
      });
    }, [targetPrimaryRgb, targetSecondaryRgb, targetAccentHex, normalizedCover, songId]);

    // Trigger next-frame bloom from scale(0.86) / opacity(0) -> full slow wash
    useEffect(() => {
      if (!layers.active.entering) return;
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setLayers((curr) =>
            curr.active.entering
              ? { ...curr, active: { ...curr.active, entering: false } }
              : curr
          );
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }, [layers.active.id, layers.active.entering]);

    // Unmount faded-out previous wash cleanly after the 2.0s atmospheric dissolve finishes
    useEffect(() => {
      if (!layers.prev) return;
      const timer = window.setTimeout(() => {
        setLayers((curr) => (curr.prev ? { ...curr, prev: null } : curr));
      }, 2200);
      return () => window.clearTimeout(timer);
    }, [layers.prev?.id]);

    const renderWashBackground = (layer: WashLayer) =>
      `radial-gradient(ellipse 88% 72% at 48% 26%, rgba(${layer.primaryRgb}, 0.24) 0%, rgba(${layer.secondaryRgb}, 0.13) 44%, rgba(${layer.primaryRgb}, 0.05) 72%, transparent 95%), radial-gradient(ellipse 68% 58% at 52% 62%, ${layer.accentHex}16 0%, transparent 78%)`;

    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#121210]"
        style={{ contain: 'layout paint' }}
        aria-hidden="true"
      >
        {/* Outgoing atmospheric wash gently dissolving over 2.0s */}
        {layers.prev && (
          <div
            key={`prev-${layers.prev.id}`}
            className="m3e-ambient-wash absolute -inset-12 will-change-[opacity,transform] transform-gpu"
            style={{
              background: renderWashBackground(layers.prev),
              opacity: layers.active.entering ? 1 : 0,
              transform: layers.active.entering ? 'scale(1)' : 'scale(1.06)',
            }}
          >
            {layers.prev.coverUrl && (
              <img
                src={layers.prev.coverUrl}
                alt=""
                decoding="async"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="absolute inset-0 w-full h-full object-cover blur-[76px] lg:blur-[112px] scale-125 opacity-[0.20] saturate-110"
              />
            )}
          </div>
        )}

        {/* Incoming slow full-page atmospheric wash blooming from center over 2.0s */}
        <div
          key={`active-${layers.active.id}`}
          className="m3e-ambient-wash absolute -inset-12 will-change-[opacity,transform] transform-gpu"
          style={{
            background: renderWashBackground(layers.active),
            opacity: layers.active.entering ? 0 : 1,
            transform: layers.active.entering ? 'scale(0.86)' : 'scale(1)',
          }}
        >
          {layers.active.coverUrl && (
            <img
              src={layers.active.coverUrl}
              alt=""
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="absolute inset-0 w-full h-full object-cover blur-[76px] lg:blur-[112px] scale-125 opacity-[0.22] saturate-115"
            />
          )}
        </div>

        {/* Deep Espresso Tonal Vignette — preserves calm edges and guaranteed off-white readability */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 84% 76% at 50% 30%, rgba(18, 18, 16, 0.14) 0%, rgba(18, 18, 16, 0.62) 68%, rgba(18, 18, 16, 0.92) 100%)',
          }}
        />
        {/* Subtle studio texture (desktop only to keep mobile GPU cool) */}
        <div className="ls-grain hidden lg:block absolute inset-0" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
