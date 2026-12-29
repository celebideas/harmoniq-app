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

const DEFAULT_PRIMARY_RGB = '196, 200, 214';
const DEFAULT_SECONDARY_RGB = '138, 144, 164';
const DEFAULT_ACCENT_HEX = '#C4C8D6';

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
    const hasActiveSong = Boolean(songId);
    const normalizedCover = dynamicToneEnabled && hasActiveSong ? coverUrl?.trim() || null : null;
    const targetPrimaryRgb =
      dynamicToneEnabled && hasActiveSong && tonalPrimaryRgb
        ? tonalPrimaryRgb
        : DEFAULT_PRIMARY_RGB;
    const targetSecondaryRgb =
      dynamicToneEnabled && hasActiveSong && tonalSecondaryRgb
        ? tonalSecondaryRgb
        : DEFAULT_SECONDARY_RGB;
    const targetAccentHex =
      dynamicToneEnabled && hasActiveSong && extractedColor ? extractedColor : DEFAULT_ACCENT_HEX;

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

    const renderWashPools = (layer: WashLayer, coverOpacityClass: string) => (
      <>
        {/* Primary Tonal Halo — ultra-calm 26s GPU tide drift */}
        <div
          className="m3e-drift-primary absolute -inset-12 transform-gpu"
          style={{
            background: `radial-gradient(ellipse 78% 64% at 44% 22%, rgba(${layer.primaryRgb}, 0.34) 0%, rgba(${layer.primaryRgb}, 0.12) 48%, transparent 78%)`,
          }}
        />
        {/* Secondary Companion Halo — counter-phase 34s organic drift */}
        <div
          className="m3e-drift-secondary absolute -inset-12 transform-gpu"
          style={{
            background: `radial-gradient(ellipse 70% 60% at 64% 62%, rgba(${layer.secondaryRgb}, 0.24) 0%, ${layer.accentHex}18 44%, transparent 76%)`,
          }}
        />
        {/* Softly breathing album artwork aura */}
        {layer.coverUrl && (
          <img
            src={layer.coverUrl}
            alt=""
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className={`m3e-drift-cover absolute inset-0 w-full h-full object-cover blur-[72px] lg:blur-[110px] ${coverOpacityClass} saturate-135`}
          />
        )}
      </>
    );

    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#08080A]"
        style={{ contain: 'layout paint' }}
        aria-hidden="true"
      >
        {/* Outgoing atmospheric wash gently dissolving over 2.0s */}
        {layers.prev && (
          <div
            key={`prev-${layers.prev.id}`}
            className="m3e-ambient-wash absolute -inset-12 will-change-[opacity,transform] transform-gpu"
            style={{
              opacity: layers.active.entering ? 1 : 0,
              transform: layers.active.entering ? 'scale(1)' : 'scale(1.06)',
            }}
          >
            {renderWashPools(layers.prev, 'opacity-[0.23]')}
          </div>
        )}

        {/* Incoming slow full-page atmospheric wash blooming from center over 2.0s, then drifting calmly */}
        <div
          key={`active-${layers.active.id}`}
          className="m3e-ambient-wash absolute -inset-12 will-change-[opacity,transform] transform-gpu"
          style={{
            opacity: layers.active.entering ? 0 : 1,
            transform: layers.active.entering ? 'scale(0.86)' : 'scale(1)',
          }}
        >
          {renderWashPools(layers.active, 'opacity-[0.26]')}
        </div>

        {/* Pure Obsidian Vignette — deep nocturnal cinema edges without brown mud */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 84% 74% at 50% 26%, rgba(8, 8, 10, 0.14) 0%, rgba(8, 8, 10, 0.64) 66%, rgba(8, 8, 10, 0.94) 100%)',
          }}
        />
        {/* Subtle analog studio film grain */}
        <div className="ls-grain absolute inset-0" />
      </div>
    );
  }
);

AmbientBackdrop.displayName = 'AmbientBackdrop';
