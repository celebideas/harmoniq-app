import React, { useState, useRef, useMemo } from 'react';
import {
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  Volume1,
  VolumeX,
  Maximize2,
  Music,
  Radio,
} from 'lucide-react';
import { LoungeUser, Song } from '../types';
import { soundEngine } from '../services/soundEngine';
import { triggerHaptic } from '../services/themeService';
import {
  AudioOutputMode,
  ExternalPlaybackSource,
  ExternalPlaybackState,
  getExternalSourceShortName,
} from '../services/externalSyncService';
import { usePlaybackTime } from '../services/playbackTimeStore';
import { MorphPlayButton } from './MorphPlayButton';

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
  roomListeners?: LoungeUser[];
  onOpenRoomListeners?: () => void;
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

const WAVEFORM_BARS = 44;

function generateWaveformHeights(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < WAVEFORM_BARS; i++) {
    h ^= i * 17 + 31;
    h = Math.imul(h, 16777619) >>> 0;
    const envelope = Math.sin((i / (WAVEFORM_BARS - 1)) * Math.PI);
    const val = 0.24 + ((h % 100) / 100) * 0.58 * (0.45 + envelope * 0.55);
    bars.push(Math.round(val * 100));
  }
  return bars;
}

export const DesktopPlayerBar: React.FC<Props> = React.memo(({
  currentSong,
  isPlaying,
  isAudioLoading = false,
  currentSecond: propCurrentSecond,
  isFavorite,
  externalSyncSource = null,
  externalSyncState = null,
  audioOutputMode = 'external',
  roomListeners = [],
  onOpenRoomListeners,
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

  const waveformHeights = useMemo(
    () => generateWaveformHeights(currentSong?.id || 'listenhub'),
    [currentSong?.id]
  );

  const duration = Math.max(1, currentSong?.durationSeconds || storeDuration || 210);
  const displaySecond = isDragging ? dragSecond : currentSecond;
  const progressRatio = Math.min(1, Math.max(0, displaySecond / duration));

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
          className="hidden lg:flex items-center justify-between fixed bottom-[88px] inset-x-0 h-9 px-6 lg:px-8 z-40 bg-[#13141B]/95 backdrop-blur-xl border-t border-white/[0.08] text-white select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs font-medium text-white/80 truncate">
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
                className="m3-tonal-cta px-3 py-1 rounded-full text-xs font-semibold active:scale-[0.96] transition cursor-pointer"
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
                className="lh-glass-chip px-3 py-1 rounded-full text-white text-xs font-medium active:scale-[0.96] transition cursor-pointer"
              >
                Sesi Geri Bırak
              </button>
            )}
          </div>
        </div>
      )}

      <footer
        aria-label="Masaüstü Medya Çubuğu"
        className="hidden lg:flex items-center justify-between fixed bottom-0 inset-x-0 h-[88px] px-6 lg:px-7 z-40 backdrop-blur-2xl bg-[#101116]/90 border-t border-white/[0.09] shadow-[0_-12px_36px_rgba(0,0,0,0.52)] text-[#F6F6F8] select-none"
      >
        {/* LEFT (w-[29%]): Cover + Title — Artist + Sahne yayını aktif + Favorite */}
        <div className="w-[29%] min-w-0 flex items-center gap-3.5">
          <div
            onClick={onOpenNowPlaying}
            className="relative w-12 h-12 aspect-square rounded-xl overflow-hidden bg-[#1C1D24] shrink-0 ring-1 ring-white/15 cursor-pointer group shadow-md"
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

          <div className="min-w-0 flex-1 max-w-[230px]">
            <button
              type="button"
              onClick={onOpenNowPlaying}
              className="text-sm font-semibold hover:opacity-80 transition truncate block max-w-full text-left cursor-pointer text-white"
              title={`${currentSong.title} — ${currentSong.artist}`}
            >
              {currentSong.title}{' '}
              <span className="font-normal text-white/55">— {currentSong.artist}</span>
            </button>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90 mt-0.5 truncate font-medium">
              <Radio className="w-3 h-3 text-emerald-400 shrink-0" strokeWidth={2} />
              <span className="truncate">Sahne yayını aktif</span>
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
            className={`p-2 rounded-full active:scale-[0.95] transition cursor-pointer shrink-0 ${
              isFavorite
                ? 'text-rose-400 bg-rose-500/15'
                : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
            }`}
            aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Heart
              className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''} ${
                isHeartPopping ? 'animate-heart-pulse' : ''
              }`}
              strokeWidth={1.85}
            />
          </button>
        </div>

        {/* CENTER (w-[42%] max-w-xl): Transport Controls + Interactive Acoustic Waveform Scrubber */}
        <div className="w-[42%] max-w-xl flex flex-col items-center justify-center gap-1.5 px-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onPrevSong();
              }}
              className="p-2 rounded-full active:scale-[0.95] transition cursor-pointer text-white/65 hover:text-white hover:bg-white/[0.08]"
              aria-label="Önceki Şarkı"
              title="Önceki Şarkı"
            >
              <SkipBack className="w-4 h-4" strokeWidth={1.85} />
            </button>

            <MorphPlayButton
              size="md"
              isPlaying={isPlaying}
              isLoading={isAudioLoading}
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic(18);
                onTogglePlay();
              }}
            />

            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onNextSong();
              }}
              className="p-2 rounded-full active:scale-[0.95] transition cursor-pointer text-white/65 hover:text-white hover:bg-white/[0.08]"
              aria-label="Sonraki Şarkı"
              title="Sonraki Şarkı"
            >
              <SkipForward className="w-4 h-4" strokeWidth={1.85} />
            </button>
          </div>

          {/* Interactive Miniature Acoustic Waveform Progress Bar (Matches yon3_masaustu_sahne) */}
          <div className="w-full flex items-center gap-3">
            <span className="text-[11px] tabular-nums w-9 text-right shrink-0 text-white/55 font-medium">
              {formatTime(displaySecond)}
            </span>

            <div
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => setIsDragging(false)}
              className="flex-1 h-5 flex items-center justify-between gap-[2px] cursor-pointer touch-none group"
              role="slider"
              aria-label="Şarkı dalga formu ilerleme çubuğu"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={displaySecond}
            >
              {waveformHeights.map((hPct, idx) => {
                const barPos = idx / (WAVEFORM_BARS - 1);
                const isPlayed = barPos <= progressRatio;
                return (
                  <span
                    key={idx}
                    className="flex-1 rounded-full transition-colors duration-150"
                    style={{
                      height: `${Math.max(18, hPct)}%`,
                      backgroundColor: isPlayed
                        ? 'var(--m3-tonal-primary, #F3C48A)'
                        : 'rgba(255, 255, 255, 0.16)',
                      opacity: isPlayed ? 0.95 : 0.7,
                    }}
                  />
                );
              })}
            </div>

            <span className="text-[11px] tabular-nums w-9 shrink-0 text-white/55 font-medium">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* RIGHT (w-[29%] justify-end): Sosyal Mod Pill + Overlapping Mini Portraits + Volume + Fullscreen */}
        <div className="w-[29%] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenRoomListeners?.();
            }}
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[11px] font-semibold transition cursor-pointer shrink-0"
            title="Sosyal sahne dinleyicilerini gör"
          >
            <Radio className="w-3 h-3 text-emerald-400" strokeWidth={2} />
            <span>Sosyal Mod: Açık</span>
          </button>

          {roomListeners.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenRoomListeners?.();
              }}
              className="hidden 2xl:flex items-center -space-x-2 cursor-pointer shrink-0"
              title="Aynı sahnedeki dinleyiciler"
            >
              {roomListeners.slice(0, 3).map((u) => (
                <div
                  key={`bar-${u.id}`}
                  className="w-6 h-6 rounded-full overflow-hidden ring-2 ring-[#101116] bg-[#1C1D24]"
                >
                  {u.avatarUrl ? (
                    <img
                      src={u.avatarUrl}
                      alt={u.name}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-tr ${u.avatarGradient} flex items-center justify-center text-[9px] font-bold text-white`}
                    >
                      {u.avatarSeed}
                    </div>
                  )}
                </div>
              ))}
            </button>
          )}

          <div className="flex items-center gap-1.5 w-28">
            <button
              type="button"
              onClick={handleToggleMute}
              className="p-1.5 rounded-full active:scale-[0.95] transition cursor-pointer text-white/60 hover:text-white"
              aria-label={volume === 0 ? 'Sesi aç' : 'Sesi kapat'}
            >
              {volume === 0 ? (
                <VolumeX className="w-4 h-4" strokeWidth={1.8} />
              ) : volume < 50 ? (
                <Volume1 className="w-4 h-4" strokeWidth={1.8} />
              ) : (
                <Volume2 className="w-4 h-4" strokeWidth={1.8} />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Ses seviyesi"
              style={{
                accentColor: 'var(--m3-tonal-primary, #F3C48A)',
              }}
              className="w-full h-1 cursor-pointer rounded-full"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onOpenNowPlaying();
            }}
            className="p-2 rounded-full lh-glass-chip text-white/80 hover:text-white active:scale-[0.95] transition cursor-pointer shrink-0"
            aria-label="Tam Ekran Oynatıcıyı Aç"
            title="Tam Ekran Oynatıcıyı Aç"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.85} />
          </button>
        </div>
      </footer>
    </>
  );
});
