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
  ChevronRight,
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
  variant?: 'embedded' | 'card';
  onSelectUser: (user: LoungeUser) => void;
  onDirectChat?: (user: LoungeUser) => void;
  onSeekSecond?: (sec: number) => void;
  onToggleFriend?: (user: LoungeUser) => void;
  onChangePrivacyMode?: (mode: PrivacyMode) => void;
  candidateSongs?: Song[];
  onWhisperTrack?: (user: LoungeUser, track: Song, note?: string) => void;
  onShowToast?: (msg: string) => void;
  onOpenRoomListeners?: () => void;
  onStartCoListen?: (user: LoungeUser) => void;
}

interface TimelineCluster {
  id: string;
  centerSecond: number;
  users: LoungeUser[];
}

export const TimelineTrack: React.FC<Props> = React.memo(({
  song,
  mySecond: propMySecond,
  users,
  privacyMode = 'public',
  variant = 'embedded',
  onSelectUser,
  onDirectChat,
  onSeekSecond,
  candidateSongs,
  onWhisperTrack,
  onShowToast,
  onOpenRoomListeners,
  onStartCoListen,
}) => {
  const { currentTime: storeTime } = usePlaybackTime();
  const mySecond = propMySecond ?? Math.floor(storeTime);
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeClusterId, setActiveClusterId] = useState<string | null>(null);
  const [syncedUser, setSyncedUser] = useState<LoungeUser | null>(null);
  const [whisperUserId, setWhisperUserId] = useState<string | null>(null);
  const [whisperedNotice, setWhisperedNotice] = useState<{ userId: string; songTitle: string } | null>(null);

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

  const duration = song.durationSeconds || 210;

  const formatTime = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const getPercent = (sec: number) => {
    return Math.min(100, Math.max(0, (sec / duration) * 100));
  };

  const visibleUsers = useMemo(() => {
    return privacyMode === 'friends_only'
      ? users.filter((u) => u.friendStatus === 'friends')
      : users;
  }, [privacyMode, users]);

  const whisperSuggestions = useMemo(() => {
    const pool = candidateSongs && candidateSongs.length > 0 ? candidateSongs : SAMPLE_SONGS;
    return pool.filter((s) => s.id !== song.id && s.title !== song.title).slice(0, 3);
  }, [candidateSongs, song]);

  // Proximity Clustering Algorithm (scales with track duration to stay legible on mobile)
  const thresholdSeconds = Math.max(14, Math.round(duration * 0.1));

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

  // Separate pin render percentages horizontally so adjacent avatars never collide at 390px width
  const positionedClusters = useMemo(() => {
    const minGapPct = 15;
    const minBound = 7;
    const maxBound = 93;
    const items = clusters.map((cluster) => ({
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

  // Signature "Live Pulse Echo": detect cluster or listener within ±3 seconds of mySecond
  const coincidingCluster = useMemo(() => {
    if (privacyMode === 'private') return null;
    return (
      clusters.find(
        (c) =>
          Math.abs(mySecond - c.centerSecond) <= 3 ||
          c.users.some((u) => Math.abs(mySecond - u.currentSecond) <= 3)
      ) || null
    );
  }, [clusters, mySecond, privacyMode]);

  const activeCluster = useMemo(() => {
    if (!activeClusterId) return null;
    return clusters.find((c) => c.id === activeClusterId) || null;
  }, [clusters, activeClusterId]);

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

  const echoLeadUser = coincidingCluster?.users[0] || null;
  const echoExtraCount = coincidingCluster ? Math.max(0, coincidingCluster.users.length - 1) : 0;
  const progressRatio = Math.min(1, Math.max(0, mySecond / Math.max(1, duration)));
  const isEmbedded = variant === 'embedded';

  return (
    <div
      ref={containerRef}
      onClick={() => {
        setActiveClusterId(null);
        setWhisperUserId(null);
      }}
      className={
        isEmbedded
          ? 'select-none relative space-y-2.5'
          : 'rounded-[24px] lh-glass-panel p-4 sm:p-5 space-y-3 select-none relative overflow-hidden'
      }
    >
      {/* Card-mode Header (omitted in embedded Hero Stage where top bar already frames the room) */}
      {!isEmbedded && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-semibold text-[#F6F6F8] text-xs sm:text-sm truncate tracking-tight">
              Şarkı Zaman Rayı
            </span>
            <div className="text-xs font-medium tabular-nums text-white/60 shrink-0">
              <span className="text-white font-semibold">{formatTime(mySecond)}</span>
              <span className="mx-1 opacity-50">/</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {onOpenRoomListeners && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic(12);
                onOpenRoomListeners();
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-white/90 hover:text-white transition cursor-pointer shrink-0"
              title="Odadaki tüm dinleyicileri gör"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="tabular-nums">
                {privacyMode === 'private'
                  ? 'Hayalet Mod · Liste'
                  : `${visibleUsers.length + 1} kişi · Liste`}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-white/55" strokeWidth={2} />
            </button>
          )}
        </div>
      )}

      {/* Active Sync Lock Banner */}
      {syncedUser && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-xs text-emerald-300">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="font-semibold truncate">
              {syncedUser.name} ile senkronize dinleniyor
            </span>
            <span className="text-xs tabular-nums opacity-80">
              {formatTime(syncedUser.currentSecond)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleBreakSync}
            className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 transition cursor-pointer shrink-0 flex items-center gap-1"
          >
            <span>Ayır</span>
            <X className="w-3 h-3" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* YÖN 3 SOCIAL TIMELINE: Teardrop Listener Portrait Pins ABOVE Warm Dual-Tone Rail */}
      <div className="relative pt-1 pb-0.5 px-1">
        {/* Floating Listener Portrait Pins Row ABOVE the rail */}
        <div className="relative h-11 w-full mb-1.5">
          {positionedClusters.length === 0 ? (
            <div className="h-full flex items-end pb-1">
              <span className="text-[11px] font-medium text-white/50">
                Bu şarkının zaman rayında ilk dinleyici sensin — dokunup istediğin saniyeye geç
              </span>
            </div>
          ) : (
            positionedClusters.map(({ cluster, displayLeftPct }) => {
              const isClusterActive = activeClusterId === cluster.id;
              const isCoinciding = coincidingCluster?.id === cluster.id;
              const isMultiUser = cluster.users.length > 1;
              const hasSynced = syncedUser && cluster.users.some((u) => u.id === syncedUser.id);
              const hasRealUser = cluster.users.some((u) => u.isRealUser);
              const previewAvatars = cluster.users.slice(0, 3);
              const extraCount = Math.max(0, cluster.users.length - previewAvatars.length);

              return (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={(e) => handleClusterClick(e, cluster)}
                  className={`absolute bottom-0 -translate-x-1/2 z-20 cursor-pointer transition-transform duration-200 flex flex-col items-center group/pin ${
                    isClusterActive ? 'scale-110 z-30' : 'hover:scale-105'
                  }`}
                  style={{ left: `${displayLeftPct}%` }}
                  title={`${cluster.users.map((u) => u.name).join(', ')} (${formatTime(cluster.centerSecond)})`}
                  aria-label={`${cluster.users.length} dinleyici, ${formatTime(cluster.centerSecond)}`}
                >
                  {/* Signature Live Pulse Echo Ring when within ±3s */}
                  {isCoinciding && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-1 rounded-full border border-emerald-400/90 animate-pulse-echo"
                    />
                  )}

                  {isMultiUser ? (
                    <div
                      className={`relative flex items-center -space-x-2.5 p-0.5 rounded-full backdrop-blur-md transition-all ${
                        isClusterActive
                          ? 'bg-white/25 ring-2 ring-white/80'
                          : isCoinciding || hasSynced || hasRealUser
                          ? 'bg-emerald-500/20 ring-1 ring-emerald-400/80'
                          : 'bg-black/40 ring-1 ring-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.55)]'
                      } shadow-[0_6px_16px_rgba(0,0,0,0.45)]`}
                    >
                      {previewAvatars.map((u) => (
                        <div
                          key={u.id}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden ring-[1.5px] ring-[#15161C] bg-[#1C1D24] shrink-0"
                        >
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt={u.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <div
                              className={`w-full h-full bg-gradient-to-tr ${u.avatarGradient} flex items-center justify-center text-[10px] font-bold text-white`}
                            >
                              {u.avatarSeed}
                            </div>
                          )}
                        </div>
                      ))}
                      {extraCount > 0 && (
                        <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#121318]/95 text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-[1.5px] ring-white/30">
                          +{extraCount}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.48)] transition-all ${
                        isClusterActive
                          ? 'ring-2 ring-white'
                          : isCoinciding || hasSynced || hasRealUser
                          ? 'ring-2 ring-emerald-400'
                          : 'ring-[1.5px] ring-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.75)]'
                      }`}
                    >
                      {cluster.users[0].avatarUrl ? (
                        <img
                          src={cluster.users[0].avatarUrl}
                          alt={cluster.users[0].name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div
                          className={`w-full h-full bg-gradient-to-tr ${cluster.users[0].avatarGradient} flex items-center justify-center text-white text-[10px] font-bold`}
                        >
                          {cluster.users[0].avatarSeed}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Teardrop Pin Pointer */}
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rotate-45 -mt-1 rounded-[1px] ${
                      isClusterActive
                        ? 'bg-white'
                        : isCoinciding || hasSynced || hasRealUser
                        ? 'bg-emerald-400'
                        : 'bg-[var(--m3-tonal-primary,#F3C48A)]/85'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        {/* Interactive Warm Gradient Seek Rail */}
        <div
          onClick={(e) => {
            if (!onSeekSecond) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const newSec = Math.round((clickX / rect.width) * duration);
            triggerHaptic(15);
            onSeekSecond(newSec);
            setActiveClusterId(null);
            setWhisperUserId(null);
          }}
          className="relative py-2.5 -my-2 cursor-pointer group/rail"
          title="Şarkıda istediğin saniyeye atlamak için dokun"
        >
          <div className="relative h-[6px] sm:h-[7px] group-hover/rail:h-2 w-full rounded-full bg-white/[0.15] transition-all duration-200">
            {/* Dual-Tone Atmospheric Progress Fill */}
            <div
              className="h-full w-full rounded-full origin-left will-change-transform lh-rail-gradient"
              style={{
                transform: `scaleX(${progressRatio})`,
              }}
            />

            {/* Sync Connector Line */}
            {syncedUser && (
              <div
                className="absolute top-1/2 -translate-y-1/2 h-1.5 pointer-events-none z-10 flex items-center"
                style={{
                  left: `${Math.min(getPercent(mySecond), getPercent(syncedUser.currentSecond))}%`,
                  width: `${Math.max(2, Math.abs(getPercent(mySecond) - getPercent(syncedUser.currentSecond)))}%`,
                }}
              >
                <div className="w-full h-1.5 rounded-full bg-emerald-400" />
              </div>
            )}

            {/* Subtle Vertical Tick Marks along the rail for listener clusters */}
            {positionedClusters.map(({ cluster, displayLeftPct }) => {
              const isCoinciding = coincidingCluster?.id === cluster.id;
              return (
                <span
                  key={`tick-${cluster.id}`}
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[2px] h-3 rounded-full z-10 ${
                    isCoinciding ? 'bg-emerald-300' : 'bg-white/45'
                  }`}
                  style={{ left: `${displayLeftPct}%` }}
                />
              );
            })}

            {/* Glowing Circular Playhead Thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 pointer-events-none"
              style={{ left: `${getPercent(mySecond)}%` }}
            >
              <div
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 border-white/90 transition-transform group-hover/rail:scale-110"
                style={{
                  backgroundColor: 'var(--m3-tonal-primary, #F3C48A)',
                  boxShadow:
                    '0 0 0 4px rgba(var(--m3-tonal-primary-rgb, 243, 196, 138), 0.28), 0 0 18px rgba(var(--m3-tonal-primary-rgb, 243, 196, 138), 0.72)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Clean Timestamps & Listener List Trigger Row Beneath the Rail */}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="tabular-nums font-medium text-white/70">
            <span className="text-white/95 font-semibold">{formatTime(mySecond)}</span>
            <span className="mx-1 text-white/40">/</span>
            <span>{formatTime(duration)}</span>
          </div>

          <div className="flex items-center gap-2.5">
            {isEmbedded && onOpenRoomListeners ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(12);
                  onOpenRoomListeners();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white transition cursor-pointer"
                title="Odadaki tüm dinleyicileri gör"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="tabular-nums">
                  {privacyMode === 'private'
                    ? 'Hayalet Mod'
                    : `${visibleUsers.length + 1} kişi rayda`}
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-white/50" strokeWidth={2} />
              </button>
            ) : (
              <span className="tabular-nums font-medium text-white/55">
                {formatTime(duration)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Signature Live Pulse Echo — Poetic single-line notice directly beneath the rail */}
      {coincidingCluster && echoLeadUser && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerHaptic(12);
            setActiveClusterId(coincidingCluster.id);
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-500/[0.10] hover:bg-emerald-500/[0.15] border border-emerald-400/20 text-left transition cursor-pointer"
        >
          <span className="flex items-center gap-2 text-xs text-white/90 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate font-medium">
              {echoExtraCount > 0
                ? `Şu an ${echoLeadUser.name.split(' ')[0]} ve ${echoExtraCount} kişiyle aynı saniyedesin`
                : `Şu an ${echoLeadUser.name.split(' ')[0]} ile aynı saniyedesin`}
            </span>
          </span>
          <span className="text-xs tabular-nums text-emerald-300 font-semibold shrink-0">
            {formatTime(mySecond)}
          </span>
        </button>
      )}

      {/* Selected Listener / Cluster Preview Drawer (Frosted Obsidian Glass, Hairline Dividers) */}
      {activeCluster && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative rounded-2xl p-3.5 sm:p-4 space-y-3 bg-[#13141A]/95 backdrop-blur-2xl border border-white/[0.13] shadow-[0_18px_42px_rgba(0,0,0,0.62)] max-w-full"
        >
          <div
            className="absolute -top-1.5 w-3 h-3 bg-[#13141A] border-t border-l border-white/[0.13] rotate-45 -translate-x-1/2 pointer-events-none"
            style={{ left: `${Math.min(90, Math.max(10, getPercent(activeCluster.centerSecond)))}%` }}
          />

          {activeCluster.users.length > 1 && (
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08] text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Users className="w-3.5 h-3.5 text-white/60" strokeWidth={1.75} />
                <span>
                  <span className="tabular-nums">{formatTime(activeCluster.centerSecond)}</span> saniyesinde{' '}
                  {activeCluster.users.length} dinleyici
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveClusterId(null)}
                className="text-white/60 hover:text-white p-1 rounded-lg cursor-pointer"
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
                <div
                  key={user.id}
                  className="py-3 first:pt-0.5 last:pb-0.5 space-y-2.5"
                >
                  {/* Top Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div
                      onClick={() => onSelectUser(user)}
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer group/u"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 ring-[1.5px] ring-emerald-400/80 ring-offset-2 ring-offset-[#13141A]">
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
                        <span className="text-sm font-bold text-white group-hover/u:opacity-80 transition">
                          {user.name}, {user.age}
                        </span>

                        {user.isRealUser && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold flex items-center gap-1 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>Canlı</span>
                          </span>
                        )}

                        <span className="m3-aura-metric px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold flex items-center gap-0.5 shrink-0">
                          <Zap className="w-2.5 h-2.5 text-emerald-300" strokeWidth={2} />
                          <span>%{user.compatibilityScore || 94}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-white/65 text-[11px] tabular-nums font-medium">
                        {user.distanceKm} km
                      </span>
                      {activeCluster.users.length === 1 && (
                        <button
                          type="button"
                          onClick={() => setActiveClusterId(null)}
                          className="p-1 text-white/55 hover:text-white rounded-lg cursor-pointer"
                          aria-label="Kapat"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Location & Quote */}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 text-white/55 font-medium">
                      <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{user.city}</span>
                    </div>
                    <p className="text-xs italic text-white/90 bg-white/[0.05] px-3 py-1.5 rounded-xl border border-white/[0.07]">
                      "{quoteNote}"
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleSyncWithUser(user)}
                      className="m3-tonal-cta py-2 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 shadow-sm"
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
                      className="py-2 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/[0.10] font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Mesaj Gönder</span>
                    </button>
                  </div>

                  {/* Whisper Next Track */}
                  {onWhisperTrack && (
                    <div className="pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setWhisperUserId(whisperUserId === user.id ? null : user.id)
                        }
                        className="w-full py-1.5 px-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-white/65 hover:text-white transition cursor-pointer"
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
                        <div className="mt-1.5 p-2 rounded-xl bg-black/35 border border-white/[0.08] space-y-1.5">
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
                                <div className="text-xs text-white/55 truncate">
                                  {cand.artist}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-white font-semibold text-xs shrink-0 flex items-center gap-1">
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
