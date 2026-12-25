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
  Link2,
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
} from 'lucide-react';
import { Song, LoungeUser, PlatformType, PrivacyMode, ActiveCoListenSession } from '../types';
import { SAMPLE_SONGS, INITIAL_LOUNGE_USERS } from '../data/mockData';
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

interface VibeNote {
  id: string;
  userInitials: string;
  userName: string;
  avatarGradient: string;
  avatarUrl?: string;
  second: number;
  note: string;
  isMine?: boolean;
  userRef?: LoungeUser;
}

const VIBE_NOTES_STORAGE_KEY = 'lisphere_vibe_notes_by_song';

const formatTimeShort = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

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
            className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer accent-white focus:outline-none"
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

const REACTIONS_STORAGE_KEY = 'lisphere_song_reactions_v1';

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

function getBaselineReactionCounts(songId: string): ReactionCountMap {
  let hash = 0;
  for (let i = 0; i < songId.length; i++) {
    hash = (hash * 31 + songId.charCodeAt(i)) >>> 0;
  }
  return {
    fire: 14 + (hash % 24),
    guitar: 9 + ((hash >>> 4) % 18),
    heart: 22 + ((hash >>> 8) % 32),
    bolt: 8 + ((hash >>> 12) % 15),
  };
}

function readPersistedReactionTaps(songId: string): Partial<ReactionCountMap> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(REACTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const entry = parsed && typeof parsed === 'object' ? parsed[songId] : null;
    if (entry && typeof entry === 'object') return entry;
  } catch {
    // ignore storage errors
  }
  return {};
}

function persistReactionTap(songId: string, key: ReactionKey, nextTapCount: number) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(REACTIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const root = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    const songEntry = root[songId] && typeof root[songId] === 'object' ? root[songId] : {};
    root[songId] = { ...songEntry, [key]: nextTapCount };
    localStorage.setItem(REACTIONS_STORAGE_KEY, JSON.stringify(root));
  } catch {
    // ignore quota errors
  }
}

const QuietReactionStrip: React.FC<{ song: Song; senderName?: string }> = React.memo(
  ({ song, senderName = 'Dinleyici' }) => {
    const [tapsByKey, setTapsByKey] = useState<Partial<ReactionCountMap>>(() =>
      readPersistedReactionTaps(song.id)
    );
    const [activeBurstKey, setActiveBurstKey] = useState<ReactionKey | null>(null);
    const [bursts, setBursts] = useState<ReactionBurst[]>([]);
    const timersRef = useRef<number[]>([]);

    const baseline = useMemo(() => getBaselineReactionCounts(song.id), [song.id]);

    useEffect(() => {
      setTapsByKey(readPersistedReactionTaps(song.id));
      setActiveBurstKey(null);
      setBursts([]);
    }, [song.id]);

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
        if (event.songId !== song.id) return;
        const idx = REACTION_ITEMS.findIndex(
          (item) => item.emoji === event.emoji || (item.key === 'heart' && event.emoji === '💔')
        );
        const matched = idx >= 0 ? REACTION_ITEMS[idx] : REACTION_ITEMS[3];
        setTapsByKey((prev) => ({ ...prev, [matched.key]: (prev[matched.key] || 0) + 1 }));
        spawnBurst(matched.key, matched.emoji, event.second, idx >= 0 ? idx : 3);
      });
    }, [song.id, spawnBurst]);

    const handleTriggerReaction = (item: (typeof REACTION_ITEMS)[number], idx: number) => {
      triggerHaptic(14);
      const liveSec = Math.round(getPlaybackTime().currentTime);
      setTapsByKey((prev) => {
        const nextCount = (prev[item.key] || 0) + 1;
        persistReactionTap(song.id, item.key, nextCount);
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
        emoji: item.emoji,
        second: liveSec,
        senderName,
      });
    };

    return (
      <div aria-label="Canlı Frekans Tepkileri" className="relative inline-flex items-center gap-1.5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-full h-14 overflow-visible z-30"
        >
          {bursts.map((b) => (
            <div
              key={b.id}
              style={{ left: `${b.leftPct}%`, ['--drift-x' as string]: `${b.driftPx}px` }}
              className="animate-reaction-burst absolute bottom-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1E1D1A]/95 border border-white/15 text-xs text-white whitespace-nowrap shadow-lg"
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
          const count = baseline[item.key] + (tapsByKey[item.key] || 0);
          const hasTap = (tapsByKey[item.key] || 0) > 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTriggerReaction(item, idx)}
              aria-label={`${item.label} tepkisi gönder (${count})`}
              aria-pressed={hasTap}
              className={`m3e-tone-transition inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer active:scale-95 border ${
                hasTap || activeBurstKey === item.key
                  ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.36)] text-[#F6F5F1]'
                  : 'bg-white/[0.045] hover:bg-white/[0.09] border-white/[0.08] text-white/65 hover:text-white'
              }`}
            >
              {item.key === 'bolt' ? (
                <Zap className="w-3 h-3 text-[var(--m3-tonal-primary,#D8EE78)] fill-[var(--m3-tonal-primary,#D8EE78)] shrink-0" />
              ) : (
                <span className="text-xs leading-none">{item.emoji}</span>
              )}
              <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>
    );
  }
);
QuietReactionStrip.displayName = 'QuietReactionStrip';

