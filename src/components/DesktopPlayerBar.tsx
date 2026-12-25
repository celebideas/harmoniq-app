import React, { useState, useRef } from 'react';
import {
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  Volume1,
  VolumeX,
  Maximize2,
  Music,
  AudioLines,
  Users,
} from 'lucide-react';
import { Song } from '../types';
import { soundEngine } from '../services/soundEngine';
import { triggerHaptic } from '../services/themeService';
import {
  AudioOutputMode,
  ExternalPlaybackSource,
  ExternalPlaybackState,
  getExternalSourceShortName,
} from '../services/externalSyncService';
import { usePlaybackTime } from '../services/playbackTimeStore';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { MorphPlayButton } from './MorphPlayButton';

interface Props {
  currentSong: Song | null;
  isPlaying: boolean;
  isAudioLoading?: boolean;
  currentSecond?: number;
  isFavorite: boolean;
  externalSyncSource?: ExternalPlaybackSource | null;
  externalSyncState?: ExternalPlaybackState | null;
  audioOutputMode?: AudioOutputMode;
  onOpenRoomListeners?: () => void;
  onPullAudioToLisphere?: () => void;
  onReleaseAudioToExternal?: () => void;
  onTogglePlay: () => void;
  onNextSong: () => void;
  onPrevSong: () => void;
  onSeekSecond: (sec: number) => void;
  onToggleFavorite: (song: Song) => void;
  onOpenNowPlaying: () => void;
}

const formatTime = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

/**
 * Isolated playback scrubber subscribing to 4Hz playback ticks so DesktopPlayerBar stays static.
 */
const DesktopPlayerScrubber = React.memo<{
  durationSeconds: number;
  propCurrentSecond?: number;
  onSeekSecond: (sec: number) => void;
}>(({ durationSeconds, propCurrentSecond, onSeekSecond }) => {
  const { currentTime: storeTime, duration: storeDuration } = usePlaybackTime();
  const currentSecond = propCurrentSecond ?? Math.floor(storeTime);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragSecond, setDragSecond] = useState<number>(currentSecond);
  const trackRef = useRef<HTMLDivElement>(null);

  const duration = Math.max(1, durationSeconds || storeDuration || 210);
  const displaySecond = isDragging ? dragSecond : currentSecond;
  const progressRatio = Math.min(1, Math.max(0, displaySecond / duration));
  const progressPct = progressRatio * 100;

  const computeSecondFromClientX = (clientX: number) => {
    if (!trackRef.current) return displaySecond;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * duration);
  };

  return (
    <div className="w-full flex items-center gap-3">
      <span className="text-[11px] tabular-nums w-9 text-right shrink-0 text-white/45">
        {formatTime(displaySecond)}
      </span>

      <div
        ref={trackRef}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const nextSec = computeSecondFromClientX(e.clientX);
          setIsDragging(true);
          setDragSecond(nextSec);
        }}
        onPointerMove={(e) => {
          if (!isDragging) return;
          setDragSecond(computeSecondFromClientX(e.clientX));
        }}
        onPointerUp={(e) => {
          if (!isDragging) return;
          const finalSec = computeSecondFromClientX(e.clientX);
          setIsDragging(false);
          onSeekSecond(finalSec);
        }}
        onPointerCancel={() => setIsDragging(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeekSecond(Math.min(duration, displaySecond + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeekSecond(Math.max(0, displaySecond - 5));
          }
        }}
        className="flex-1 py-2 cursor-pointer touch-none group rounded"
        role="slider"
        aria-label="Şarkı ilerleme çubuğu"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={displaySecond}
      >
        <div className="h-[3.5px] w-full rounded-full relative bg-white/[0.15]">
          <div
            className="m3e-tone-transition h-full w-full rounded-full origin-left will-change-transform"
            style={{
              transform: `scaleX(${progressRatio})`,
              backgroundColor: 'var(--m3-tonal-primary, #D8EE78)',
            }}
          />
          <div
            className="m3e-tone-transition absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[3.5px] h-3.5 rounded-full pointer-events-none transition-transform group-hover:scale-y-125"
            style={{
              left: `${progressPct}%`,
              backgroundColor: 'var(--m3-tonal-primary, #D8EE78)',
              boxShadow: '0 0 10px rgba(var(--m3-tonal-primary-rgb, 216, 238, 120), 0.85)',
            }}
          />
        </div>
      </div>

      <span className="text-[11px] tabular-nums w-9 shrink-0 text-white/45">
        {formatTime(duration)}
      </span>
    </div>
  );
});
DesktopPlayerScrubber.displayName = 'DesktopPlayerScrubber';

