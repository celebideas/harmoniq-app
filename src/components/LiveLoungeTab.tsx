import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  Search,
  Loader2,
  SkipBack,
  SkipForward,
  Send,
  Video,
  Disc3,
  RotateCcw,
  RotateCw,
  Headphones,
  X,
  Music,
  Heart,
  Users,
  Zap,
  ChevronDown,
  Radio,
  Share2,
  Sparkles,
  Trash2,
  Flame,
  ExternalLink,
  Compass,
  RefreshCw,
} from 'lucide-react';
import { CuratedFrequencyRoom } from '../services/curatedRoomsService';
import {
  Song,
  LoungeUser,
  PlatformType,
  PrivacyMode,
  ActiveCoListenSession,
  UserProfile,
} from '../types';
import { SAMPLE_SONGS } from '../data/mockData';
import { TimelineTrack } from './TimelineTrack';
import { ytController } from '../services/youtubePlayerController';
import { soundEngine } from '../services/soundEngine';
import { triggerHaptic } from '../services/themeService';
import {
  AudioOutputMode,
  ExternalPlaybackSource,
  ExternalPlaybackState,
  getExternalSourceShortName,
} from '../services/externalSyncService';
import { usePlaybackTime, getPlaybackTime } from '../services/playbackTimeStore';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { MorphPlayButton } from './MorphPlayButton';
import {
  realtimePresence,
  ReactionEmoji,
} from '../services/realtimePresenceService';
import {
  getCompanionPlatformLinks,
  getSongCanonicalKey,
} from '../services/canonicalTrackService';
import {
  MOMENT_MOOD_TAGS,
  MomentDrop,
  MomentMoodTag,
  DailyMomentDrop,
  getMomentDropsForSong,
  createMomentDrop,
  toggleMomentDropLike,
  deleteMomentDrop,
  getTodayDailyDrop,
  saveTodayDailyDrop,
  getDailyDropStreak,
} from '../services/momentDropsService';
import {
  mergeCloudAndLocalMomentDrops,
  publishCloudDailyDrop,
  publishCloudMomentDrop,
  removeCloudMomentDrop,
  subscribeCloudMomentDropsForTrack,
  toggleCloudMomentDropLike,
} from '../services/cloudMomentDropsService';
import { MomentAuraShareModal, MomentShareData } from './MomentAuraShareModal';

const formatTimeShort = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

const getMoodLabel = (tag: MomentMoodTag): string =>
  MOMENT_MOOD_TAGS.find((t) => t.id === tag)?.label || 'Gece';

interface KlipControlStripProps {
  currentSong: Song;
  isPlaying: boolean;
  isAudioLoading: boolean;
  onSeekSecond: (sec: number) => void;
  onTogglePlay: () => void;
  onCloseKlip: () => void;
}

const KlipControlStrip: React.FC<KlipControlStripProps> = React.memo(
  ({
    currentSong,
    isPlaying,
    isAudioLoading,
    onSeekSecond,
    onTogglePlay,
    onCloseKlip,
  }) => {
    const { currentTime } = usePlaybackTime();
    const totalDur = Math.max(1, Math.round(currentSong.durationSeconds || 240));
    const clampedSec = Math.min(totalDur, Math.max(0, Math.floor(currentTime)));
    const progressPct = Math.min(100, Math.max(0, (clampedSec / totalDur) * 100));

    const handleVideoSeek = (nextSec: number) => {
      const target = Math.min(totalDur, Math.max(0, Math.floor(nextSec)));
      soundEngine.primeSong(currentSong, target);
      onSeekSecond(target);
    };

    return (
      <div
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="mb-4 rounded-2xl p-3 ls-vinyl-glass space-y-2.5"
      >
        <div className="flex items-center gap-2.5">
          <input
            type="range"
            min={0}
            max={totalDur}
            step={1}
            value={clampedSec}
            onChange={(e) => handleVideoSeek(Number(e.target.value))}
            aria-label="Video ilerleme çubuğu"
            style={{
              background: `linear-gradient(to right, var(--m3-tonal-primary, #D8EE78) 0%, var(--m3-tonal-primary, #D8EE78) ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%, rgba(255,255,255,0.16) 100%)`,
            }}
            className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer accent-[var(--m3-tonal-primary,#D8EE78)] focus:outline-none"
          />
          <span className="text-xs tabular-nums font-medium text-white/65 shrink-0">
            {formatTimeShort(clampedSec)} / {formatTimeShort(totalDur)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                handleVideoSeek(clampedSec - 10);
              }}
              className="h-9 px-2.5 rounded-full ls-vinyl-join-btn text-xs font-medium active:scale-[0.96] cursor-pointer flex items-center gap-1"
              title="10 saniye geri sar"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span className="tabular-nums">-10 sn</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(18);
                onTogglePlay();
              }}
              className="m3-tonal-cta h-9 px-3.5 rounded-full shadow-sm text-xs font-semibold active:scale-[0.96] transition cursor-pointer flex items-center gap-1.5"
            >
              {isAudioLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" strokeWidth={1.85} />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" strokeWidth={1.85} />
              )}
              <span>{isPlaying ? 'Duraklat' : 'Oynat'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                handleVideoSeek(clampedSec + 10);
              }}
              className="h-9 px-2.5 rounded-full ls-vinyl-join-btn text-xs font-medium active:scale-[0.96] cursor-pointer flex items-center gap-1"
              title="10 saniye ileri sar"
            >
              <RotateCw className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span className="tabular-nums">+10 sn</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onCloseKlip();
            }}
            className="h-9 px-3 rounded-full ls-vinyl-join-btn text-xs font-medium active:scale-[0.96] cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <Headphones className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>Sese Dön</span>
          </button>
        </div>
      </div>
    );
  }
);
KlipControlStrip.displayName = 'KlipControlStrip';

const REACTIONS_STORAGE_KEY = 'lisphere_song_reactions_v2';

const REACTION_ITEMS: ReadonlyArray<{
  key: 'fire' | 'guitar' | 'heart' | 'bolt';
  emoji: ReactionEmoji;
  label: string;
}> = [
  { key: 'fire', emoji: '🔥', label: 'Zirve' },
  { key: 'guitar', emoji: '🎸', label: 'Solo' },
  { key: 'heart', emoji: '❤️', label: 'Duygu' },
  { key: 'bolt', emoji: '⚡', label: 'Frekans' },
];

type ReactionKey = (typeof REACTION_ITEMS)[number]['key'];
type ReactionCountMap = Record<ReactionKey, number>;

interface ReactionBurst {
  id: string;
  key: ReactionKey;
  emoji: ReactionEmoji;
  second: number;
  leftPct: number;
  driftPx: number;
}

function readPersistedReactionTaps(trackKey: string): Partial<ReactionCountMap> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(REACTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const entry = parsed && typeof parsed === 'object' ? parsed[trackKey] : null;
    if (entry && typeof entry === 'object') return entry;
  } catch {
    // ignore storage errors
  }
  return {};
}

function persistReactionTap(trackKey: string, key: ReactionKey, nextTapCount: number) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(REACTIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const root = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    const songEntry = root[trackKey] && typeof root[trackKey] === 'object' ? root[trackKey] : {};
    root[trackKey] = { ...songEntry, [key]: nextTapCount };
    localStorage.setItem(REACTIONS_STORAGE_KEY, JSON.stringify(root));
  } catch {
    // ignore quota errors
  }
}

