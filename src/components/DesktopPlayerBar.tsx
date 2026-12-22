import React, { useState, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  Volume1,
  VolumeX,
  Maximize2,
  Loader2,
  Music,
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

interface Props {
  currentSong: Song | null;
  isPlaying: boolean;
  isAudioLoading?: boolean;
  currentSecond?: number;
  isFavorite: boolean;
  themeMode?: 'dark' | 'light';
  externalSyncSource?: ExternalPlaybackSource | null;
  externalSyncState?: ExternalPlaybackState | null;
  audioOutputMode?: AudioOutputMode;
  onPullAudioToListenHub?: () => void;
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

export const DesktopPlayerBar: React.FC<Props> = React.memo(({
  currentSong,
  isPlaying,
  isAudioLoading = false,
  currentSecond: propCurrentSecond,
  isFavorite,
  themeMode = 'dark',
  externalSyncSource = null,
  externalSyncState = null,
  audioOutputMode = 'external',
  onPullAudioToListenHub,
  onReleaseAudioToExternal,
  onTogglePlay,
  onNextSong,
  onPrevSong,
  onSeekSecond,
  onToggleFavorite,
  onOpenNowPlaying,
}) => {
  const { currentTime: storeTime, duration: storeDuration } = usePlaybackTime();
  const currentSecond = propCurrentSecond ?? Math.floor(storeTime);

  const [volume, setVolume] = useState<number>(() =>
    Math.round(soundEngine.getVolume() * 100)
  );
  const [previousVolume, setPreviousVolume] = useState<number>(() => {
    const v = Math.round(soundEngine.getVolume() * 100);
    return v > 0 ? v : 80;
  });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragSecond, setDragSecond] = useState<number>(currentSecond);
  const [isHeartPopping, setIsHeartPopping] = useState<boolean>(false);
  const trackRef = useRef<HTMLDivElement>(null);

  const isLight = themeMode === 'light';
  const duration = Math.max(1, currentSong?.durationSeconds || storeDuration || 210);
  const displaySecond = isDragging ? dragSecond : currentSecond;
  const progressRatio = Math.min(1, Math.max(0, displaySecond / duration));
  const progressPct = progressRatio * 100;

  if (!currentSong) return null;

  const computeSecondFromClientX = (clientX: number) => {
    if (!trackRef.current) return displaySecond;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * duration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const nextSec = computeSecondFromClientX(e.clientX);
    setIsDragging(true);
    setDragSecond(nextSec);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setDragSecond(computeSecondFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const finalSec = computeSecondFromClientX(e.clientX);
    setIsDragging(false);
    onSeekSecond(finalSec);
  };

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
          className="hidden lg:flex items-center justify-between fixed bottom-[84px] inset-x-0 h-9 px-6 lg:px-8 z-40 bg-[#141418]/95 backdrop-blur-md border-t border-white/[0.08] text-[#F5F5F7] select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs font-medium text-[#D1D1D6] truncate">
              {isExternalOutput
                ? `${externalSourceName} üzerinden dinleniyor`
                : `ListenHub üzerinden dinleniyor (${externalSourceName} senkron)`}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isExternalOutput ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(18);
                  onPullAudioToListenHub?.();
                }}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-zinc-200 text-[#0B0B0D] text-xs font-semibold active:scale-[0.96] transition cursor-pointer"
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
                className="px-2.5 py-1 rounded-md bg-[#1C1C22] hover:bg-white/10 border border-white/[0.1] text-[#F5F5F7] text-xs font-medium active:scale-[0.96] transition cursor-pointer"
              >
                Sesi Geri Bırak
              </button>
            )}
          </div>
        </div>
      )}

      <footer
        aria-label="Masaüstü Medya Çubuğu"
        className={`hidden lg:flex items-center justify-between fixed bottom-0 inset-x-0 h-[84px] px-6 lg:px-8 z-40 backdrop-blur-md border-t select-none transition-colors duration-150 ${
          isLight
            ? 'bg-white/95 border-[#E6E4DF] text-[#111113]'
            : 'bg-[#0B0B0D]/95 border-white/[0.08] text-[#F5F5F7]'
        }`}
      >
        {/* LEFT (w-1/4): Cover + Track Info + Favorite */}
        <div className="w-1/4 min-w-0 flex items-center gap-3.5">
          <div
            onClick={onOpenNowPlaying}
            className={`relative w-12 h-12 aspect-square rounded-xl overflow-hidden bg-[#1C1C22] shrink-0 ring-1 cursor-pointer group ${
              isLight ? 'ring-black/5' : 'ring-white/10'
            }`}
            title="Tam Ekran Oynatıcıyı Aç"
          >
            {currentSong.coverUrl ? (
              <img
                src={currentSong.coverUrl}
                alt={currentSong.album}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient} flex items-center justify-center`}
              >
                <Music className="w-5 h-5 text-white" strokeWidth={1.75} />
              </div>
            )}
          </div>

          <div className="min-w-0 max-w-[180px] xl:max-w-[220px]">
            <button
              type="button"
              onClick={onOpenNowPlaying}
              className={`text-sm font-semibold hover:opacity-75 transition truncate block max-w-full text-left cursor-pointer ${
                isLight ? 'text-[#111113]' : 'text-[#F5F5F7]'
              }`}
              title={currentSong.title}
            >
              {currentSong.title}
            </button>
            <div
              className={`text-xs truncate ${
                isLight ? 'text-[#63636B]' : 'text-[#8E8E98]'
              }`}
            >
              {currentSong.artist}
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
          className={`p-2 rounded-xl active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer shrink-0 ${
            isFavorite
              ? 'text-rose-500 bg-rose-500/10'
              : isLight
              ? 'text-[#63636B] hover:text-[#111113] hover:bg-[#F1EFEA]'
              : 'text-[#8E8E98] hover:text-[#F5F5F7] hover:bg-[#1C1C22]'
          }`}
          aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
        >
          <Heart
            className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''} ${
              isHeartPopping ? 'animate-heart-pulse' : ''
            }`}
            strokeWidth={1.75}
          />
        </button>
      </div>

      {/* CENTER (w-2/4 max-w-xl): Monochrome Transport Controls + Minimal Seek Bar */}
      <div className="w-2/4 max-w-xl flex flex-col items-center justify-center gap-1.5 px-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onPrevSong();
            }}
            className={`p-2 rounded-xl active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer ${
              isLight
                ? 'text-[#63636B] hover:text-[#111113] hover:bg-[#F1EFEA]'
                : 'text-[#8E8E98] hover:text-[#F5F5F7] hover:bg-[#1C1C22]'
            }`}
            aria-label="Önceki Şarkı"
            title="Önceki Şarkı"
          >
            <SkipBack className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(18);
              onTogglePlay();
            }}
            className={`w-10 h-10 rounded-full shadow-sm flex items-center justify-center active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer ${
              isLight
                ? 'studio-btn-primary bg-[#111113] hover:bg-zinc-800 text-white'
                : 'bg-white hover:bg-zinc-200 text-[#0B0B0D]'
            }`}
            aria-label={isPlaying ? 'Duraklat' : 'Oynat'}
            title={isPlaying ? 'Duraklat' : 'Oynat'}
          >
            {isAudioLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" strokeWidth={1.75} />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onNextSong();
            }}
            className={`p-2 rounded-xl active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer ${
              isLight
                ? 'text-[#63636B] hover:text-[#111113] hover:bg-[#F1EFEA]'
                : 'text-[#8E8E98] hover:text-[#F5F5F7] hover:bg-[#1C1C22]'
            }`}
            aria-label="Sonraki Şarkı"
            title="Sonraki Şarkı"
          >
            <SkipForward className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Minimal Monochrome Progress Scrubber */}
        <div className="w-full flex items-center gap-3">
          <span
            className={`text-xs tabular-nums w-10 text-right shrink-0 ${
              isLight ? 'text-[#63636B]' : 'text-[#8E8E98]'
            }`}
          >
            {formatTime(displaySecond)}
          </span>

          <div
            ref={trackRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => setIsDragging(false)}
            className="flex-1 py-2 cursor-pointer touch-none group"
            role="slider"
            aria-label="Şarkı ilerleme çubuğu"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={displaySecond}
          >
            <div className="h-1 w-full rounded-full cursor-pointer relative bg-white/15">
              <div
                className="h-full w-full rounded-full origin-left will-change-transform"
                style={{
                  transform: `scaleX(${progressRatio})`,
                  backgroundColor: 'var(--dynamic-track-color, #F5F5F7)',
                }}
              />
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full ring-2 ring-[#141418] shadow-sm pointer-events-none transition-opacity duration-150 ${
                  isDragging ? 'scale-125 opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
                style={{
                  left: `${progressPct}%`,
                  backgroundColor: 'var(--dynamic-track-color, #F5F5F7)',
                }}
              />
            </div>
          </div>

          <span
            className={`text-xs tabular-nums w-10 shrink-0 ${
              isLight ? 'text-[#63636B]' : 'text-[#8E8E98]'
            }`}
          >
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* RIGHT (w-1/4 justify-end): Volume Slider + Fullscreen Player Toggle */}
      <div className="w-1/4 flex items-center justify-end gap-3">
        <div className="flex items-center gap-2 w-32">
          <button
            type="button"
            onClick={handleToggleMute}
            className={`p-2 rounded-xl active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer ${
              isLight
                ? 'text-[#63636B] hover:text-[#111113]'
                : 'text-[#8E8E98] hover:text-[#F5F5F7]'
            }`}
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
            className="w-full h-1 accent-[#111113] dark:accent-white cursor-pointer rounded-full"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            onOpenNowPlaying();
          }}
          className={`p-2 rounded-xl border active:scale-[0.96] transition-transform duration-100 ease-out cursor-pointer ${
            isLight
              ? 'bg-[#F1EFEA] hover:bg-[#E6E4DF] border-[#E2DFD9] text-[#111113]'
              : 'bg-[#1C1C22] hover:bg-white/10 border-white/[0.08] text-[#F5F5F7]'
          }`}
          aria-label="Tam Ekran Oynatıcıyı Aç"
          title="Tam Ekran Oynatıcıyı Aç"
        >
          <Maximize2 className="w-4 h-4" strokeWidth={1.75} />
        </button>
        </div>
      </footer>
    </>
  );
});
