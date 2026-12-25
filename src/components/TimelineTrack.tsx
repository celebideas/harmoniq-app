import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Song, LoungeUser, PrivacyMode } from '../types';
import {
  X,
  Users,
  Zap,
  Link2,
  MapPin,
  Headphones,
  ChevronDown,
  Check,
  Send,
  MessageCircle,
} from 'lucide-react';
import { triggerHaptic } from '../services/themeService';
import { SAMPLE_SONGS } from '../data/mockData';
import { usePlaybackTime } from '../services/playbackTimeStore';

interface Props {
  song: Song;
  mySecond?: number;
  users: LoungeUser[];
  privacyMode?: PrivacyMode;
  variant?: 'waveform' | 'embedded' | 'card';
  onSelectUser: (user: LoungeUser) => void;
  onDirectChat?: (user: LoungeUser) => void;
  onSeekSecond?: (sec: number) => void;
  candidateSongs?: Song[];
  onWhisperTrack?: (user: LoungeUser, track: Song, note?: string) => void;
  onShowToast?: (msg: string) => void;
  onStartCoListen?: (user: LoungeUser) => void;
}

interface TimelineCluster {
  id: string;
  centerSecond: number;
  users: LoungeUser[];
}

const WAVEFORM_BAR_COUNT = 68;

/**
 * Deterministically builds a natural musical acoustic amplitude envelope
 * (quiet intro -> rhythmic phrasing -> dynamic solo climax -> soft outro)
 * so every track displays a distinctive, organic vinyl waveform.
 */
function buildAcousticWaveform(seed: string, count = WAVEFORM_BAR_COUNT): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    h ^= i * 31 + 17;
    h = Math.imul(h, 16777619) >>> 0;
    const rand = (h % 1000) / 1000;

    // Musical structure envelope (intro fade-in, verse/chorus swells, peak around 55-72%, outro fade)
    const edgeFade = Math.sin(Math.pow(t, 0.88) * Math.PI);
    const phrase = 0.52 + 0.48 * Math.abs(Math.sin(t * Math.PI * 5.2 + (h % 7) * 0.15));
    const microPeak = 0.32 + rand * 0.68;
    const heightPct = Math.round(Math.max(12, Math.min(100, (0.14 + edgeFade * phrase * microPeak * 0.88) * 100)));
    bars.push(heightPct);
  }
  return bars;
}

/**
 * Memoized static bar layer: rendered ONCE per track change so playback ticks never diff 68 DOM nodes.
 */
const StaticWaveformBars = React.memo<{
  bars: number[];
  lit: boolean;
}>(({ bars, lit }) => (
  <div
    aria-hidden="true"
    className="absolute inset-0 flex items-center justify-between gap-[2px] sm:gap-[3px] px-0.5 pointer-events-none"
  >
    {bars.map((heightPct, idx) => (
      <span
        key={idx}
        className="flex-1 max-w-[3px] rounded-full"
        style={{
          height: `${heightPct}%`,
          backgroundColor: lit
            ? 'var(--m3-tonal-primary, #F3E2C4)'
            : 'rgba(255, 255, 255, 0.16)',
          opacity: lit ? 0.94 : 0.72,
        }}
      />
    ))}
  </div>
));
StaticWaveformBars.displayName = 'StaticWaveformBars';