const QuietReactionStrip: React.FC<{ song: Song; senderName?: string }> = React.memo(
  ({ song, senderName = 'Dinleyici' }) => {
    const trackKey = getSongCanonicalKey(song);
    const [tapsByKey, setTapsByKey] = useState<Partial<ReactionCountMap>>(() =>
      readPersistedReactionTaps(trackKey)
    );
    const [activeBurstKey, setActiveBurstKey] = useState<ReactionKey | null>(null);
    const [bursts, setBursts] = useState<ReactionBurst[]>([]);
    const timersRef = useRef<number[]>([]);

    useEffect(() => {
      setTapsByKey(readPersistedReactionTaps(trackKey));
      setActiveBurstKey(null);
      setBursts([]);
    }, [trackKey]);

    useEffect(() => {
      return () => {
        timersRef.current.forEach((t) => window.clearTimeout(t));
        timersRef.current = [];
      };
    }, []);

    const spawnBurst = useCallback(
      (key: ReactionKey, emoji: ReactionEmoji, second: number, keyIdx: number) => {
        const id = `burst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const baseLeft = 14 + keyIdx * 24;
        const driftPx = Math.round(Math.random() * 20 - 10);
        setBursts((prev) => [
          ...prev.slice(-4),
          { id, key, emoji, second, leftPct: Math.max(8, Math.min(90, baseLeft)), driftPx },
        ]);
        const timer = window.setTimeout(() => {
          setBursts((prev) => prev.filter((b) => b.id !== id));
        }, 1400);
        timersRef.current.push(timer);
      },
      []
    );

    useEffect(() => {
      return realtimePresence.subscribeReactions((event) => {
        if (event.trackKey ? event.trackKey !== trackKey : event.songId !== song.id) return;
        const idx = REACTION_ITEMS.findIndex(
          (item) => item.emoji === event.emoji || (item.key === 'heart' && event.emoji === '💔')
        );
        const matched = idx >= 0 ? REACTION_ITEMS[idx] : REACTION_ITEMS[3];
        setTapsByKey((prev) => ({ ...prev, [matched.key]: (prev[matched.key] || 0) + 1 }));
        spawnBurst(matched.key, matched.emoji, event.second, idx >= 0 ? idx : 3);
      });
    }, [song.id, trackKey, spawnBurst]);

    const handleTriggerReaction = (item: (typeof REACTION_ITEMS)[number], idx: number) => {
      triggerHaptic(14);
      const liveSec = Math.round(getPlaybackTime().currentTime);
      setTapsByKey((prev) => {
        const nextCount = (prev[item.key] || 0) + 1;
        persistReactionTap(trackKey, item.key, nextCount);
        return { ...prev, [item.key]: nextCount };
      });
      setActiveBurstKey(item.key);
      const clearKeyTimer = window.setTimeout(() => {
        setActiveBurstKey((cur) => (cur === item.key ? null : cur));
      }, 360);
      timersRef.current.push(clearKeyTimer);

      spawnBurst(item.key, item.emoji, liveSec, idx);
      realtimePresence.broadcastReaction({
        songId: song.id,
        trackKey,
        emoji: item.emoji,
        second: liveSec,
        senderName,
      });
    };

    return (
      <div aria-label="Canlı Saniye Tepkileri" className="relative inline-flex items-center gap-1.5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-full h-14 overflow-visible z-30"
        >
          {bursts.map((b) => (
            <div
              key={b.id}
              style={{ left: `${b.leftPct}%`, ['--drift-x' as string]: `${b.driftPx}px` }}
              className="animate-reaction-burst absolute bottom-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#121216]/95 border border-white/15 text-xs text-white whitespace-nowrap shadow-lg"
            >
              {b.key === 'bolt' ? (
                <Zap className="w-3 h-3 text-[var(--m3-tonal-primary,#D8EE78)] fill-[var(--m3-tonal-primary,#D8EE78)]" />
              ) : (
                <span>{b.emoji}</span>
              )}
              <span className="tabular-nums text-[10px] text-white/75">
                {formatTimeShort(b.second)}
              </span>
            </div>
          ))}
        </div>

        {REACTION_ITEMS.map((item, idx) => {
          const count = tapsByKey[item.key] || 0;
          const hasTap = count > 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTriggerReaction(item, idx)}
              aria-label={`${item.label} tepkisi gönder${count > 0 ? ` (${count})` : ''}`}
              aria-pressed={hasTap}
              className={`m3e-tone-transition inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer active:scale-95 border ${
                hasTap || activeBurstKey === item.key
                  ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.36)] text-[#FFFFFF]'
                  : 'bg-white/[0.045] hover:bg-white/[0.09] border-white/[0.08] text-white/65 hover:text-white'
              }`}
            >
              {item.key === 'bolt' ? (
                <Zap className="w-3 h-3 text-[var(--m3-tonal-primary,#D8EE78)] fill-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
              ) : (
                <span className="text-xs leading-none">{item.emoji}</span>
              )}
              {count > 0 && <span className="tabular-nums">{count}</span>}
            </button>
          );
        })}
      </div>
    );
  }
);
QuietReactionStrip.displayName = 'QuietReactionStrip';

const MomentDropComposer: React.FC<{
  noteText: string;
  selectedMood: MomentMoodTag;
  onChangeNoteText: (val: string) => void;
  onChangeMood: (mood: MomentMoodTag) => void;
  onSubmitDrop: (e: React.FormEvent) => void;
}> = React.memo(({ noteText, selectedMood, onChangeNoteText, onChangeMood, onSubmitDrop }) => {
  const { currentTime } = usePlaybackTime();
  const activeSec = Math.floor(currentTime);

  return (
    <form onSubmit={onSubmitDrop} className="space-y-2.5 pt-2.5 border-t border-white/[0.07]">
      {/* Compact Mood Chips */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {MOMENT_MOOD_TAGS.map((tag) => {
            const active = selectedMood === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onChangeMood(tag.id);
                }}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition cursor-pointer shrink-0 ${
                  active
                    ? 'm3-tonal-cta shadow-sm'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] text-[#9898A3] hover:text-[#FFFFFF] border border-white/[0.07]'
                }`}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
        <span className="m3e-tone-transition text-[11px] font-bold tabular-nums text-[var(--m3-tonal-primary,#D8EE78)] shrink-0">
          @{formatTimeShort(activeSec)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={noteText}
          onChange={(e) => onChangeNoteText(e.target.value)}
          placeholder={`${formatTimeShort(activeSec)} anına bir saniye izi bırak...`}
          maxLength={160}
          className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-[#08080A]/65 border border-white/[0.10] focus:border-[var(--m3-tonal-primary,#D8EE78)] text-xs text-white placeholder:text-white/40 focus:outline-none transition"
        />
        <button
          type="submit"
          disabled={!noteText.trim()}
          className="w-10 h-10 rounded-full m3-tonal-cta flex items-center justify-center shrink-0 active:scale-95 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-sm"
          title="Saniye izi bırak"
          aria-label="Saniye izi bırak"
        >
          <Send className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </form>
  );
});
MomentDropComposer.displayName = 'MomentDropComposer';

interface Props {
  currentSong: Song | null;
  mySecond?: number;
  users: LoungeUser[];
  userProfile?: UserProfile;
  cloudUid?: string | null;
  blockedUserIds?: string[];
  onOpenCuratedRooms?: () => void;
  activePlatform: PlatformType;
  privacyMode: PrivacyMode;
  onChangePrivacyMode: (mode: PrivacyMode) => void;
  onChangePlatform: (p: PlatformType) => void;
  onSelectUser: (user: LoungeUser) => void;
  onDirectChat?: (user: LoungeUser) => void;
  onSeekSecond: (sec: number) => void;
  onOpenSongPicker: () => void;
  onToggleFriend?: (user: LoungeUser) => void;
  onOpenNowPlaying: () => void;
  onOpenRoomListeners?: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSelectSong: (song: Song) => void;
  onNextSong?: () => void;
  onPrevSong?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: (song: Song) => void;
  onShowToast?: (msg: string) => void;
  allowExplicit?: boolean;
  autoRadioEnabled?: boolean;
  onToggleAutoRadio?: (val: boolean) => void;
  nextRadioSong?: Song | null;
  userCity?: string;
  onUpdateCity?: (city: string) => void;
  isAudioLoading?: boolean;
  candidateSongs?: Song[];
  onWhisperTrack?: (user: LoungeUser, track: Song, note?: string) => void;
  themeMode?: 'dark' | 'light';
  activeCoListen?: ActiveCoListenSession | null;
  onStartCoListen?: (user: LoungeUser, track?: Song, second?: number) => void;
  onSuggestCoListenSong?: () => void;
  onLeaveCoListen?: () => void;
  nearbyFrequencyUsers?: LoungeUser[];
  externalSyncSource?: ExternalPlaybackSource | null;
  externalSyncState?: ExternalPlaybackState | null;
  audioOutputMode?: AudioOutputMode;
  onPullAudioToLisphere?: () => void;
  onReleaseAudioToExternal?: () => void;
  onReleaseExternalSync?: () => void;
  onDailyDropSaved?: () => void;
  activeCuratedRoom?: CuratedFrequencyRoom | null;
  onSyncCuratedRoom?: () => void;
  onLeaveCuratedRoom?: () => void;
}

export const LiveLoungeTab: React.FC<Props> = React.memo(({
  currentSong,
  users,
  userProfile,
  cloudUid = null,
  blockedUserIds = [],
  onOpenCuratedRooms,
  privacyMode,
  onSelectUser,
  onDirectChat,
  onSeekSecond,
  onOpenSongPicker,
  onOpenNowPlaying,
  onOpenRoomListeners,
  isPlaying,
  onTogglePlay,
  onSelectSong,
  onNextSong,
  onPrevSong,
  isFavorite = false,
  onToggleFavorite,
  onShowToast,
  autoRadioEnabled = true,
  onToggleAutoRadio,
  nextRadioSong,
  isAudioLoading = false,
  candidateSongs,
  onWhisperTrack,
  activeCoListen = null,
  onStartCoListen,
  onSuggestCoListenSong,
  onLeaveCoListen,
  nearbyFrequencyUsers = [],
  externalSyncSource = null,
  externalSyncState = null,
  audioOutputMode = 'external',
  onPullAudioToLisphere,
  onReleaseAudioToExternal,
  onReleaseExternalSync,
  onDailyDropSaved,
  activeCuratedRoom = null,
  onSyncCuratedRoom,
  onLeaveCuratedRoom,
}) => {
  const isDesktop = useIsDesktop();
  const mobileMemoriesRef = useRef<HTMLElement>(null);

  const ytIframeSrc = useMemo(() => {
    if (!currentSong?.youtubeVideoId) return '';
    const origin =
      typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';
    const startSec = ytController.getPendingSeekSecond() ?? 0;
    const autoPlayFlag = ytController.getIsPlaying() ? '1' : '0';
    return `https://www.youtube.com/embed/${currentSong.youtubeVideoId}?autoplay=${autoPlayFlag}&start=${startSec}&enablejsapi=1&playsinline=1&origin=${origin}&widgetid=1`;
  }, [currentSong?.youtubeVideoId]);

  useEffect(() => {
    ytController.setActiveVideoId(currentSong?.youtubeVideoId || null);
  }, [currentSong?.youtubeVideoId]);

  const canonicalKey = useMemo(() => getSongCanonicalKey(currentSong), [currentSong]);

  // Real persisted Moment Drops for current canonical track (local cache + Firestore cloud merge)
  const [momentDrops, setMomentDrops] = useState<MomentDrop[]>(() =>
    getMomentDropsForSong(currentSong, blockedUserIds)
  );
  const [cloudDrops, setCloudDrops] = useState<MomentDrop[]>([]);
  const [customNoteText, setCustomNoteText] = useState('');
  const [selectedMood, setSelectedMood] = useState<MomentMoodTag>('gece');
  const [showKlipMode, setShowKlipMode] = useState(false);
  const [isMobileMemoriesOpen, setIsMobileMemoriesOpen] = useState(true);

  // "Bugünün Saniyesi" Daily Ritual State
  const [todayDailyDrop, setTodayDailyDrop] = useState<DailyMomentDrop | null>(() =>
    getTodayDailyDrop()
  );
  const [dailyStreak, setDailyStreak] = useState<number>(() => getDailyDropStreak());

  // 1-Click Shareable M3E Moment Story Card Modal State
  const [shareMomentPayload, setShareMomentPayload] = useState<MomentShareData | null>(null);

  useEffect(() => {
    setMomentDrops(getMomentDropsForSong(currentSong, blockedUserIds));
  }, [canonicalKey, currentSong, blockedUserIds]);

  useEffect(() => {
    setCloudDrops([]);
    if (!currentSong || !canonicalKey || !cloudUid) return;
    return subscribeCloudMomentDropsForTrack({
      trackKey: canonicalKey,
      myUid: cloudUid,
      onUpdate: setCloudDrops,
    });
  }, [canonicalKey, cloudUid, Boolean(currentSong)]);

  const visibleMomentDrops = useMemo(
    () =>
      mergeCloudAndLocalMomentDrops({
        cloudDrops,
        localDrops: momentDrops,
        myUid: cloudUid,
        blockedUserIds,
      }),
    [cloudDrops, momentDrops, cloudUid, blockedUserIds]
  );

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [swipeHint, setSwipeHint] = useState<'next' | 'prev' | null>(null);

  const authorName =
    userProfile?.youtubeAccount?.name || userProfile?.name || 'Sen';
  const authorHandle = userProfile?.youtubeAccount?.handle || '@lisphere';
  const authorInitials = useMemo(
    () =>
      authorName
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'SN',
    [authorName]
  );

  // Strictly genuine real-time listeners only (ZERO fake seed users!)
  const realStageUsers = useMemo(() => {
    const filtered = users.filter((u) => u.isRealUser);
    return privacyMode === 'friends_only'
      ? filtered.filter((u) => u.friendStatus === 'friends')
      : filtered;
  }, [privacyMode, users]);

  const realNearbyUsers = useMemo(() => {
    const seen = new Set(realStageUsers.map((u) => u.id));
    return nearbyFrequencyUsers
      .filter((u) => u.isRealUser && !seen.has(u.id))
      .slice(0, 4);
  }, [nearbyFrequencyUsers, realStageUsers]);

  const handleTimelineCoListen = useCallback(
    (u: LoungeUser) => {
      if (onStartCoListen && currentSong) {
        onStartCoListen(u, currentSong, u.currentSecond);
      }
    },
    [onStartCoListen, currentSong]
  );

  const handleSubmitMomentDrop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSong) return;
    const trimmed = customNoteText.trim();
    if (!trimmed) return;

    triggerHaptic(20);
    const sec = Math.round(getPlaybackTime().currentTime);
    const created = createMomentDrop({
      song: currentSong,
      second: sec,
      text: trimmed,
      moodTag: selectedMood,
      authorId: cloudUid || 'me',
      authorName,
      authorInitials,
      authorAvatarUrl: userProfile?.avatarUrl || undefined,
      authorGradient: userProfile?.avatarGradient || 'from-[#D8EE78] to-[#98B84E]',
    });
    if (!created) return;

    setMomentDrops(getMomentDropsForSong(currentSong, blockedUserIds));
    if (cloudUid) {
      void publishCloudMomentDrop(created, cloudUid);
    }
    setCustomNoteText('');
    onShowToast?.(`Saniye izin ${formatTimeShort(sec)} anına bırakıldı.`);
  };

  const handleToggleDropLike = (drop: MomentDrop) => {
    triggerHaptic(12);
    const nextLiked = !drop.likedByMe;
    const updated = toggleMomentDropLike(drop.trackKey, drop.id);
    setMomentDrops(updated);
    setCloudDrops((prev) =>
      prev.map((d) =>
        d.id === drop.id
          ? {
              ...d,
              likedByMe: nextLiked,
              likesCount: Math.max(0, d.likesCount + (nextLiked ? 1 : -1)),
            }
          : d
      )
    );
    void toggleCloudMomentDropLike(drop.id, nextLiked, cloudUid);
  };

  const handleDeleteDrop = (drop: MomentDrop) => {
    triggerHaptic(10);
    const updated = deleteMomentDrop(drop.trackKey, drop.id);
    setMomentDrops(updated);
    setCloudDrops((prev) => prev.filter((d) => d.id !== drop.id));
    void removeCloudMomentDrop(drop.id, cloudUid);
    onShowToast?.('Saniye izi kaldırıldı.');
  };

  const handleLockTodayDailyDrop = () => {
    if (!currentSong) return;
    triggerHaptic(22);
    const sec = Math.round(getPlaybackTime().currentTime);
    const note =
      customNoteText.trim() ||
      visibleMomentDrops[0]?.text ||
      `${currentSong.title} · tam ${formatTimeShort(sec)} anı.`;
    const saved = saveTodayDailyDrop({
      song: currentSong,
      second: sec,
      note,
      moodTag: selectedMood,
    });
    if (!saved) return;
    setTodayDailyDrop(saved);
    setDailyStreak(getDailyDropStreak());
    void publishCloudDailyDrop(saved, {
      uid: cloudUid,
      name: authorName,
      initials: authorInitials,
      avatarUrl: userProfile?.avatarUrl,
      gradient: userProfile?.avatarGradient,
    });
    onDailyDropSaved?.();
    onShowToast?.(`Bugünün Saniyesi sabitlendi (${formatTimeShort(sec)}).`);
  };

  const handleOpenCurrentMomentShare = (explicitDrop?: MomentDrop, isDaily = false) => {
    if (!currentSong) return;
    triggerHaptic(14);
    const sec = explicitDrop ? explicitDrop.second : Math.round(getPlaybackTime().currentTime);
    setShareMomentPayload({
      song: currentSong,
      second: sec,
      quote: explicitDrop?.text || customNoteText.trim() || visibleMomentDrops[0]?.text || '',
      moodLabel: getMoodLabel(explicitDrop?.moodTag || selectedMood),
      isDailyDrop: isDaily,
      authorName,
      authorHandle,
    });
  };

  const handleOpenDailyDropShare = () => {
    if (!todayDailyDrop) return;
    triggerHaptic(14);
    const songObj: Song = {
      id: todayDailyDrop.songId,
      title: todayDailyDrop.title,
      artist: todayDailyDrop.artist,
      album: todayDailyDrop.album || '',
      genre: 'Alternatif',
      rawMediaTitle: `${todayDailyDrop.artist} - ${todayDailyDrop.title}`,
      coverUrl: todayDailyDrop.coverUrl,
      coverGradient: todayDailyDrop.coverGradient,
      durationSeconds: todayDailyDrop.durationSeconds,
      bpm: 118,
      keyNote: 'Am',
      catalogNumber: 'DAILY-DROP',
      releaseYear: 2026,
      soundType: 'indie',
      timelineMarkers: [],
      lyrics: [],
    };
    setShareMomentPayload({
      song: songObj,
      second: todayDailyDrop.second,
      quote: todayDailyDrop.note,
      moodLabel: getMoodLabel(todayDailyDrop.moodTag),
      isDailyDrop: true,
      authorName,
      authorHandle,
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(deltaX) > 44 && Math.abs(deltaX) > Math.abs(deltaY) * 1.35) {
      if (deltaX < 0) {
        triggerHaptic(18);
        setSwipeHint('next');
        setTimeout(() => setSwipeHint(null), 650);
        onNextSong?.();
      } else {
        triggerHaptic(18);
        setSwipeHint('prev');
        setTimeout(() => setSwipeHint(null), 650);
        onPrevSong?.();
      }
    }
  };

  // IDLE STATE — Clean Welcome
  if (!currentSong) {
    return (
      <div className="flex-1 flex flex-col justify-center px-5 sm:px-8 lg:px-12 py-8 max-w-xl lg:max-w-[1160px] mx-auto w-full relative select-none space-y-10">
        <section
          aria-label="Sahnen Hazır"
          className="text-center flex flex-col items-center justify-center space-y-5 py-4"
        >
          <div className="w-20 h-20 rounded-[26px] ls-vinyl-glass flex items-center justify-center shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
            <Disc3
              className="m3e-tone-transition w-9 h-9"
              style={{ color: 'var(--m3-tonal-primary, #D8EE78)' }}
              strokeWidth={1.55}
            />
          </div>

          <div className="space-y-2.5 max-w-lg">
            <h1 className="font-editorial text-3xl sm:text-5xl text-[#FFFFFF] leading-[1.08]">
              Şarkıların Saniyelerinde Buluş
            </h1>
            <p className="text-sm text-[#9898A3] leading-relaxed">
              Bir parça seçip en vurucu saniyesine iz bırak, Bugünün Saniyesi’ni paylaş ya da küresel saatle akan canlı frekans odalarına katıl.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto pt-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(15);
                onOpenSongPicker();
              }}
              className="m3-tonal-cta w-full sm:w-auto min-h-[48px] px-7 py-2.5 rounded-full font-semibold text-sm active:scale-[0.97] transition cursor-pointer flex items-center justify-center gap-2 shadow-[0_10px_32px_rgba(var(--m3-tonal-primary-rgb,216,238,120),0.22)]"
            >
              <Search className="w-4 h-4" strokeWidth={2} />
              <span>Şarkı Ara ve İz Bırak</span>
            </button>

            {onOpenCuratedRooms && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(15);
                  onOpenCuratedRooms();
                }}
                className="ls-vinyl-join-btn w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-full font-medium text-sm active:scale-[0.97] cursor-pointer flex items-center justify-center gap-2"
              >
                <Radio className="w-4 h-4" strokeWidth={1.8} />
                <span>Canlı Frekans Odaları</span>
              </button>
            )}
          </div>
        </section>

        <section aria-label="Hızlı Başlat" className="space-y-3.5">
          <div className="text-xs uppercase tracking-[0.14em] text-[#9898A3]/75 font-semibold text-center sm:text-left">
            Hemen Bir Parça Aç
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
            {SAMPLE_SONGS.slice(0, 5).map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  triggerHaptic(16);
                  onSelectSong(track);
                }}
                className="group text-left space-y-2 cursor-pointer"
              >
                <div className="aspect-square rounded-[22px] overflow-hidden ring-1 ring-white/[0.10] group-hover:ring-white/30 bg-[#121216] shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition">
                  {track.coverUrl ? (
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className={`w-full h-full bg-gradient-to-tr ${track.coverGradient}`} />
                  )}
                </div>
                <div className="px-0.5 min-w-0">
                  <div className="text-xs font-semibold text-[#FFFFFF]/90 group-hover:text-white truncate">
                    {track.title}
                  </div>
                  <div className="text-[11px] text-[#9898A3] truncate">{track.artist}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const companionLinks = getCompanionPlatformLinks(currentSong);

  const renderMomentDropsList = () => (
    <div className="space-y-2">
      {visibleMomentDrops.length === 0 ? (
        <div className="rounded-2xl bg-white/[0.025] border border-dashed border-white/[0.10] p-3.5 text-center space-y-2.5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#FFFFFF]/85">
              Bu parçada henüz saniye izi yok.
            </p>
            <p className="text-[11px] text-[#9898A3] leading-relaxed">
              Tek dokunuşla bir başlangıç seç veya kendi notunu bırak:
            </p>
          </div>
          <div className="flex items-center justify-center flex-wrap gap-1.5">
            {(
              [
                { text: 'Tam burada gitar girişi yakaladı', mood: 'zirve' as MomentMoodTag },
                { text: 'Nakaratın en vurucu anı', mood: 'gece' as MomentMoodTag },
                { text: 'Gece yolunda harika akıyor', mood: 'yol' as MomentMoodTag },
              ] as const
            ).map((starter) => (
              <button
                key={starter.text}
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setSelectedMood(starter.mood);
                  setCustomNoteText(starter.text);
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border border-white/[0.09] hover:border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.35)] text-[11px] text-[#FFFFFF]/85 hover:text-[var(--m3-tonal-primary,#D8EE78)] transition cursor-pointer active:scale-95"
              >
                {starter.text}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2 max-h-[240px] overflow-y-auto no-scrollbar pr-0.5">
          {visibleMomentDrops.map((drop) => (
            <div
              key={drop.id}
              className="px-3 py-2.5 rounded-[16px] bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] transition-colors space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    onSeekSecond(drop.second);
                    onShowToast?.(`${formatTimeShort(drop.second)} anına sarıldı`);
                  }}
                  className="flex items-baseline gap-2 text-left min-w-0 flex-1 cursor-pointer group"
                >
                  <span className="m3e-tone-transition px-2 py-0.5 rounded-full text-[11px] tabular-nums font-bold bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.15)] text-[var(--m3-tonal-primary,#D8EE78)] shrink-0">
                    {formatTimeShort(drop.second)}
                  </span>
                  <p className="text-[12.5px] text-[#FFFFFF]/90 group-hover:text-white leading-snug break-words">
                    “{drop.text}”
                  </p>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pl-0.5 text-[11px] text-[#9898A3]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-[#FFFFFF]/75 truncate">
                    {drop.authorName}
                  </span>
                  <span>·</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white/[0.05] text-[10px]">
                    {getMoodLabel(drop.moodTag)}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleDropLike(drop)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full transition cursor-pointer ${
                      drop.likedByMe
                        ? 'text-[var(--m3-tonal-primary,#D8EE78)] bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)]'
                        : 'text-[#9898A3] hover:text-white hover:bg-white/[0.06]'
                    }`}
                    aria-label="İzi beğen"
                  >
                    <Heart className={`w-3 h-3 ${drop.likedByMe ? 'fill-current' : ''}`} />
                    {drop.likesCount > 0 && (
                      <span className="tabular-nums text-[10px] font-semibold">
                        {drop.likesCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenCurrentMomentShare(drop, false)}
                    className="p-1 rounded-full text-[#9898A3] hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
                    title="Bu izi 9:16 Story kartı olarak paylaş"
                    aria-label="İzi kart olarak paylaş"
                  >
                    <Share2 className="w-3 h-3" />
                  </button>

                  {drop.isMine && (
                    <button
                      type="button"
                      onClick={() => handleDeleteDrop(drop)}
                      className="p-1 rounded-full text-[#9898A3] hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title="İzi sil"
                      aria-label="İzi sil"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderDailyRitualBlock = (standalone = false) => (
    <section
      aria-label="Bugünün Saniyesi"
      className={
        standalone
          ? 'w-full rounded-[24px] ls-vinyl-glass p-4 space-y-2.5'
          : 'pt-4 border-t border-white/[0.08] space-y-2.5'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]" />
          <h2 className="text-[13px] font-semibold text-[#FFFFFF] tracking-tight">
            Bugünün Saniyesi
          </h2>
        </div>
        {dailyStreak > 0 && (
          <span className="m3e-tone-transition inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)]">
            <Flame className="w-3 h-3" />
            <span>{dailyStreak} gün seri</span>
          </span>
        )}
      </div>

      {todayDailyDrop ? (
        <div className="p-3 rounded-2xl bg-[#08080A]/55 border border-white/[0.07] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#FFFFFF] truncate">
                {todayDailyDrop.title}
              </div>
              <div className="text-[11px] text-[#9898A3] truncate">
                {todayDailyDrop.artist} ·{' '}
                <span className="tabular-nums text-[var(--m3-tonal-primary,#D8EE78)] font-semibold">
                  {formatTimeShort(todayDailyDrop.second)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleOpenDailyDropShare}
              className="m3-tonal-cta px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer shadow-sm"
            >
              <Share2 className="w-3 h-3" />
              <span>Paylaş</span>
            </button>
          </div>
          <p className="text-[11.5px] italic text-[#FFFFFF]/80 line-clamp-2">
            “{todayDailyDrop.note}”
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleLockTodayDailyDrop}
          className="w-full p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] flex items-center justify-between gap-2.5 text-left transition cursor-pointer group"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#FFFFFF]">
              Günün vurucu saniyesini sabitle
            </div>
            <div className="text-[11px] text-[#9898A3] truncate">
              {currentSong.title} · şu anki saniyeyi bugünün anı yap
            </div>
          </div>
          <span className="ls-vinyl-join-btn px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 group-hover:text-white">
            Sabitle
          </span>
        </button>
      )}
    </section>
  );

  const renderRealListenersBlock = () => {
    const combinedReal = [...realStageUsers, ...realNearbyUsers].slice(0, 4);
    return (
      <section
        aria-label="Canlı Dinleyiciler"
        className="pt-4 border-t border-white/[0.08] space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-[#FFFFFF] tracking-tight">
            Canlı Frekans
          </h2>
          {realStageUsers.length > 0 && onOpenRoomListeners && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenRoomListeners();
              }}
              className="text-[11px] text-[#9898A3] hover:text-white transition cursor-pointer tabular-nums"
            >
              {realStageUsers.length} gerçek dinleyici
            </button>
          )}
        </div>

        {combinedReal.length > 0 ? (
          <div className="space-y-2.5">
            {combinedReal.map((u) => (
              <div key={`real-${u.id}`} className="flex items-center justify-between gap-3 group">
                <button
                  type="button"
                  onClick={() => onSelectUser(u)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 ring-1 ring-emerald-400/50 bg-[#19191F]">
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.name}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-tr ${u.avatarGradient} flex items-center justify-center text-[11px] font-bold text-white`}
                      >
                        {u.avatarSeed}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#FFFFFF] truncate">
                      {u.name}
                    </div>
                    <div className="text-[11px] text-[#9898A3] truncate">
                      {u.currentSong?.title || 'Aktif'} ·{' '}
                      <span className="tabular-nums">{formatTimeShort(u.currentSecond)}</span>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(14);
                    if (onStartCoListen) {
                      onStartCoListen(u, u.currentSong || currentSong, u.currentSecond);
                    } else {
                      onSelectUser(u);
                    }
                  }}
                  className="ls-vinyl-join-btn px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  Katıl
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.025] border border-white/[0.06]">
            <p className="text-[11px] text-[#9898A3] leading-relaxed">
              Herkesle aynı saniyede buluşmak için 6 canlı kürasyon odasından birine gir.
            </p>
            {onOpenCuratedRooms && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(14);
                  onOpenCuratedRooms();
                }}
                className="ls-vinyl-join-btn px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3 h-3" />
                <span>Odalar</span>
              </button>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="flex-1 flex flex-col px-5 sm:px-6 lg:px-10 pt-2 sm:pt-4 lg:pt-8 pb-6 max-w-md lg:max-w-[1260px] mx-auto w-full relative select-none"
    >
      {/* Hidden/Mounted YouTube IFrame for uninterrupted playback */}
      {currentSong.youtubeVideoId && (
        <div
          className={
            showKlipMode
              ? 'mb-4 rounded-[24px] overflow-hidden border border-white/[0.12] aspect-video w-full max-w-2xl mx-auto bg-black relative z-20 block shadow-2xl'
              : 'fixed -bottom-48 -right-48 w-56 h-36 opacity-0 pointer-events-none z-[-10]'
          }
        >
          <iframe
            ref={(el) => {
              if (el) {
                el.setAttribute('playsinline', '1');
                el.setAttribute('webkit-playsinline', '1');
              }
              ytController.setIframe(el);
            }}
            src={ytIframeSrc}
            onLoad={() => ytController.sendListeningHandshake()}
            title="Lisphere YouTube Music Player"
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {showKlipMode && currentSong.youtubeVideoId && (
        <div className="max-w-2xl mx-auto w-full relative z-20">
          <KlipControlStrip
            currentSong={currentSong}
            isPlaying={isPlaying}
            isAudioLoading={isAudioLoading}
            onSeekSecond={onSeekSecond}
            onTogglePlay={onTogglePlay}
            onCloseKlip={() => setShowKlipMode(false)}
          />
        </div>
      )}

      {/* Swipe Visual Feedback */}
      {swipeHint && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="px-5 py-2.5 rounded-full ls-vinyl-glass text-white font-medium text-xs flex items-center gap-2">
            {swipeHint === 'next' ? (
              <>
                <span>Sonraki Şarkı</span>
                <SkipForward className="w-4 h-4" strokeWidth={1.75} />
              </>
            ) : (
              <>
                <SkipBack className="w-4 h-4" strokeWidth={1.75} />
                <span>Önceki Şarkı</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Active Co-Listen Bar */}
      {activeCoListen && (
        <div className="mb-4 px-4 py-2 rounded-full ls-vinyl-glass flex items-center justify-between gap-3 max-w-2xl mx-auto lg:mx-0 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <span className="m3e-tone-transition w-1.5 h-1.5 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] animate-pulse shrink-0" />
            <span className="text-xs font-medium text-white/90 truncate">
              {activeCoListen.partnerName} ile aynı saniyede dinliyorsun
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSuggestCoListenSong && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onSuggestCoListenSong();
                }}
                className="px-2.5 py-1 rounded-full ls-vinyl-join-btn text-[11px] font-medium cursor-pointer flex items-center gap-1"
              >
                <Music className="w-3 h-3" />
                <span>Öner</span>
              </button>
            )}
            {onLeaveCoListen && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onLeaveCoListen();
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-rose-500/20 hover:text-rose-200 text-[11px] text-white/60 cursor-pointer flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                <span>Ayrıl</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Curated Room Floating Studio Pill */}
      {activeCuratedRoom && !activeCoListen && (
        <div className="mb-4 px-3.5 py-1.5 rounded-full bg-white/[0.06] backdrop-blur-xl border border-white/[0.08] flex items-center justify-between gap-2 max-w-md lg:max-w-2xl mx-auto lg:mx-0 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0" />
            <span className="font-mono text-[11px] uppercase tracking-wider text-white/90 truncate">
              {activeCuratedRoom.title} · CANLI
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onSyncCuratedRoom && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onSyncCuratedRoom();
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10.5px] font-semibold text-white cursor-pointer flex items-center gap-1 transition"
                title="Küresel canlı saniyeye hizala"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Senkronla</span>
              </button>
            )}
            {onLeaveCuratedRoom && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onLeaveCuratedRoom();
                }}
                className="w-6 h-6 rounded-full bg-white/[0.05] hover:bg-rose-500/20 hover:text-rose-200 text-white/60 cursor-pointer flex items-center justify-center transition"
                aria-label="Odadan ayrıl"
                title="Odadan ayrıl"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MOBILE VIEW (< lg) — IMMERSIVE FULL-BLEED STUDIO STAGE + VINYL PEEK
         ===================================================================== */}
      {!isDesktop ? (
        <div className="flex flex-col items-center w-full">
          {/* Square Album Sleeve + Signature Spinning Black Vinyl Disc Peek */}
          <div className="relative flex items-center justify-center pr-11 sm:pr-12 mt-1">
            <div
              className="ls-vinyl-disc absolute top-1/2 -translate-y-1/2 right-0 w-[184px] h-[184px] sm:w-[208px] sm:h-[208px]"
              data-playing={isPlaying ? 'true' : 'false'}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onOpenNowPlaying();
              }}
              className="relative z-10 w-[204px] h-[204px] sm:w-[230px] sm:h-[230px] rounded-[22px] overflow-hidden cursor-pointer active:scale-[0.98] transition-transform duration-200 ring-1 ring-white/[0.14] shadow-[0_28px_72px_-12px_rgba(0,0,0,0.9)] bg-[#111116] shrink-0"
              title="Tam ekran oynatıcıyı aç"
              aria-label={`${currentSong.title} tam ekran oynatıcıyı aç`}
            >
              {currentSong.coverUrl ? (
                <img
                  src={currentSong.coverUrl}
                  alt={currentSong.album}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`} />
              )}
            </button>
          </div>

          {/* Vertical Studio Audio Waveform Directly Below Album Cover */}
          <div className="w-full mt-4">
            <TimelineTrack
              song={currentSong}
              users={realStageUsers}
              momentDrops={visibleMomentDrops}
              isPlaying={isPlaying}
              privacyMode={privacyMode}
              variant="waveform"
              onSelectUser={onSelectUser}
              onDirectChat={onDirectChat}
              onSeekSecond={onSeekSecond}
              candidateSongs={candidateSongs}
              onWhisperTrack={onWhisperTrack}
              onShowToast={onShowToast}
              onStartCoListen={onStartCoListen ? handleTimelineCoListen : undefined}
            />
          </div>

          {/* Editorial Song Title + Subtitle + Floating Saniye İzi Quote Pill */}
          <div className="w-full text-center mt-2.5 px-2 space-y-2">
            <div onClick={onOpenNowPlaying} className="cursor-pointer">
              <h1 className="font-editorial text-[26px] sm:text-[30px] text-white leading-[1.08] tracking-[-0.03em] truncate">
                {currentSong.title}
              </h1>
              <p className="text-[13.5px] text-[#9898A3] mt-1 truncate">
                {currentSong.artist}
                {activeCuratedRoom ? ` · ${activeCuratedRoom.title}` : currentSong.album ? ` · ${currentSong.album}` : ''}
              </p>
            </div>

            {/* Floating Frosted Saniye İzi Highlight Pill (When drops exist) */}
            {visibleMomentDrops.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const featuredDrop = visibleMomentDrops[0];
                  triggerHaptic(12);
                  onSeekSecond?.(featuredDrop.second);
                  setIsMobileMemoriesOpen(true);
                }}
                className="mx-auto max-w-full inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] backdrop-blur-xl border border-white/[0.10] text-xs text-white/90 transition cursor-pointer active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5 text-white/80 shrink-0" />
                <span className="font-mono text-[11px] text-white/75 shrink-0">
                  {formatTimeShort(visibleMomentDrops[0].second)}
                </span>
                <span className="truncate">· {visibleMomentDrops[0].text}</span>
              </button>
            )}

            {realStageUsers.length > 0 && onOpenRoomListeners && (
              <div className="flex items-center justify-center gap-2 pt-0.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onOpenRoomListeners();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/25 text-[11px] font-mono font-semibold text-emerald-300 transition cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>{realStageUsers.length} canlı</span>
                </button>
              </div>
            )}

            {!currentSong.youtubeVideoId && Boolean(currentSong.audioUrl) && !externalSyncSource && (
              <div className="pt-0.5 flex items-center justify-center flex-wrap gap-1.5 text-[11px] text-[#9898A3]">
                <span className="px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/20 text-amber-200 font-medium">
                  30 sn önizleme
                </span>
                <span>· Tam parça:</span>
                {companionLinks.slice(0, 2).map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white hover:underline font-semibold inline-flex items-center gap-0.5"
                  >
                    <span>{link.shortLabel}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Open Airy Pure-White Studio Media Controls */}
          <div
            role="group"
            aria-label="Medya oynatma kontrolleri"
            className="mt-4 w-full flex items-center justify-center gap-3.5 sm:gap-5"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic(14);
                onToggleFavorite?.(currentSong);
              }}
              className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition ${
                isFavorite
                  ? 'bg-white/15 text-rose-400'
                  : 'text-white/75 hover:text-white hover:bg-white/[0.08]'
              }`}
              aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            >
              <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(14);
                onPrevSong?.();
              }}
              className="w-11 h-11 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.08] cursor-pointer active:scale-90 transition"
              aria-label="Önceki şarkı"
            >
              <SkipBack className="w-[22px] h-[22px] fill-current" strokeWidth={1.65} />
            </button>

            <MorphPlayButton
              size="xl"
              isPlaying={isPlaying}
              isLoading={isAudioLoading}
              onClick={() => {
                triggerHaptic(20);
                onTogglePlay();
              }}
              ariaLabel={isPlaying ? 'Şarkıyı duraklat' : 'Şarkıyı oynat'}
              title={isPlaying ? 'Duraklat' : 'Oynat'}
            />

            <button
              type="button"
              onClick={() => {
                triggerHaptic(14);
                onNextSong?.();
              }}
              className="w-11 h-11 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.08] cursor-pointer active:scale-90 transition"
              aria-label="Sonraki şarkı"
            >
              <SkipForward className="w-[22px] h-[22px] fill-current" strokeWidth={1.65} />
            </button>

            <button
              type="button"
              onClick={() => handleOpenCurrentMomentShare(undefined, false)}
              className="w-11 h-11 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/[0.08] cursor-pointer active:scale-90 transition"
              title="An Kartı Paylaş"
              aria-label="An Kartı Paylaş"
            >
              <Share2 className="w-[19px] h-[19px]" strokeWidth={1.85} />
            </button>
          </div>

          {/* Always-Accessible Live Reactions + Klip Strip (Outside Accordion) */}
          <div className="mt-4 w-full flex items-center justify-center gap-2.5 flex-wrap px-1">
            <QuietReactionStrip song={currentSong} senderName={authorName} />
            {currentSong.youtubeVideoId && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setShowKlipMode((prev) => !prev);
                }}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer flex items-center gap-1.5 transition shrink-0 ${
                  showKlipMode
                    ? 'm3-tonal-cta'
                    : 'ls-vinyl-join-btn text-white'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>{showKlipMode ? 'Klip Açık' : 'Klip'}</span>
              </button>
            )}
          </div>

          {/* Mobile Saniye İzleri Card (Focused: List + Composer Only) */}
          <section
            ref={mobileMemoriesRef}
            aria-label="Saniye İzleri"
            className="mt-4 w-full rounded-[26px] ls-vinyl-glass p-4 space-y-3.5 scroll-mb-36"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setIsMobileMemoriesOpen((prev) => !prev);
              }}
              className="w-full flex items-center justify-between gap-2 cursor-pointer text-left"
              aria-expanded={isMobileMemoriesOpen}
            >
              <div className="flex items-center gap-2">
                <h2 className="text-[14px] font-semibold text-white tracking-tight">
                  Saniye İzleri
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.09] text-white text-[11px] font-mono font-semibold">
                  {visibleMomentDrops.length} iz
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#9898A3] transition-transform duration-200 ${
                  isMobileMemoriesOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="ls-accordion-grid" data-open={isMobileMemoriesOpen ? 'true' : 'false'}>
              <div className="ls-accordion-inner">
                {isMobileMemoriesOpen && (
                  <div className="space-y-3.5">
                    {renderMomentDropsList()}

                    <MomentDropComposer
                      noteText={customNoteText}
                      selectedMood={selectedMood}
                      onChangeNoteText={setCustomNoteText}
                      onChangeMood={setSelectedMood}
                      onSubmitDrop={handleSubmitMomentDrop}
                    />
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Standalone Bugünün Saniyesi Card */}
          <div className="mt-3 w-full">{renderDailyRitualBlock(true)}</div>

          {/* Quiet Companion Streaming Handoff Links */}
          <div className="mt-3 w-full flex items-center justify-center gap-1.5 flex-wrap pb-2">
            {companionLinks.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-[#9898A3] hover:text-white transition"
              >
                <span>{link.label}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      ) : (
        /* =====================================================================
            DESKTOP VIEW (>= lg): OBSIDIAN STUDIO STAGE + VINYL PEEK
           ===================================================================== */
        <div className="grid grid-cols-12 gap-9 xl:gap-12 items-start flex-1">
          {/* LEFT / CENTER (8 cols): EXPRESSIVE BORDERLESS STAGE */}
          <section
            aria-label="Canlı Müzik Sahnesi"
            className="col-span-8 flex flex-col justify-center min-w-0 py-4"
          >
            <div className="flex items-center gap-7 xl:gap-9">
              <div className="relative shrink-0 pr-10 xl:pr-12">
                <div
                  className="ls-vinyl-disc absolute top-1/2 -translate-y-1/2 right-0 w-[188px] h-[188px] xl:w-[216px] xl:h-[216px]"
                  data-playing={isPlaying ? 'true' : 'false'}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    onOpenNowPlaying();
                  }}
                  className="relative z-10 w-[206px] h-[206px] xl:w-[236px] xl:h-[236px] rounded-[24px] overflow-hidden shrink-0 cursor-pointer active:scale-[0.98] transition-transform duration-200 ring-1 ring-white/[0.14] shadow-[0_32px_80px_-14px_rgba(0,0,0,0.9)] bg-[#111116] group/cover"
                  title="Tam ekran oynatıcıyı aç"
                  aria-label={`${currentSong.title} tam ekran oynatıcıyı aç`}
                >
                  {currentSong.coverUrl ? (
                    <img
                      src={currentSong.coverUrl}
                      alt={currentSong.album}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-full h-full object-cover group-hover/cover:scale-[1.03] transition-transform duration-500"
                    />
                  ) : (
                    <div className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`} />
                  )}
                </button>
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                {/* Honest Status Pill + Share Card CTA */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.06] text-[11px] font-mono text-white/85">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>
                      {realStageUsers.length > 0
                        ? `${realStageUsers.length} kişi canlı · ${visibleMomentDrops.length} iz`
                        : `${visibleMomentDrops.length} saniye izi`}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={() => handleOpenCurrentMomentShare(undefined, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.13] text-[11px] font-semibold text-white transition cursor-pointer active:scale-95"
                  >
                    <Share2 className="w-3 h-3 text-white/80" />
                    <span>An Kartı Paylaş</span>
                  </button>
                </div>

                <h1
                  onClick={onOpenNowPlaying}
                  className="font-editorial text-4xl xl:text-[50px] text-[#FFFFFF] leading-[1.06] line-clamp-2 cursor-pointer hover:opacity-90 transition"
                >
                  {currentSong.title}
                </h1>

                <p className="text-base text-[#9898A3] truncate">
                  {currentSong.artist}
                  {currentSong.album ? ` · ${currentSong.album}` : ''}
                </p>

                {!currentSong.youtubeVideoId && Boolean(currentSong.audioUrl) && !externalSyncSource && (
                  <div className="pt-1 flex items-center flex-wrap gap-2 text-xs text-[#9898A3]">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/25 text-amber-200 font-medium">
                      30 sn önizleme
                    </span>
                    <span>· Tam parça için aç:</span>
                    {companionLinks.slice(0, 2).map((link) => (
                      <a
                        key={link.id}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--m3-tonal-primary,#D8EE78)] hover:underline font-semibold inline-flex items-center gap-1"
                      >
                        <span>{link.shortLabel}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}

                {/* M3E Connected Transport Group + Connected Secondary Actions */}
                <div className="pt-3 flex items-center gap-3 flex-wrap">
                  <div
                    role="group"
                    aria-label="Ana oynatma kontrolleri"
                    className="inline-flex items-center gap-[3px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        onPrevSong?.();
                      }}
                      className="m3e-connected-btn h-12 w-11 rounded-l-[24px] rounded-r-[8px] flex items-center justify-center cursor-pointer"
                      title="Önceki şarkı"
                      aria-label="Önceki şarkı"
                    >
                      <SkipBack className="w-[18px] h-[18px] fill-current" strokeWidth={1.65} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(18);
                        onTogglePlay();
                      }}
                      className={`m3-tonal-cta h-12 px-7 font-semibold text-sm flex items-center gap-2 shadow-[0_10px_30px_rgba(var(--m3-tonal-primary-rgb,216,238,120),0.24)] active:scale-95 cursor-pointer ${
                        isPlaying ? 'rounded-[16px]' : 'rounded-full'
                      }`}
                      aria-label={isPlaying ? 'Şarkıyı duraklat' : 'Şarkıyı oynat'}
                    >
                      {isAudioLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                      ) : isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" strokeWidth={2} />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" strokeWidth={2} />
                      )}
                      <span>{isPlaying ? 'Duraklat' : 'Oynat'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        onNextSong?.();
                      }}
                      className="m3e-connected-btn h-12 w-11 rounded-l-[8px] rounded-r-[24px] flex items-center justify-center cursor-pointer"
                      title="Sonraki şarkı"
                      aria-label="Sonraki şarkı"
                    >
                      <SkipForward className="w-[18px] h-[18px] fill-current" strokeWidth={1.65} />
                    </button>
                  </div>

                  <div
                    role="group"
                    aria-label="Hızlı sahne araçları"
                    className="inline-flex items-center gap-[3px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        onOpenSongPicker();
                      }}
                      className="m3e-connected-btn h-11 w-11 rounded-l-[22px] rounded-r-[8px] flex items-center justify-center cursor-pointer"
                      title="Şarkı ara veya değiştir"
                      aria-label="Şarkı ara veya değiştir"
                    >
                      <Search className="w-[17px] h-[17px]" strokeWidth={1.8} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        onToggleFavorite?.(currentSong);
                      }}
                      className={`m3e-connected-btn m3e-tone-transition h-11 w-11 ${
                        currentSong.youtubeVideoId || onOpenRoomListeners
                          ? 'rounded-[8px]'
                          : 'rounded-l-[8px] rounded-r-[22px]'
                      } flex items-center justify-center cursor-pointer ${
                        isFavorite ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
                      }`}
                      title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                      aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    >
                      <Heart
                        className={`w-[17px] h-[17px] ${isFavorite ? 'fill-current' : ''}`}
                        strokeWidth={1.8}
                      />
                    </button>

                    {currentSong.youtubeVideoId && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          setShowKlipMode((prev) => !prev);
                        }}
                        className={`m3e-connected-btn m3e-tone-transition h-11 w-11 ${
                          onOpenRoomListeners ? 'rounded-[8px]' : 'rounded-l-[8px] rounded-r-[22px]'
                        } flex items-center justify-center cursor-pointer ${
                          showKlipMode ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
                        }`}
                        title={showKlipMode ? 'Klip görünümünü kapat' : 'Video klip görünümü'}
                        aria-label="Video klip görünümü"
                      >
                        <Video className="w-[17px] h-[17px]" strokeWidth={1.8} />
                      </button>
                    )}

                    {onOpenRoomListeners && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          onOpenRoomListeners();
                        }}
                        className="m3e-connected-btn h-11 w-11 rounded-l-[8px] rounded-r-[22px] flex items-center justify-center cursor-pointer"
                        title="Odadaki canlı dinleyiciler"
                        aria-label="Odadaki canlı dinleyiciler"
                      >
                        <Users className="w-[17px] h-[17px]" strokeWidth={1.8} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Centerpiece: Full-Width M3E Sinusoidal Wavy Scrubber with Clickable Moment Drop Pins */}
            <div className="mt-9 xl:mt-11">
              <TimelineTrack
                song={currentSong}
                users={realStageUsers}
                momentDrops={visibleMomentDrops}
                isPlaying={isPlaying}
                privacyMode={privacyMode}
                variant="waveform"
                onSelectUser={onSelectUser}
                onDirectChat={onDirectChat}
                onSeekSecond={onSeekSecond}
                candidateSongs={candidateSongs}
                onWhisperTrack={onWhisperTrack}
                onShowToast={onShowToast}
                onStartCoListen={onStartCoListen ? handleTimelineCoListen : undefined}
              />
            </div>

            {/* Footer Row: Quiet Reactions + Companion Streaming Handoff + Auto Radio */}
            <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <QuietReactionStrip song={currentSong} senderName={authorName} />
                <div className="hidden xl:flex items-center gap-1.5">
                  {companionLinks.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.035] hover:bg-white/[0.09] border border-white/[0.07] text-[11px] font-medium text-[#9898A3] hover:text-[#FFFFFF] transition"
                    >
                      <span>{link.shortLabel}</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-65" />
                    </a>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-[#9898A3] min-w-0">
                {nextRadioSong && (
                  <span className="truncate max-w-[190px]">
                    Sıradaki: <span className="text-[#FFFFFF]/85">{nextRadioSong.title}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onToggleAutoRadio?.(!autoRadioEnabled)}
                  className={`m3e-tone-transition inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border cursor-pointer shrink-0 ${
                    autoRadioEnabled
                      ? 'bg-white/[0.05] text-[var(--m3-tonal-primary,#D8EE78)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.28)]'
                      : 'bg-white/[0.03] text-white/45 border-white/[0.08]'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  <span>{autoRadioEnabled ? 'Radyo Açık' : 'Radyo Kapalı'}</span>
                </button>
              </div>
            </div>

            {/* External Sync Handoff (only when connected to external player) */}
            {(externalSyncState || externalSyncSource) && (() => {
              const source = externalSyncState?.source || externalSyncSource;
              const sourceName = getExternalSourceShortName(source);
              const isExternalOutput = audioOutputMode === 'external';

              return (
                <div className="mt-4 px-4 py-2.5 rounded-full ls-vinyl-glass flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <span className="text-xs font-medium text-white/80 truncate">
                      {isExternalOutput
                        ? `${sourceName} üzerinden dinleniyor`
                        : `Lisphere üzerinden dinleniyor (${sourceName} senkron)`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isExternalOutput ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          onPullAudioToLisphere?.();
                        }}
                        className="m3-tonal-cta px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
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
                        className="ls-vinyl-join-btn px-3 py-1 rounded-full text-xs font-medium cursor-pointer"
                      >
                        Sesi Geri Bırak
                      </button>
                    )}
                    {onReleaseExternalSync && (
                      <button
                        type="button"
                        onClick={onReleaseExternalSync}
                        className="p-1 text-white/45 hover:text-white cursor-pointer"
                        aria-label="Harici senkronu kapat"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>

          {/* RIGHT COLUMN (4 cols): SANİYE İZLERİ + BUGÜNÜN SANİYESİ + CANLI FREKANS */}
          <aside className="lg:col-span-4 min-w-0">
            <div className="rounded-[28px] ls-vinyl-glass p-5 xl:p-6 space-y-5">
              {/* Section A: Saniye İzleri (Async Moment Drops Core) */}
              <section aria-label="Saniye İzleri" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#FFFFFF] tracking-tight">
                    Saniye İzleri
                  </h2>
                  <span className="text-[11px] text-[#9898A3] tabular-nums">
                    {visibleMomentDrops.length} anı
                  </span>
                </div>

                {renderMomentDropsList()}

                <MomentDropComposer
                  noteText={customNoteText}
                  selectedMood={selectedMood}
                  onChangeNoteText={setCustomNoteText}
                  onChangeMood={setSelectedMood}
                  onSubmitDrop={handleSubmitMomentDrop}
                />
              </section>

              {/* Section B: Bugünün Saniyesi (Daily Ritual) */}
              {renderDailyRitualBlock()}

              {/* Section C: Honest Live Frequency / Real Users */}
              {renderRealListenersBlock()}
            </div>
          </aside>
        </div>
      )}

      {/* 1-Click Shareable M3E 9:16 Moment Story Card Modal */}
      <MomentAuraShareModal
        isOpen={Boolean(shareMomentPayload)}
        mode="moment"
        momentData={shareMomentPayload || undefined}
        onClose={() => setShareMomentPayload(null)}
        onShowToast={onShowToast}
      />
    </div>
  );
});
LiveLoungeTab.displayName = 'LiveLoungeTab';