export const DesktopPlayerBar: React.FC<Props> = React.memo(({
  currentSong,
  isPlaying,
  isAudioLoading = false,
  currentSecond: propCurrentSecond,
  isFavorite,
  externalSyncSource = null,
  externalSyncState = null,
  audioOutputMode = 'external',
  onOpenRoomListeners,
  onPullAudioToLisphere,
  onReleaseAudioToExternal,
  onTogglePlay,
  onNextSong,
  onPrevSong,
  onSeekSecond,
  onToggleFavorite,
  onOpenNowPlaying,
}) => {
  const isDesktop = useIsDesktop();
  const [volume, setVolume] = useState<number>(() =>
    Math.round(soundEngine.getVolume() * 100)
  );
  const [previousVolume, setPreviousVolume] = useState<number>(() => {
    const v = Math.round(soundEngine.getVolume() * 100);
    return v > 0 ? v : 80;
  });
  const [isHeartPopping, setIsHeartPopping] = useState<boolean>(false);

  if (!isDesktop || !currentSong) return null;

  const handleVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, nextVal));
    setVolume(clamped);
    if (clamped > 0) setPreviousVolume(clamped);
    soundEngine.setVolume(clamped / 100);
  };

  const handleToggleMute = () => {
    if (volume === 0) {
      handleVolumeChange(previousVolume || 80);
    } else {
      setPreviousVolume(volume);
      handleVolumeChange(0);
    }
  };

  const activeExternalSource = externalSyncState?.source || externalSyncSource;
  const externalSourceName = getExternalSourceShortName(activeExternalSource);
  const isExternalOutput = audioOutputMode === 'external';

  return (
    <>
      {activeExternalSource && (
        <div
          aria-label="Harici Oynatıcı Senkron Çubuğu"
          className="hidden lg:flex items-center justify-between fixed bottom-[92px] left-4 right-4 h-9 px-4 z-40 rounded-full ls-vinyl-glass text-white select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs font-medium text-white/80 truncate">
              {isExternalOutput
                ? `${externalSourceName} üzerinden dinleniyor`
                : `Lisphere üzerinden dinleniyor (${externalSourceName} senkron)`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isExternalOutput ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(18);
                  onPullAudioToLisphere?.();
                }}
                className="m3-tonal-cta px-3 py-0.5 rounded-full text-xs font-semibold cursor-pointer"
              >
                Buradan Dinle
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(15);
                  onReleaseAudioToExternal?.();
                }}
                className="ls-vinyl-join-btn px-3 py-0.5 rounded-full text-xs font-medium cursor-pointer"
              >
                Sesi Geri Bırak
              </button>
            )}
          </div>
        </div>
      )}

      {/* M3E FLOATING TONAL GLASS PLAYER BAR */}
      <footer
        aria-label="Masaüstü Medya Çubuğu"
        className="hidden lg:flex items-center justify-between fixed bottom-3.5 left-4 right-4 h-[74px] px-5 z-40 rounded-[24px] ls-vinyl-glass text-[#F6F5F1] select-none"
      >
        {/* LEFT (w-[28%]): Cover + Title + Artist + Subtle Heart */}
        <div className="w-[28%] min-w-0 flex items-center gap-3.5">
          <div
            onClick={onOpenNowPlaying}
            className="relative w-11 h-11 aspect-square rounded-[12px] overflow-hidden bg-[#272522] shrink-0 ring-1 ring-white/15 cursor-pointer group"
            title="Tam Ekran Oynatıcıyı Aç"
          >
            {currentSong.coverUrl ? (
              <img
                src={currentSong.coverUrl}
                alt={currentSong.album}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            ) : (
              <div className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient} flex items-center justify-center`}>
                <Music className="w-4 h-4 text-white" strokeWidth={1.75} />
              </div>
            )}
          </div>

          <div className="min-w-0 max-w-[200px]">
            <button
              type="button"
              onClick={onOpenNowPlaying}
              className="text-[13px] font-semibold hover:opacity-80 transition truncate block max-w-full text-left cursor-pointer text-[#F6F5F1]"
              title={currentSong.title}
            >
              {currentSong.title}
            </button>
            <div className="text-xs truncate text-[#ABA79E] mt-0.5">
              {currentSong.artist}
              {currentSong.album ? ` · ${currentSong.album}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(15);
              setIsHeartPopping(true);
              window.setTimeout(() => setIsHeartPopping(false), 220);
              onToggleFavorite(currentSong);
            }}
            className={`m3e-tone-transition p-2 rounded-full active:scale-[0.95] cursor-pointer shrink-0 ${
              isFavorite
                ? 'text-[var(--m3-tonal-primary,#D8EE78)]'
                : 'text-white/45 hover:text-white'
            }`}
            aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Heart
              className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''} ${
                isHeartPopping ? 'animate-heart-pulse' : ''
              }`}
              strokeWidth={1.75}
            />
          </button>
        </div>

        {/* CENTER (w-[44%] max-w-xl): Minimal Transport + M3E Tonal Scrubber */}
        <div className="w-[44%] max-w-xl flex flex-col items-center justify-center gap-1 px-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onPrevSong();
              }}
              className="p-1.5 rounded-full active:scale-95 transition cursor-pointer text-white/60 hover:text-white"
              aria-label="Önceki Şarkı"
              title="Önceki Şarkı"
            >
              <SkipBack className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <MorphPlayButton
              size="sm"
              isPlaying={isPlaying}
              isLoading={isAudioLoading}
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic(18);
                onTogglePlay();
              }}
              className="!w-9 !h-9"
            />

            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onNextSong();
              }}
              className="p-1.5 rounded-full active:scale-95 transition cursor-pointer text-white/60 hover:text-white"
              aria-label="Sonraki Şarkı"
              title="Sonraki Şarkı"
            >
              <SkipForward className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </div>

          <DesktopPlayerScrubber
            durationSeconds={currentSong.durationSeconds || 210}
            propCurrentSecond={propCurrentSecond}
            onSeekSecond={onSeekSecond}
          />
        </div>

        {/* RIGHT (w-[28%] justify-end): Volume + Room Listeners + Fullscreen + Live Badge */}
        <div className="w-[28%] flex items-center justify-end gap-2.5">
          <div className="flex items-center gap-1.5 w-28">
            <button
              type="button"
              onClick={handleToggleMute}
              className="p-1.5 rounded-full active:scale-95 transition cursor-pointer text-white/55 hover:text-white"
              aria-label={volume === 0 ? 'Sesi aç' : 'Sesi kapat'}
            >
              {volume === 0 ? (
                <VolumeX className="w-4 h-4" strokeWidth={1.75} />
              ) : volume < 50 ? (
                <Volume1 className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Volume2 className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Ses seviyesi"
              style={{ accentColor: 'var(--m3-tonal-primary, #D8EE78)' }}
              className="w-full h-1 cursor-pointer rounded-full"
            />
          </div>

          {onOpenRoomListeners && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenRoomListeners();
              }}
              className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/[0.06] transition cursor-pointer shrink-0"
              title="Odadaki dinleyiciler"
              aria-label="Odadaki dinleyiciler"
            >
              <Users className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onOpenNowPlaying();
            }}
            className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/[0.06] transition cursor-pointer shrink-0"
            aria-label="Tam Ekran Oynatıcıyı Aç"
            title="Tam Ekran Oynatıcıyı Aç"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenRoomListeners?.();
            }}
            className="m3e-tone-transition hidden xl:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.10)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.28)] text-[var(--m3-tonal-primary,#D8EE78)] text-[11px] font-medium cursor-pointer hover:bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.18)] shrink-0"
            title="Canlı Senkron Sahne"
          >
            <AudioLines className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
            <span>Canlı Senkron</span>
          </button>
        </div>
      </footer>
    </>
  );
});