const InlineNoteComposer: React.FC<{
  customNoteText: string;
  onChangeCustomNoteText: (val: string) => void;
  onSubmitNote: (e: React.FormEvent) => void;
}> = React.memo(({ customNoteText, onChangeCustomNoteText, onSubmitNote }) => {
  const { currentTime } = usePlaybackTime();
  const activeSec = Math.floor(currentTime);

  return (
    <form
      onSubmit={onSubmitNote}
      className="pt-3 mt-2 border-t border-white/[0.07] flex items-center gap-2"
    >
      <input
        type="text"
        value={customNoteText}
        onChange={(e) => onChangeCustomNoteText(e.target.value)}
        placeholder={`${formatTimeShort(activeSec)} anına bir not bırak...`}
        maxLength={100}
        className="flex-1 min-w-0 h-9 px-3 rounded-full bg-white/[0.04] border border-white/[0.09] focus:border-white/25 text-xs text-white placeholder:text-white/35 focus:outline-none transition"
      />
      <button
        type="submit"
        disabled={!customNoteText.trim()}
        className="w-9 h-9 rounded-full m3-tonal-cta flex items-center justify-center shrink-0 active:scale-95 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
        title="Anı bırak"
        aria-label="Anı bırak"
      >
        <Send className="w-3.5 h-3.5" strokeWidth={1.9} />
      </button>
    </form>
  );
});
InlineNoteComposer.displayName = 'InlineNoteComposer';

interface Props {
  currentSong: Song | null;
  mySecond?: number;
  users: LoungeUser[];
  activePlatform: PlatformType;
  privacyMode: PrivacyMode;
  onChangePrivacyMode: (mode: PrivacyMode) => void;
  onChangePlatform: (p: PlatformType) => void;
  onSelectUser: (user: LoungeUser) => void;
  onDirectChat?: (user: LoungeUser) => void;
  onSeekSecond: (sec: number) => void;
  onOpenSongPicker: () => void;
  onOpenYouTubeConnect?: () => void;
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
}