export const TimelineTrack: React.FC<Props> = React.memo(({
  song,
  mySecond: propMySecond,
  users,
  privacyMode = 'public',
  variant = 'waveform',
  onSelectUser,
  onDirectChat,
  onSeekSecond,
  candidateSongs,
  onWhisperTrack,
  onShowToast,
  onStartCoListen,
}) => {
  const { currentTime: storeTime } = usePlaybackTime();
  const mySecond = propMySecond ?? Math.floor(storeTime);
  const containerRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const [activeClusterId, setActiveClusterId] = useState<string | null>(null);
  const [syncedUser, setSyncedUser] = useState<LoungeUser | null>(null);
  const [whisperUserId, setWhisperUserId] = useState<string | null>(null);
  const [whisperedNotice, setWhisperedNotice] = useState<{ userId: string; songTitle: string } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubSecond, setScrubSecond] = useState(mySecond);

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveClusterId(null);
        setWhisperUserId(null);
      }
    };
    document.addEventListener('mousedown', handleGlobalClick);
    document.addEventListener('touchstart', handleGlobalClick);
    return () => {
      document.removeEventListener('mousedown', handleGlobalClick);
      document.removeEventListener('touchstart', handleGlobalClick);
    };
  }, []);

  const duration = Math.max(1, song.durationSeconds || 210);
  const displaySecond = isScrubbing ? scrubSecond : mySecond;

  const formatTime = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const getPercent = (sec: number) => Math.min(100, Math.max(0, (sec / duration) * 100));

  const waveformBars = useMemo(
    () => buildAcousticWaveform(`${song.id}-${song.title}`),
    [song.id, song.title]
  );

  const visibleUsers = useMemo(() => {
    return privacyMode === 'friends_only'
      ? users.filter((u) => u.friendStatus === 'friends')
      : users;
  }, [privacyMode, users]);

  const whisperSuggestions = useMemo(() => {
    const pool = candidateSongs && candidateSongs.length > 0 ? candidateSongs : SAMPLE_SONGS;
    return pool.filter((s) => s.id !== song.id && s.title !== song.title).slice(0, 3);
  }, [candidateSongs, song]);

  // Proximity Clustering Algorithm (generates clean spaced floating portraits along the waveform)
  const thresholdSeconds = Math.max(18, Math.round(duration * 0.12));

  const clusters: TimelineCluster[] = useMemo(() => {
    const result: TimelineCluster[] = [];
    const sorted = [...visibleUsers].sort((a, b) => a.currentSecond - b.currentSecond);

    for (const user of sorted) {
      const last = result[result.length - 1];
      if (last && Math.abs(user.currentSecond - last.centerSecond) <= thresholdSeconds) {
        last.users.push(user);
        last.centerSecond = Math.round(
          last.users.reduce((acc, u) => acc + u.currentSecond, 0) / last.users.length
        );
      } else {
        result.push({
          id: `cluster-${user.id}`,
          centerSecond: user.currentSecond,
          users: [user],
        });
      }
    }
    return result;
  }, [visibleUsers, thresholdSeconds]);

  // Distribute pins cleanly horizontally so floating avatars never overlap at 390px or desktop
  const positionedClusters = useMemo(() => {
    const minGapPct = 14;
    const minBound = 8;
    const maxBound = 92;
    const items = clusters.slice(0, 6).map((cluster) => ({
      cluster,
      displayLeftPct: Math.min(maxBound, Math.max(minBound, getPercent(cluster.centerSecond))),
    }));

    for (let i = 1; i < items.length; i++) {
      if (items[i].displayLeftPct - items[i - 1].displayLeftPct < minGapPct) {
        items[i].displayLeftPct = Math.min(maxBound, items[i - 1].displayLeftPct + minGapPct);
      }
    }
    for (let i = items.length - 2; i >= 0; i--) {
      if (items[i + 1].displayLeftPct - items[i].displayLeftPct < minGapPct) {
        items[i].displayLeftPct = Math.max(minBound, items[i + 1].displayLeftPct - minGapPct);
      }
    }
    return items;
  }, [clusters, duration]);

  // Detect cluster within ±4s of displaySecond for warm champagne highlight
  const coincidingCluster = useMemo(() => {
    if (privacyMode === 'private') return null;
    return (
      clusters.find(
        (c) =>
          Math.abs(displaySecond - c.centerSecond) <= 4 ||
          c.users.some((u) => Math.abs(displaySecond - u.currentSecond) <= 4)
      ) || null
    );
  }, [clusters, displaySecond, privacyMode]);

  const activeCluster = useMemo(() => {
    if (!activeClusterId) return null;
    return clusters.find((c) => c.id === activeClusterId) || null;
  }, [clusters, activeClusterId]);

  const computeSecondFromClientX = (clientX: number) => {
    if (!waveRef.current) return displaySecond;
    const rect = waveRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * duration);
  };

  const handleWavePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onSeekSecond) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const nextSec = computeSecondFromClientX(e.clientX);
    setIsScrubbing(true);
    setScrubSecond(nextSec);
  };

  const handleWavePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    setScrubSecond(computeSecondFromClientX(e.clientX));
  };

  const handleWavePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const finalSec = computeSecondFromClientX(e.clientX);
    setIsScrubbing(false);
    triggerHaptic(14);
    onSeekSecond?.(finalSec);
    setActiveClusterId(null);
    setWhisperUserId(null);
  };

  const handleClusterClick = (e: React.MouseEvent, cluster: TimelineCluster) => {
    e.stopPropagation();
    triggerHaptic(15);
    setActiveClusterId((prev) => (prev === cluster.id ? null : cluster.id));
  };

  const handleSyncWithUser = (user: LoungeUser) => {
    triggerHaptic(30);
    setSyncedUser(user);
    if (onStartCoListen) {
      onStartCoListen(user);
      setActiveClusterId(null);
      return;
    }
    if (onSeekSecond) {
      onSeekSecond(user.currentSecond);
    }
    onShowToast?.(`${user.name} ile ${formatTime(user.currentSecond)} saniyesine kilitlendin`);
  };

  const handleBreakSync = () => {
    triggerHaptic(15);
    setSyncedUser(null);
    onShowToast?.('Senkron dinleme sonlandırıldı.');
  };

  const handleWhisperCandidate = (user: LoungeUser, track: Song) => {
    triggerHaptic(20);
    onWhisperTrack?.(user, track, 'Bu şarkı bittiğinde şuna geçmelisin');
    setWhisperedNotice({ userId: user.id, songTitle: track.title });
    onShowToast?.(`${user.name} kullanıcısına "${track.title}" önerildi`);
    setTimeout(() => {
      setWhisperedNotice(null);
    }, 3500);
  };

  const progressRatio = Math.min(1, Math.max(0, displaySecond / duration));
  const progressPct = progressRatio * 100;

  return (
    <div
      ref={containerRef}
      onClick={() => {
        setActiveClusterId(null);
        setWhisperUserId(null);
      }}
      className={
        variant === 'card'
          ? 'rounded-[24px] ls-vinyl-glass p-4 sm:p-5 space-y-2.5 select-none relative'
          : 'select-none relative space-y-2'
      }
    >
      {/* Active Sync Lock Pill */}
      {syncedUser && (
        <div className="flex items-center justify-between px-3.5 py-1.5 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,243,226,196),0.12)] border border-[rgba(var(--m3-tonal-primary-rgb,243,226,196),0.26)] text-xs text-[#FFF6E5]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--m3-tonal-primary,#F3E2C4)] shrink-0" />
            <span className="font-medium truncate">
              {syncedUser.name} ile senkronize
            </span>
            <span className="text-xs tabular-nums opacity-75">
              {formatTime(syncedUser.currentSecond)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleBreakSync}
            className="text-xs font-semibold px-2 py-0.5 rounded-full hover:bg-white/10 transition cursor-pointer shrink-0 flex items-center gap-1"
          >
            <span>Ayır</span>
            <X className="w-3 h-3" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* 1. FLOATING CIRCULAR LISTENER PORTRAITS ABOVE WAVEFORM PEAKS (Yön 1 Signature) */}
      {positionedClusters.length > 0 && (
        <div className="relative h-10 sm:h-11 w-full">
          {positionedClusters.map(({ cluster, displayLeftPct }) => {
          const isClusterActive = activeClusterId === cluster.id;
          const isCoinciding = coincidingCluster?.id === cluster.id;
          const primaryUser = cluster.users[0];
          const extraCount = Math.max(0, cluster.users.length - 1);
          const isHighlighted = isClusterActive || isCoinciding;

          return (
            <button
              key={cluster.id}
              type="button"
              onClick={(e) => handleClusterClick(e, cluster)}
              className={`absolute bottom-0 -translate-x-1/2 z-20 cursor-pointer flex flex-col items-center gap-1 transition-transform duration-200 group/pin ${
                isHighlighted ? 'scale-110 z-30' : 'hover:scale-105'
              }`}
              style={{ left: `${displayLeftPct}%` }}
              title={`${cluster.users.map((u) => u.name).join(', ')} (${formatTime(cluster.centerSecond)})`}
              aria-label={`${primaryUser.name}${extraCount > 0 ? ` ve ${extraCount} kişi` : ''}, ${formatTime(cluster.centerSecond)}`}
            >
              <div className="relative">
                <div
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden transition-[box-shadow,opacity] duration-200 ${
                    isHighlighted
                      ? 'ring-2 ring-[var(--m3-tonal-primary,#F3E2C4)] shadow-[0_0_18px_rgba(var(--m3-tonal-primary-rgb,243,226,196),0.55)]'
                      : 'ring-1 ring-white/25 opacity-90 group-hover/pin:opacity-100 group-hover/pin:ring-white/55'
                  }`}
                >
                  {primaryUser.avatarUrl ? (
                    <img
                      src={primaryUser.avatarUrl}
                      alt={primaryUser.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-tr ${primaryUser.avatarGradient} flex items-center justify-center text-[10px] font-bold text-white`}
                    >
                      {primaryUser.avatarSeed}
                    </div>
                  )}
                </div>

                {extraCount > 0 && (
                  <span className="absolute -bottom-1 -right-1.5 px-1 py-0.5 rounded-full bg-[#151413]/95 border border-white/20 text-[9px] font-semibold leading-none text-white/90 tabular-nums shadow">
                    +{extraCount}
                  </span>
                )}
              </div>

              {/* Tiny luminous acoustic bead beneath highlighted portrait */}
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                  isHighlighted
                    ? 'opacity-100 bg-[var(--m3-tonal-primary,#F3E2C4)] shadow-[0_0_8px_rgba(var(--m3-tonal-primary-rgb,243,226,196),0.9)]'
                    : 'opacity-35 bg-white/60 group-hover/pin:opacity-80'
                }`}
              />
            </button>
          );
        })}
        </div>
      )}

      {/* 2. HIGH-DENSITY ACOUSTIC WAVEFORM SCRUBBER (GPU clip-path overlay, zero 68-bar diffing) */}
      <div
        ref={waveRef}
        tabIndex={0}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onPointerDown={handleWavePointerDown}
        onPointerMove={handleWavePointerMove}
        onPointerUp={handleWavePointerUp}
        onPointerCancel={() => setIsScrubbing(false)}
        onKeyDown={(e) => {
          if (!onSeekSecond) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeekSecond(Math.min(duration, displaySecond + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeekSecond(Math.max(0, displaySecond - 5));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onSeekSecond(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onSeekSecond(duration);
          }
        }}
        role="slider"
        aria-label="Akustik dalga formu zaman rayı"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={displaySecond}
        title="Şarkıda istediğin saniyeye atlamak için dokun, sürükle veya ok tuşlarını kullan"
        className="relative h-[54px] sm:h-[78px] w-full cursor-pointer touch-none group/wave rounded-lg"
      >
        {/* Base unlit waveform layer (static per track) */}
        <StaticWaveformBars bars={waveformBars} lit={false} />

        {/* Lit champagne waveform layer revealed smoothly via GPU clip-path */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{ clipPath: `inset(0 ${Math.max(0, 100 - progressPct)}% 0 0)` }}
        >
          <StaticWaveformBars bars={waveformBars} lit={true} />
        </div>

        {/* Razor-thin glowing vertical playhead needle + pearl center bead */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center justify-center z-20 will-change-[left]"
          style={{ left: `${progressPct}%` }}
        >
          <span
            className="w-[1.5px] h-full rounded-full opacity-90"
            style={{
              backgroundColor: 'var(--m3-tonal-primary, #F3E2C4)',
              boxShadow: '0 0 12px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.85)',
            }}
          />
          <span
            className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#FFF9EE] transition-transform group-hover/wave:scale-125"
            style={{
              boxShadow:
                '0 0 0 3px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.28), 0 0 16px rgba(var(--m3-tonal-primary-rgb, 243, 226, 196), 0.95)',
            }}
          />
        </div>
      </div>

      {/* 3. QUIET TIMESTAMPS DIRECTLY BENEATH THE WAVEFORM (01:42 ... / 04:05) */}
      <div className="flex items-center justify-between text-xs tabular-nums text-white/50 font-medium pt-0.5">
        <span className="text-white/75">{formatTime(displaySecond)}</span>
        <span className="text-white/45">/ {formatTime(duration)}</span>
      </div>

      {/* 4. SMOKED GLASS LISTENER POPOVER (Opens on clicking any floating portrait) */}
      {activeCluster && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative mt-2 rounded-[22px] p-4 space-y-3 ls-vinyl-glass shadow-[0_24px_60px_rgba(0,0,0,0.72)] max-w-full z-30"
        >
          {activeCluster.users.length > 1 && (
            <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08] text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Users className="w-3.5 h-3.5 text-white/55" strokeWidth={1.75} />
                <span>
                  <span className="tabular-nums">{formatTime(activeCluster.centerSecond)}</span> anında{' '}
                  {activeCluster.users.length} dinleyici
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveClusterId(null)}
                className="text-white/50 hover:text-white p-1 rounded-lg cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}

          <div className="divide-y divide-white/[0.07] max-h-72 overflow-y-auto no-scrollbar">
            {activeCluster.users.map((user) => {
              const userTimeFormatted = formatTime(user.currentSecond);
              const quoteNote =
                user.statusBubble || `${userTimeFormatted} bölümünde dinliyor`;

              return (
                <div key={user.id} className="py-3 first:pt-0.5 last:pb-0.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div
                      onClick={() => onSelectUser(user)}
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer group/u"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25">
                        {user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt={user.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div
                            className={`w-full h-full bg-gradient-to-tr ${user.avatarGradient} flex items-center justify-center text-xs font-bold text-white`}
                          >
                            {user.avatarSeed}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                        <span className="text-sm font-semibold text-white group-hover/u:opacity-80 transition">
                          {user.name}, {user.age}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white/[0.07] text-white/75 text-[11px] font-medium flex items-center gap-0.5 shrink-0 tabular-nums">
                          <Zap className="w-2.5 h-2.5 text-[var(--m3-tonal-primary,#F3E2C4)]" strokeWidth={2} />
                          <span>%{user.compatibilityScore || 94}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-white/45 tabular-nums">
                        {user.distanceKm} km
                      </span>
                      {activeCluster.users.length === 1 && (
                        <button
                          type="button"
                          onClick={() => setActiveClusterId(null)}
                          className="p-1 text-white/50 hover:text-white rounded-lg cursor-pointer"
                          aria-label="Kapat"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 text-white/45">
                      <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{user.city}</span>
                    </div>
                    <p className="text-xs italic text-white/80 leading-relaxed">
                      "{quoteNote}"
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleSyncWithUser(user)}
                      className="m3-tonal-cta py-2 px-3 rounded-full font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                      <span className="truncate tabular-nums">
                        {userTimeFormatted} Anına Katıl
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(20);
                        setActiveClusterId(null);
                        if (onDirectChat) {
                          onDirectChat(user);
                        } else {
                          onSelectUser(user);
                        }
                      }}
                      className="ls-vinyl-join-btn py-2 px-3 rounded-full font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Mesaj Gönder</span>
                    </button>
                  </div>

                  {onWhisperTrack && (
                    <div className="pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setWhisperUserId(whisperUserId === user.id ? null : user.id)
                        }
                        className="w-full py-1.5 px-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-white/60 hover:text-white transition cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <Headphones className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Sıradaki Şarkıyı Öner</span>
                        </div>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            whisperUserId === user.id ? 'rotate-180' : ''
                          }`}
                          strokeWidth={1.75}
                        />
                      </button>

                      {whisperUserId === user.id && (
                        <div className="mt-1.5 p-2 rounded-xl bg-black/40 border border-white/[0.08] space-y-1.5">
                          {whisperedNotice?.userId === user.id && (
                            <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span className="truncate">
                                "{whisperedNotice.songTitle}" önerildi
                              </span>
                            </div>
                          )}
                          {whisperSuggestions.map((cand) => (
                            <div
                              key={cand.id}
                              onClick={() => handleWhisperCandidate(user, cand)}
                              className="p-1.5 rounded-lg hover:bg-white/[0.08] flex items-center justify-between gap-2 cursor-pointer transition"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {cand.title}
                                </div>
                                <div className="text-xs text-white/50 truncate">
                                  {cand.artist}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-white font-medium text-xs shrink-0 flex items-center gap-1">
                                <span>Öner</span>
                                <Send className="w-2.5 h-2.5" strokeWidth={1.75} />
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
TimelineTrack.displayName = 'TimelineTrack';