export const LiveLoungeTab: React.FC<Props> = React.memo(({
  currentSong,
  users,
  privacyMode,
  onSelectUser,
  onDirectChat,
  onSeekSecond,
  onOpenSongPicker,
  onOpenYouTubeConnect,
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
  nearbyFrequencyUsers,
  externalSyncSource = null,
  externalSyncState = null,
  audioOutputMode = 'external',
  onPullAudioToLisphere,
  onReleaseAudioToExternal,
  onReleaseExternalSync,
}) => {
  const isDesktop = useIsDesktop();
  const mobileMemoriesRef = useRef<HTMLElement>(null);

  // Memoize YouTube iframe URL ONLY by videoId so play/pause/seek NEVER reloads the iframe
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

  const [vibeNotesBySong, setVibeNotesBySong] = useState<Record<string, VibeNote[]>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = localStorage.getItem(VIBE_NOTES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const activeSongNotes: VibeNote[] = useMemo(() => {
    if (!currentSong?.id) return [];
    const raw = vibeNotesBySong[currentSong.id] || [];
    return raw.map((v) => {
      if (v.isMine || v.userRef) return v;
      const matched = users.find(
        (u) =>
          u.name.toLowerCase().includes(v.userName.toLowerCase()) ||
          v.userName.toLowerCase().includes(u.name.toLowerCase()) ||
          u.avatarSeed === v.userInitials
      );
      return matched ? { ...v, userRef: matched, avatarUrl: v.avatarUrl || matched.avatarUrl } : v;
    });
  }, [currentSong?.id, vibeNotesBySong, users]);

  const [customNoteText, setCustomNoteText] = useState('');
  const [showKlipMode, setShowKlipMode] = useState(false);
  const [isMobileMemoriesOpen, setIsMobileMemoriesOpen] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [swipeHint, setSwipeHint] = useState<'next' | 'prev' | null>(null);

  const displayUsers = useMemo(
    () =>
      privacyMode === 'friends_only'
        ? users.filter((u) => u.friendStatus === 'friends')
        : users,
    [privacyMode, users]
  );

  // Deduplicated pool of portrait-bearing listeners for Saniye Anıları & Aynı Frekansta
  const socialPool = useMemo(() => {
    const base =
      displayUsers.length > 0
        ? displayUsers
        : nearbyFrequencyUsers && nearbyFrequencyUsers.length > 0
        ? nearbyFrequencyUsers
        : INITIAL_LOUNGE_USERS;

    const seen = new Set<string>();
    const merged: LoungeUser[] = [];
    for (const u of [...base, ...INITIAL_LOUNGE_USERS]) {
      if (seen.has(u.id)) continue;
      seen.add(u.id);
      merged.push(u);
    }
    return merged;
  }, [displayUsers, nearbyFrequencyUsers]);

  // Editorial Saniye Anıları rows (combines user notes + live listener poetic timestamp notes)
  const editorialMemories = useMemo(() => {
    const rows: Array<{
      id: string;
      second: number;
      quote: string;
      userName: string;
      userRef?: LoungeUser;
    }> = [];

    for (const v of activeSongNotes.slice(0, 3)) {
      rows.push({
        id: v.id,
        second: v.second,
        quote: v.note,
        userName: v.userName,
        userRef: v.userRef,
      });
    }

    const needed = Math.max(0, 3 - rows.length);
    const safeDuration = Math.max(60, currentSong?.durationSeconds || 240);
    const fallbackSecs = [
      Math.round(safeDuration * 0.34),
      Math.round(safeDuration * 0.48),
      Math.round(safeDuration * 0.64),
    ];

    if (displayUsers.length > 0) {
      const seedListeners = displayUsers
        .filter((u) => Boolean(u.statusBubble) && !rows.some((r) => r.userRef?.id === u.id))
        .slice(0, needed);

      seedListeners.forEach((u, idx) => {
        const clampedSec = Math.min(safeDuration - 8, u.currentSecond || fallbackSecs[idx]);
        rows.push({
          id: `mem-${currentSong?.id || 'room'}-${u.id}`,
          second: clampedSec,
          quote: u.statusBubble || 'Bu geçiş her dinleyişte bambaşka hissettiriyor...',
          userName: u.name.split(' ')[0],
          userRef: u,
        });
      });
    } else if (needed > 0 && currentSong) {
      const markers = (currentSong.timelineMarkers || []).slice(0, needed);
      if (markers.length > 0) {
        markers.forEach((m, idx) => {
          const seedUser = socialPool[idx % Math.max(1, socialPool.length)];
          rows.push({
            id: `marker-${currentSong.id}-${idx}`,
            second: Math.min(safeDuration - 8, Math.max(5, m.second)),
            quote: `${m.label} — ${currentSong.title}`,
            userName: seedUser ? seedUser.name.split(' ')[0] : 'Dinleyici',
            userRef: seedUser,
          });
        });
      } else {
        const defaultQuotes = [
          `${currentSong.artist} girişinde atmosfer hemen yakalıyor...`,
          `Nakarat geçişi bu saatte ayrı hissettiriyor.`,
          `Son bölümdeki düzenleme kulaklıkta çok temiz.`,
        ];
        for (let idx = 0; idx < needed; idx++) {
          const seedUser = socialPool[idx % Math.max(1, socialPool.length)];
          rows.push({
            id: `track-mem-${currentSong.id}-${idx}`,
            second: fallbackSecs[idx],
            quote: defaultQuotes[idx % defaultQuotes.length],
            userName: seedUser ? seedUser.name.split(' ')[0] : 'Dinleyici',
            userRef: seedUser,
          });
        }
      }
    }

    return rows;
  }, [activeSongNotes, displayUsers, socialPool, currentSong]);

  // 4 clean rows for Desktop "Aynı Frekansta" list
  const sameFrequencyRows = useMemo(() => {
    return socialPool.slice(0, 4).map((u, idx) => {
      const roomSong =
        (displayUsers.some((du) => du.id === u.id) && currentSong) ||
        SAMPLE_SONGS[idx % SAMPLE_SONGS.length];
      return { user: u, roomSong };
    });
  }, [socialPool, displayUsers, currentSong]);

  const handleTimelineCoListen = useCallback(
    (u: LoungeUser) => {
      if (onStartCoListen && currentSong) {
        onStartCoListen(u, currentSong, u.currentSecond);
      }
    },
    [onStartCoListen, currentSong]
  );

  const handleSendCustomNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSong?.id) return;
    const trimmed = customNoteText.trim();
    if (!trimmed) return;

    triggerHaptic(20);
    const sec = Math.round(getPlaybackTime().currentTime);
    const newVibe: VibeNote = {
      id: `vibe-${Date.now()}`,
      userInitials: 'SN',
      userName: 'Sen',
      avatarGradient: 'from-zinc-700 to-zinc-900',
      second: sec,
      note: trimmed,
      isMine: true,
    };

    setVibeNotesBySong((prev) => {
      const existing = prev[currentSong.id] || [];
      const nextMap = { ...prev, [currentSong.id]: [newVibe, ...existing] };
      try {
        localStorage.setItem(VIBE_NOTES_STORAGE_KEY, JSON.stringify(nextMap));
      } catch {
        // ignore storage errors
      }
      return nextMap;
    });
    setCustomNoteText('');
    onShowToast?.(`Notun ${formatTimeShort(sec)} anına bırakıldı.`);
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

  // IDLE STATE — Olgun Kinetik M3E Sanctuary Welcome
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
            <h1 className="font-editorial text-3xl sm:text-5xl text-[#F6F5F1] leading-[1.08]">
              Sahnen Hazır
            </h1>
            <p className="text-sm text-[#ABA79E] leading-relaxed">
              Bir parça seçip dalgalı zaman rayına katıl; aynı saniyede aynı müziği hisseden dinleyicilerle sessizce buluş.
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
              <span>Şarkı Ara ve Başlat</span>
            </button>

            {onOpenYouTubeConnect && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(15);
                  onOpenYouTubeConnect();
                }}
                className="ls-vinyl-join-btn w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-full font-medium text-sm active:scale-[0.97] cursor-pointer flex items-center justify-center gap-2"
              >
                <Link2 className="w-4 h-4" strokeWidth={1.8} />
                <span>YouTube Music Bağla</span>
              </button>
            )}
          </div>
        </section>

        {/* Quiet Vinyl Sleeve Quick-Start Row */}
        <section aria-label="Hızlı Dinleme" className="space-y-3.5">
          <div className="text-xs uppercase tracking-[0.14em] text-[#ABA79E]/75 font-semibold text-center sm:text-left">
            Plaktan Hemen Başlat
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
                <div className="aspect-square rounded-[22px] overflow-hidden ring-1 ring-white/[0.10] group-hover:ring-white/30 bg-[#1E1D1A] shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition">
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
                  <div className="text-xs font-semibold text-[#F6F5F1]/90 group-hover:text-white truncate">
                    {track.title}
                  </div>
                  <div className="text-[11px] text-[#ABA79E] truncate">{track.artist}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const leadMemory = editorialMemories[0];
  const leadJoinUser = sameFrequencyRows[0];
  const leadNamesLabel = socialPool
    .slice(0, 2)
    .map((u) => u.name.split(' ')[0])
    .join(', ');
  const othersCount = Math.max(1, displayUsers.length - 1);
  const liveCount = Math.max(2, displayUsers.length + 1);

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

      {/* Active Co-Listen Bar (only shown during live co-listening) */}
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

      {/* =====================================================================
          MOBILE VIEW (< lg): OLGUN KİNETİK M3E SANCTUARY
         ===================================================================== */}
      {!isDesktop ? (
      <div className="flex flex-col items-center w-full">
        {/* 1. Unclipped 28px Squircle Album Cover */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            onOpenNowPlaying();
          }}
          className="relative w-[212px] h-[212px] sm:w-[244px] sm:h-[244px] rounded-[28px] overflow-hidden cursor-pointer active:scale-[0.98] transition-transform duration-200 ring-1 ring-white/[0.13] shadow-[0_28px_72px_-14px_rgba(0,0,0,0.88)] bg-[#1E1D1A] shrink-0"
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

        {/* 2. Roboto Flex Off-White Editorial Title + Artist + Calm Live Pill */}
        <div className="w-full text-center mt-4 px-2 space-y-1.5">
          <div onClick={onOpenNowPlaying} className="cursor-pointer">
            <h1 className="font-editorial text-[26px] sm:text-[30px] text-[#F6F5F1] leading-[1.1] truncate">
              {currentSong.title}
            </h1>
            <p className="text-[13.5px] text-[#ABA79E] mt-1 truncate">
              {currentSong.artist}
              {currentSong.album ? ` · ${currentSong.album}` : ''}
            </p>
          </div>

          {onOpenRoomListeners && (
            <div className="flex justify-center pt-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onOpenRoomListeners();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E1D1A]/85 border border-white/[0.09] hover:border-white/20 text-[11px] font-medium text-[#F6F5F1]/80 transition cursor-pointer active:scale-95"
              >
                <span className="m3e-tone-transition w-1.5 h-1.5 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] shadow-[0_0_8px_rgba(var(--m3-tonal-primary-rgb,216,238,120),0.85)]" />
                <span className="tabular-nums">{liveCount} canlı</span>
              </button>
            </div>
          )}
        </div>

        {/* 3. Signature M3E Sinusoidal Wavy Scrubber with Floating Listener Portraits */}
        <div className="w-full mt-2.5">
          <TimelineTrack
            song={currentSong}
            users={displayUsers}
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

        {/* 4. M3E Connected Media Control Button Group (2px inner seams + oversized Morph Play hero) */}
        <div
          role="group"
          aria-label="Medya oynatma kontrolleri"
          className="mt-3.5 w-full flex items-center justify-center gap-[3px]"
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic(14);
              onToggleFavorite?.(currentSong);
            }}
            className={`m3e-connected-btn m3e-tone-transition h-[50px] w-[48px] rounded-l-[24px] rounded-r-[8px] flex items-center justify-center cursor-pointer ${
              isFavorite ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
            }`}
            title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Heart className={`w-[18px] h-[18px] ${isFavorite ? 'fill-current' : ''}`} strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(14);
              onPrevSong?.();
            }}
            className="m3e-connected-btn h-[50px] w-[50px] rounded-[8px] flex items-center justify-center cursor-pointer"
            title="Önceki şarkı"
            aria-label="Önceki şarkı"
          >
            <SkipBack className="w-5 h-5 fill-current" strokeWidth={1.65} />
          </button>

          <div className="mx-1">
            <MorphPlayButton
              size="lg"
              isPlaying={isPlaying}
              isLoading={isAudioLoading}
              onClick={() => {
                triggerHaptic(20);
                onTogglePlay();
              }}
              className="!w-[76px] !h-[58px]"
              ariaLabel={isPlaying ? 'Şarkıyı duraklat' : 'Şarkıyı oynat'}
              title={isPlaying ? 'Duraklat' : 'Oynat'}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(14);
              onNextSong?.();
            }}
            className="m3e-connected-btn h-[50px] w-[50px] rounded-[8px] flex items-center justify-center cursor-pointer"
            title="Sonraki şarkı"
            aria-label="Sonraki şarkı"
          >
            <SkipForward className="w-5 h-5 fill-current" strokeWidth={1.65} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenSongPicker();
            }}
            className="m3e-connected-btn h-[50px] w-[48px] rounded-l-[8px] rounded-r-[24px] flex items-center justify-center cursor-pointer"
            title="Şarkı ara veya değiştir"
            aria-label="Şarkı ara"
          >
            <Search className="w-[18px] h-[18px]" strokeWidth={1.85} />
          </button>
        </div>

        {/* 5. Calm Tonal Grouped "Saniye Anıları" Card (28px M3E container) */}
        <section
          ref={mobileMemoriesRef}
          aria-label="Saniye Anıları"
          className="mt-4 w-full rounded-[28px] ls-vinyl-glass p-4 space-y-3 scroll-mb-36"
        >
          <div
            onClick={() => {
              triggerHaptic(10);
              setIsMobileMemoriesOpen((prev) => {
                const next = !prev;
                if (next) {
                  window.setTimeout(() => {
                    mobileMemoriesRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'nearest',
                    });
                  }, 120);
                }
                return next;
              });
            }}
            role="button"
            tabIndex={0}
            aria-expanded={isMobileMemoriesOpen}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsMobileMemoriesOpen((prev) => !prev);
              }
            }}
            className="cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-[14px] font-semibold text-[#F6F5F1] tracking-tight">
                  Saniye Anıları
                </h2>
                {leadMemory && (
                  <span className="m3e-tone-transition px-2 py-0.5 rounded-lg bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.15)] text-[var(--m3-tonal-primary,#D8EE78)] text-[11px] font-semibold tabular-nums">
                    {formatTimeShort(leadMemory.second)}
                  </span>
                )}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#ABA79E] transition-transform duration-200 ${
                  isMobileMemoriesOpen ? 'rotate-180' : ''
                }`}
              />
            </div>

            <p className="text-[13px] italic text-[#F6F5F1]/75 leading-relaxed line-clamp-2">
              "{leadMemory ? leadMemory.quote : 'Bu şarkı her çaldığında özel bir anı bırak...'}"
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onOpenRoomListeners?.();
              }}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left group"
            >
              <div className="flex items-center -space-x-2 shrink-0">
                {socialPool.slice(0, 3).map((u) => (
                  <div
                    key={`m1-${u.id}`}
                    className="w-6 h-6 rounded-full overflow-hidden ring-2 ring-[#1E1D1A] bg-[#272522]"
                  >
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.name}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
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
              </div>
              <span className="text-xs text-[#ABA79E] group-hover:text-white/85 truncate">
                {leadNamesLabel} ve {othersCount} kişi burada
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(16);
                if (leadJoinUser && onStartCoListen) {
                  onStartCoListen(
                    leadJoinUser.user,
                    leadJoinUser.roomSong,
                    leadJoinUser.user.currentSecond
                  );
                } else {
                  setIsMobileMemoriesOpen(true);
                }
              }}
              className="ls-vinyl-join-btn px-4 py-1.5 rounded-full text-xs font-medium shrink-0 cursor-pointer active:scale-95"
            >
              Katıl
            </button>
          </div>

          {/* Smooth CSS Grid Accordion: Expandable Memories Composer + Quiet Reactions + Klip + Radio */}
          <div className="ls-accordion-grid" data-open={isMobileMemoriesOpen ? 'true' : 'false'}>
            <div className="ls-accordion-inner">
              {isMobileMemoriesOpen && (
                <div className="pt-3 border-t border-white/[0.07] space-y-3">
                  {editorialMemories.slice(1).map((mem) => (
                    <button
                      key={mem.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        onSeekSecond(mem.second);
                      }}
                      className="w-full text-left flex items-baseline gap-2.5 text-xs hover:text-white transition cursor-pointer"
                    >
                      <span className="m3e-tone-transition tabular-nums text-[var(--m3-tonal-primary,#D8EE78)]/85 shrink-0 w-10">
                        {formatTimeShort(mem.second)}
                      </span>
                      <span className="text-[#F6F5F1]/75 line-clamp-2">"{mem.quote}"</span>
                    </button>
                  ))}

                  <InlineNoteComposer
                    customNoteText={customNoteText}
                    onChangeCustomNoteText={setCustomNoteText}
                    onSubmitNote={handleSendCustomNote}
                  />

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <QuietReactionStrip song={currentSong} />
                    <div className="flex items-center gap-2">
                      {currentSong.youtubeVideoId && (
                        <button
                          type="button"
                          onClick={() => setShowKlipMode((prev) => !prev)}
                          className="ls-vinyl-join-btn px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer flex items-center gap-1"
                        >
                          <Video className="w-3 h-3" />
                          <span>Klip</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleAutoRadio?.(!autoRadioEnabled)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                          autoRadioEnabled
                            ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
                            : 'bg-white/[0.04] text-white/50 border-white/[0.09]'
                        }`}
                      >
                        {autoRadioEnabled ? 'Radyo Açık' : 'Radyo Kapalı'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      ) : (
      /* =====================================================================
          DESKTOP VIEW (>= lg): OLGUN KİNETİK M3E STAGE + GROUPED TONAL PANEL
         ===================================================================== */
      <div className="grid grid-cols-12 gap-9 xl:gap-12 items-center flex-1">
        {/* LEFT / CENTER (8 cols): EXPRESSIVE BORDERLESS STAGE */}
        <section
          aria-label="Canlı Müzik Sahnesi"
          className="col-span-8 flex flex-col justify-center min-w-0 py-4"
        >
          {/* Top Row: Unclipped 28px Squircle Cover + Roboto Flex Title + M3E Connected Controls */}
          <div className="flex items-center gap-7 xl:gap-9">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onOpenNowPlaying();
              }}
              className="relative w-[206px] h-[206px] xl:w-[236px] xl:h-[236px] rounded-[28px] overflow-hidden shrink-0 cursor-pointer active:scale-[0.98] transition-transform duration-200 ring-1 ring-white/[0.13] shadow-[0_32px_80px_-14px_rgba(0,0,0,0.88)] bg-[#1E1D1A] group/cover"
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

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2.5">
                {onOpenRoomListeners && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      onOpenRoomListeners();
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1E1D1A]/85 border border-white/[0.09] hover:border-white/20 text-[11px] font-medium text-[#F6F5F1]/80 transition cursor-pointer"
                  >
                    <span className="m3e-tone-transition w-1.5 h-1.5 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)]" />
                    <span className="tabular-nums">{liveCount} kişi aynı sahnede</span>
                  </button>
                )}
              </div>

              <h1
                onClick={onOpenNowPlaying}
                className="font-editorial text-4xl xl:text-[50px] text-[#F6F5F1] leading-[1.06] line-clamp-2 cursor-pointer hover:opacity-90 transition"
              >
                {currentSong.title}
              </h1>

              <p className="text-base text-[#ABA79E] truncate">
                {currentSong.artist}
                {currentSong.album ? ` · ${currentSong.album}` : ''}
              </p>

              {/* M3E Connected Transport Group + Connected Secondary Actions */}
              <div className="pt-3 flex items-center gap-3 flex-wrap">
                <div role="group" aria-label="Ana oynatma kontrolleri" className="inline-flex items-center gap-[3px]">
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

                <div role="group" aria-label="Hızlı sahne araçları" className="inline-flex items-center gap-[3px]">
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
                      currentSong.youtubeVideoId || onOpenRoomListeners ? 'rounded-[8px]' : 'rounded-l-[8px] rounded-r-[22px]'
                    } flex items-center justify-center cursor-pointer ${
                      isFavorite ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
                    }`}
                    title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                  >
                    <Heart className={`w-[17px] h-[17px] ${isFavorite ? 'fill-current' : ''}`} strokeWidth={1.8} />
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
                      title="Odadaki tüm dinleyiciler"
                      aria-label="Odadaki tüm dinleyiciler"
                    >
                      <Users className="w-[17px] h-[17px]" strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Centerpiece: Full-Width M3E Sinusoidal Wavy Scrubber */}
          <div className="mt-9 xl:mt-11">
            <TimelineTrack
              song={currentSong}
              users={displayUsers}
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

          {/* Whisper-Quiet Footer Row: Minimal Reactions + Next Radio Status */}
          <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-4">
            <QuietReactionStrip song={currentSong} />

            <div className="flex items-center gap-3 text-xs text-[#ABA79E] min-w-0">
              {nextRadioSong && (
                <span className="truncate max-w-[200px]">
                  Sıradaki: <span className="text-[#F6F5F1]/85">{nextRadioSong.title}</span>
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

          {/* External Sync Handoff (only when connected to external Spotify/YTM/Android player) */}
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

        {/* RIGHT COLUMN (4 cols): SINGLE GROUPED TONAL CARD ("Saniye Anıları" + "Aynı Frekansta") */}
        <aside className="lg:col-span-4 min-w-0">
          <div className="rounded-[28px] ls-vinyl-glass p-6 space-y-6">
            {/* Section A: Saniye Anıları (Editorial Timestamp List) */}
            <section aria-label="Saniye Anıları" className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#F6F5F1] tracking-tight">
                  Saniye Anıları
                </h2>
                <span className="text-[11px] text-[#ABA79E] tabular-nums">
                  {editorialMemories.length} anı
                </span>
              </div>

              <div className="space-y-2.5">
                {editorialMemories.map((mem) => (
                  <button
                    key={mem.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(14);
                      onSeekSecond(mem.second);
                      onShowToast?.(`${formatTimeShort(mem.second)} anına sarıldı`);
                    }}
                    className="w-full text-left flex items-baseline gap-2.5 px-3 py-2 rounded-[14px] bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] group cursor-pointer transition-colors"
                  >
                    <span className="m3e-tone-transition text-xs tabular-nums font-semibold text-[var(--m3-tonal-primary,#D8EE78)]/85 group-hover:text-[var(--m3-tonal-primary,#D8EE78)] shrink-0 w-10">
                      {formatTimeShort(mem.second)}
                    </span>
                    <p className="text-[13px] text-[#F6F5F1]/80 group-hover:text-white leading-relaxed line-clamp-2 transition-colors">
                      "{mem.quote}"
                    </p>
                  </button>
                ))}
              </div>

              <InlineNoteComposer
                customNoteText={customNoteText}
                onChangeCustomNoteText={setCustomNoteText}
                onSubmitNote={handleSendCustomNote}
              />
            </section>

            {/* Section B: Aynı Frekansta (Clean 4-Row Listener List + Quiet Translucent Katıl Buttons) */}
            <section
              aria-label="Aynı Frekansta"
              className="pt-5 border-t border-white/[0.08] space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#F6F5F1] tracking-tight">
                  Aynı Frekansta
                </h2>
                {onOpenRoomListeners && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      onOpenRoomListeners();
                    }}
                    className="text-[11px] text-[#ABA79E] hover:text-white transition cursor-pointer tabular-nums"
                  >
                    {displayUsers.length > 0
                      ? `${displayUsers.length + 1} kişi odada`
                      : `${sameFrequencyRows.length} kişi yakın frekansta`}
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {sameFrequencyRows.map(({ user, roomSong }) => (
                  <div
                    key={`same-freq-${user.id}`}
                    className="flex items-center justify-between gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectUser(user)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 ring-1 ring-white/15 bg-[#272522]">
                        {user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt={user.name}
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
                      <span className="text-sm font-medium text-[#F6F5F1]/85 group-hover:text-white truncate transition">
                        {user.name.split(' ')[0]}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(16);
                        if (onStartCoListen) {
                          onStartCoListen(user, roomSong, user.currentSecond);
                        } else {
                          onSelectSong(roomSong);
                        }
                      }}
                      className="ls-vinyl-join-btn px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer active:scale-95"
                    >
                      Katıl
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </aside>
      </div>
      )}
    </div>
  );
});
LiveLoungeTab.displayName = 'LiveLoungeTab';
