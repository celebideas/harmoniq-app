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
  Radio,
  Zap,
  ChevronRight,
  ChevronDown,
  Users,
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
import { MorphPlayButton } from './MorphPlayButton';
import { LiveMiniEqualizer } from './LiveMiniEqualizer';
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

const VIBE_NOTES_STORAGE_KEY = 'listenhub_vibe_notes_by_song';

const formatTimeShort = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

interface CuratedFrequencyRoom {
  id: string;
  title: string;
  listenersLabel: string;
  song: Song;
}

const LIVE_FREQUENCY_ROOMS: CuratedFrequencyRoom[] = [
  {
    id: 'room-yeralti',
    title: 'Yeraltı Kültürü',
    listenersLabel: '248 kişi',
    song: SAMPLE_SONGS[0],
  },
  {
    id: 'room-alternatif',
    title: 'Alternatif Sahne',
    listenersLabel: '184 kişi',
    song: SAMPLE_SONGS[1],
  },
  {
    id: 'room-indie',
    title: 'Gece Yarısı Indie',
    listenersLabel: '132 kişi',
    song: SAMPLE_SONGS[2],
  },
  {
    id: 'room-synth',
    title: 'Synth Melankoli',
    listenersLabel: '96 kişi',
    song: SAMPLE_SONGS[3],
  },
  {
    id: 'room-akustik',
    title: 'Akustik & Gece',
    listenersLabel: '78 kişi',
    song: SAMPLE_SONGS[4],
  },
];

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
        className="mb-3.5 rounded-2xl p-3 bg-black/40 backdrop-blur-md border border-white/[0.10] space-y-2.5"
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
              background: `linear-gradient(to right, var(--m3-tonal-primary, #F3C48A) 0%, var(--m3-tonal-primary, #F3C48A) ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%, rgba(255,255,255,0.16) 100%)`,
            }}
            className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer accent-white focus:outline-none"
          />
          <span className="text-xs tabular-nums font-semibold text-white/70 shrink-0">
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
              className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.10] text-white text-xs font-semibold active:scale-[0.96] transition cursor-pointer flex items-center gap-1"
              title="10 saniye geri sar"
              aria-label="10 saniye geri sar"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} />
              <span className="tabular-nums">-10 sn</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(18);
                onTogglePlay();
              }}
              className="m3-tonal-cta h-9 px-3.5 rounded-xl shadow-sm text-xs font-semibold active:scale-[0.96] transition cursor-pointer flex items-center gap-1.5"
              title={isPlaying ? 'Videoyu duraklat' : 'Videoyu oynat'}
              aria-label={isPlaying ? 'Videoyu duraklat' : 'Videoyu oynat'}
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
              className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.10] text-white text-xs font-semibold active:scale-[0.96] transition cursor-pointer flex items-center gap-1"
              title="10 saniye ileri sar"
              aria-label="10 saniye ileri sar"
            >
              <RotateCw className="w-3.5 h-3.5" strokeWidth={1.85} />
              <span className="tabular-nums">+10 sn</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onCloseKlip();
            }}
            className="h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.10] text-white/80 hover:text-white text-xs font-semibold active:scale-[0.96] transition cursor-pointer flex items-center gap-1.5 shrink-0"
            title="Sadece ses moduna dön"
            aria-label="Sadece ses moduna dön"
          >
            <Headphones className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span>Sese Dön</span>
          </button>
        </div>
      </div>
    );
  }
);
KlipControlStrip.displayName = 'KlipControlStrip';

const REACTIONS_STORAGE_KEY = 'listenhub_song_reactions_v1';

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
    fire: 42 + (hash % 48),
    guitar: 24 + ((hash >>> 4) % 34),
    heart: 68 + ((hash >>> 8) % 58),
    bolt: 19 + ((hash >>> 12) % 28),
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

interface LiveReactionStripProps {
  song: Song;
  senderName?: string;
  variant?: 'mobile-standalone' | 'desktop-footer';
  sharedMomentUsers?: LoungeUser[];
  onOpenRoomListeners?: () => void;
}

const LiveReactionStrip: React.FC<LiveReactionStripProps> = React.memo(
  ({
    song,
    senderName = 'Dinleyici',
    variant = 'mobile-standalone',
    sharedMomentUsers = [],
    onOpenRoomListeners,
  }) => {
    const { currentTime } = usePlaybackTime();
    const activeSec = Math.floor(currentTime);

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
        const baseLeft = 16 + keyIdx * 22;
        const jitter = Math.round(Math.random() * 10 - 5);
        const driftPx = Math.round(Math.random() * 26 - 13);
        setBursts((prev) => [
          ...prev.slice(-5),
          {
            id,
            key,
            emoji,
            second,
            leftPct: Math.max(8, Math.min(90, baseLeft + jitter)),
            driftPx,
          },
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
        setTapsByKey((prev) => ({
          ...prev,
          [matched.key]: (prev[matched.key] || 0) + 1,
        }));
        spawnBurst(matched.key, matched.emoji, event.second, idx >= 0 ? idx : 3);
      });
    }, [song.id, spawnBurst]);

    const handleTriggerReaction = (
      item: (typeof REACTION_ITEMS)[number],
      idx: number
    ) => {
      triggerHaptic(16);
      const liveSec = Math.round(getPlaybackTime().currentTime);
      setTapsByKey((prev) => {
        const nextCount = (prev[item.key] || 0) + 1;
        persistReactionTap(song.id, item.key, nextCount);
        return { ...prev, [item.key]: nextCount };
      });
      setActiveBurstKey(item.key);
      const clearKeyTimer = window.setTimeout(() => {
        setActiveBurstKey((cur) => (cur === item.key ? null : cur));
      }, 420);
      timersRef.current.push(clearKeyTimer);

      spawnBurst(item.key, item.emoji, liveSec, idx);
      realtimePresence.broadcastReaction({
        songId: song.id,
        emoji: item.emoji,
        second: liveSec,
        senderName,
      });
    };

    const renderReactionGlyph = (item: (typeof REACTION_ITEMS)[number]) => {
      if (item.key === 'bolt') {
        return (
          <Zap
            className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        );
      }
      return (
        <span className="text-[14px] leading-none shrink-0" aria-hidden="true">
          {item.emoji}
        </span>
      );
    };

    return (
      <div
        aria-label="Canlı Frekans Tepkileri"
        className={`relative ${
          variant === 'desktop-footer'
            ? 'pt-3.5 mt-3 border-t border-white/[0.08] flex items-center justify-between gap-4'
            : 'flex items-center justify-center'
        }`}
      >
        {/* Floating 60fps Reaction Burst Layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-full h-16 overflow-visible z-30"
        >
          {bursts.map((b) => (
            <div
              key={b.id}
              style={{
                left: `${b.leftPct}%`,
                ['--drift-x' as string]: `${b.driftPx}px`,
              }}
              className="animate-reaction-burst absolute bottom-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#15161D]/95 border border-white/[0.14] shadow-xl text-xs font-semibold text-white whitespace-nowrap"
            >
              {b.key === 'bolt' ? (
                <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" strokeWidth={2} />
              ) : (
                <span>{b.emoji}</span>
              )}
              <span className="tabular-nums text-[11px] text-white/80">
                {formatTimeShort(b.second)}
              </span>
            </div>
          ))}
        </div>

        <div
          className={`flex items-center gap-2 ${
            variant === 'mobile-standalone' ? 'justify-center w-full' : ''
          }`}
        >
          {REACTION_ITEMS.map((item, idx) => {
            const count = baseline[item.key] + (tapsByKey[item.key] || 0);
            const hasUserTap = (tapsByKey[item.key] || 0) > 0;
            const matchingMarker = (song.timelineMarkers || []).find(
              (m) => m.emoji === item.emoji && Math.abs(activeSec - m.second) <= 6
            );
            const isHighlighted =
              Boolean(matchingMarker) || activeBurstKey === item.key || hasUserTap;

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleTriggerReaction(item, idx)}
                aria-label={`${item.label} tepkisi gönder (${count})`}
                aria-pressed={hasUserTap}
                className={`m3-morph-btn inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0 active:scale-[0.92] transition-all ${
                  isHighlighted
                    ? 'bg-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.22)] text-[#FFF5E7] border border-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.45)] shadow-sm'
                    : 'lh-glass-chip text-white/85 hover:text-white'
                } ${activeBurstKey === item.key ? 'scale-105' : ''}`}
              >
                {renderReactionGlyph(item)}
                <span className="tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Footer Right: Overlapping Mini Portraits + "Birlikte hissedilen anlar" */}
        {variant === 'desktop-footer' && sharedMomentUsers.length > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onOpenRoomListeners?.();
            }}
            className="hidden xl:inline-flex items-center gap-2.5 text-xs text-white/65 hover:text-white transition cursor-pointer shrink-0 group"
          >
            <div className="flex items-center -space-x-2">
              {sharedMomentUsers.slice(0, 3).map((u) => (
                <div
                  key={`shared-${u.id}`}
                  className="w-7 h-7 rounded-full overflow-hidden ring-2 ring-[#1A1B22] bg-[#1C1D24]"
                >
                  {u.avatarUrl ? (
                    <img
                      src={u.avatarUrl}
                      alt={u.name}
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
            </div>
            <span className="font-medium group-hover:underline decoration-white/30 underline-offset-4">
              Birlikte hissedilen anlar
            </span>
          </button>
        )}
      </div>
    );
  }
);
LiveReactionStrip.displayName = 'LiveReactionStrip';

interface NoteComposerProps {
  customNoteText: string;
  onChangeCustomNoteText: (val: string) => void;
  onSubmitNote: (e: React.FormEvent) => void;
}

const NoteComposer: React.FC<NoteComposerProps> = React.memo(
  ({ customNoteText, onChangeCustomNoteText, onSubmitNote }) => {
    const { currentTime } = usePlaybackTime();
    const activeSec = Math.floor(currentTime);

    return (
      <form
        onSubmit={onSubmitNote}
        className="pt-3 mt-1 border-t border-white/[0.07] flex items-center gap-2"
      >
        <input
          type="text"
          value={customNoteText}
          onChange={(e) => onChangeCustomNoteText(e.target.value)}
          placeholder={`${formatTimeShort(activeSec)} anına bir anı bırak...`}
          maxLength={100}
          className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-white/[0.06] border border-white/[0.09] focus:border-white/25 text-xs text-white placeholder:text-white/45 focus:outline-none transition"
        />
        <button
          type="submit"
          disabled={!customNoteText.trim()}
          className="m3-tonal-cta w-10 h-10 rounded-full flex items-center justify-center shrink-0 active:scale-[0.94] transition cursor-pointer shadow-sm disabled:opacity-35 disabled:cursor-not-allowed"
          title="Anı bırak"
          aria-label="Anı bırak"
        >
          <Send className="w-4 h-4" strokeWidth={1.85} />
        </button>
      </form>
    );
  }
);
NoteComposer.displayName = 'NoteComposer';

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
  onPullAudioToListenHub?: () => void;
  onReleaseAudioToExternal?: () => void;
  onReleaseExternalSync?: () => void;
}

export const LiveLoungeTab: React.FC<Props> = React.memo(({
  currentSong,
  users,
  privacyMode,
  onChangePrivacyMode,
  onSelectUser,
  onDirectChat,
  onSeekSecond,
  onOpenSongPicker,
  onOpenYouTubeConnect,
  onToggleFriend,
  onOpenNowPlaying,
  onOpenRoomListeners,
  isPlaying,
  onTogglePlay,
  onSelectSong,
  onNextSong,
  onPrevSong,
  onShowToast,
  autoRadioEnabled = true,
  onToggleAutoRadio,
  nextRadioSong,
  userCity,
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
  onPullAudioToListenHub,
  onReleaseAudioToExternal,
  onReleaseExternalSync,
}) => {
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

  // Per-song Saniye Anıları stored in localStorage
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

  // Mobile Touch Swipe to skip track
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

  // Pool of listeners with warm portraits for Hero overlapping stack, Mobile Yakın Frekansta carousel, and Desktop Right Feed
  const socialPool = useMemo(() => {
    const base =
      displayUsers.length > 0
        ? displayUsers
        : nearbyFrequencyUsers && nearbyFrequencyUsers.length > 0
        ? nearbyFrequencyUsers
        : INITIAL_LOUNGE_USERS;

    // Deduplicate by id while preserving portrait-bearing users first
    const seen = new Set<string>();
    const merged: LoungeUser[] = [];
    for (const u of [...base, ...INITIAL_LOUNGE_USERS]) {
      if (seen.has(u.id)) continue;
      seen.add(u.id);
      merged.push(u);
    }
    return merged;
  }, [displayUsers, nearbyFrequencyUsers]);

  const heroClusterUsers = useMemo(() => socialPool.slice(0, 4), [socialPool]);
  const heroStatusBubble = useMemo(() => {
    const withBubble = socialPool.find((u) => u.statusBubble && u.statusBubble.trim().length > 0);
    return withBubble?.statusBubble || 'Bu nakarat efsane';
  }, [socialPool]);

  // Carousel entries for mobile "Yakın Frekansta" portrait cards
  const nearbyCarouselCards = useMemo(() => {
    const songGenreLower = (currentSong?.genre || '').toLowerCase();
    const songArtistLower = (currentSong?.artist || '').toLowerCase();

    return socialPool.slice(0, 6).map((u, idx) => {
      const artistsLower = (u.topArtists || []).map((a) => a.toLowerCase());
      const hasArtistHit = Boolean(
        songArtistLower &&
          artistsLower.some((a) => songArtistLower.includes(a) || a.includes(songArtistLower))
      );
      const roomSong =
        (displayUsers.some((du) => du.id === u.id) && currentSong) ||
        SAMPLE_SONGS.find(
          (s) =>
            artistsLower.some((a) => s.artist.toLowerCase().includes(a)) ||
            (songGenreLower &&
              s.genre.toLowerCase().includes(songGenreLower.split('/')[0].trim()))
        ) ||
        SAMPLE_SONGS[idx % SAMPLE_SONGS.length];

      const rawCompat = u.compatibilityScore || (hasArtistHit ? 94 : 92 - idx * 2);
      const variedCompat =
        rawCompat === 84
          ? [94, 89, 86, 91, 88, 85][idx % 6]
          : Math.min(97, Math.max(84, rawCompat));

      return { user: u, roomSong, compat: variedCompat };
    });
  }, [socialPool, displayUsers, currentSong]);

  // Desktop right-column unified feed: user-posted notes + live listener stream entries
  const desktopStreamEntries = useMemo(() => {
    const entries: Array<{
      id: string;
      userName: string;
      avatarUrl?: string;
      avatarSeed: string;
      avatarGradient: string;
      compat: number;
      badgeLabel: string;
      quote: string;
      second: number;
      song: Song | null;
      userRef?: LoungeUser;
      isMine?: boolean;
    }> = [];

    for (const v of activeSongNotes.slice(0, 3)) {
      entries.push({
        id: v.id,
        userName: v.userName,
        avatarUrl: v.avatarUrl || v.userRef?.avatarUrl,
        avatarSeed: v.userInitials,
        avatarGradient: v.avatarGradient,
        compat: v.userRef?.compatibilityScore || 96,
        badgeLabel: v.isMine ? formatTimeShort(v.second) : `%${v.userRef?.compatibilityScore || 94} Eşleşme`,
        quote: v.note,
        second: v.second,
        song: currentSong,
        userRef: v.userRef,
        isMine: v.isMine,
      });
    }

    const needed = Math.max(0, 4 - entries.length);
    const liveFeedUsers = socialPool
      .filter((u) => !entries.some((e) => e.userRef?.id === u.id))
      .slice(0, needed);

    liveFeedUsers.forEach((u, idx) => {
      const rawScore = u.compatibilityScore || 94 - idx * 3;
      const compat =
        rawScore === 84
          ? [94, 88, 91, 86][idx % 4]
          : Math.min(97, Math.max(84, rawScore));
      const attachedSong =
        currentSong || SAMPLE_SONGS[idx % SAMPLE_SONGS.length];
      entries.push({
        id: `stream-${u.id}`,
        userName: u.name.split(' ')[0],
        avatarUrl: u.avatarUrl,
        avatarSeed: u.avatarSeed,
        avatarGradient: u.avatarGradient,
        compat,
        badgeLabel: idx % 2 === 0 ? `%${compat} Eşleşme` : `%${compat} Uyum`,
        quote: u.statusBubble || 'Tam şu saniyedeki geçiş tüylerimi diken diken ediyor...',
        second: u.currentSecond,
        song: attachedSong,
        userRef: u,
      });
    });

    return entries;
  }, [activeSongNotes, socialPool, currentSong]);

  const handleTimelineCoListen = useCallback(
    (u: LoungeUser) => {
      if (onStartCoListen && currentSong) {
        onStartCoListen(u, currentSong, u.currentSecond);
      }
    },
    [onStartCoListen, currentSong]
  );

  const handleVibeRowSeek = (vibe: {
    id: string;
    userName: string;
    second: number;
  }) => {
    triggerHaptic(18);
    onSeekSecond(vibe.second);
    onShowToast?.(`${formatTimeShort(vibe.second)} anına sarıldı (${vibe.userName})`);
  };

  const handleVibeUserOpen = (vibe: VibeNote) => {
    if (vibe.isMine) return;
    triggerHaptic(15);
    if (vibe.userRef) {
      onSelectUser(vibe.userRef);
      return;
    }
    const fallbackUser: LoungeUser = {
      id: `user-${vibe.id}`,
      name: vibe.userName,
      age: 24,
      city: userCity || 'İstanbul, Kadıköy',
      avatarSeed: vibe.userInitials,
      avatarGradient: vibe.avatarGradient,
      avatarUrl: vibe.avatarUrl,
      platform: 'youtube_music',
      currentSecond: vibe.second,
      statusBubble: vibe.note,
      topArtists: currentSong?.artist ? [currentSong.artist] : [],
      bio: 'Aynı şarkının aynı saniyesinde buluşan dinleyici.',
      trustScore: 98,
      lastHeartbeatAgoSeconds: 5,
      isOnline: true,
      distanceKm: 2.1,
      friendStatus: 'none',
      compatibilityScore: 94,
    };
    onSelectUser(fallbackUser);
  };

  const handleSendCustomNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSong?.id) return;
    const trimmed = customNoteText.trim();
    if (!trimmed) return;

    triggerHaptic(22);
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
      const nextMap = {
        ...prev,
        [currentSong.id]: [newVibe, ...existing],
      };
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

    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      if (deltaX < 0) {
        triggerHaptic(20);
        setSwipeHint('next');
        setTimeout(() => setSwipeHint(null), 700);
        if (onNextSong) onNextSong();
      } else {
        triggerHaptic(20);
        setSwipeHint('prev');
        setTimeout(() => setSwipeHint(null), 700);
        if (onPrevSong) onPrevSong();
      }
    }
  };

  const renderFrequencyRoomsSection = (compactMobile = false) => (
    <section aria-label="Canlı Frekans Odaları" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className="w-4 h-4 shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #F3C48A)' }}
            strokeWidth={2}
          />
          <h3 className="m3-display-title text-base sm:text-lg text-white truncate">
            Canlı Frekans Odaları
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onOpenSongPicker();
          }}
          className="text-xs font-medium text-white/55 hover:text-white transition cursor-pointer shrink-0"
        >
          Parça Ara →
        </button>
      </div>

      <div
        className={
          compactMobile
            ? 'flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 pb-1 lg:grid lg:grid-cols-5 lg:mx-0 lg:px-0 lg:overflow-visible'
            : 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5'
        }
      >
        {LIVE_FREQUENCY_ROOMS.map((room) => {
          const isActiveRoom = currentSong?.id === room.song.id;
          return (
            <div
              key={room.id}
              onClick={() => {
                triggerHaptic(16);
                onSelectSong(room.song);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectSong(room.song);
                }
              }}
              className={`group cursor-pointer text-left space-y-2 ${
                compactMobile ? 'w-[146px] shrink-0 snap-start lg:w-auto' : ''
              }`}
            >
              <div
                className={`relative aspect-square rounded-[20px] overflow-hidden bg-[#171820] border transition-all duration-300 ${
                  isActiveRoom
                    ? 'border-[var(--m3-tonal-primary,#F3C48A)]/75 shadow-[0_10px_28px_rgba(0,0,0,0.5)]'
                    : 'border-white/[0.10] group-hover:border-white/[0.22]'
                }`}
              >
                {room.song.coverUrl ? (
                  <img
                    src={room.song.coverUrl}
                    alt={room.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className={`w-full h-full bg-gradient-to-tr ${room.song.coverGradient}`} />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25" />

                {/* Top row: Live pill + Mini Equalizer */}
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.12] text-[10px] font-semibold text-white">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Live</span>
                  </span>
                  <span className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-md border border-white/[0.10] flex items-center justify-center text-white/90">
                    <LiveMiniEqualizer />
                  </span>
                </div>

                {/* Bottom-right subtle glass Katıl chip */}
                <span
                  className={`absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md transition-all ${
                    isActiveRoom
                      ? 'm3-tonal-cta'
                      : 'bg-black/55 text-white border border-white/[0.16] group-hover:bg-[var(--m3-tonal-primary,#F3C48A)] group-hover:text-[#0B0C0F] group-hover:border-transparent'
                  }`}
                >
                  {isActiveRoom ? 'Çalıyor' : 'Katıl'}
                </span>
              </div>

              <div className="px-0.5 min-w-0">
                <div className="text-[13px] font-semibold text-white/95 truncate group-hover:text-white">
                  {room.title}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-white/50 mt-0.5 truncate">
                  <Users className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span className="tabular-nums">{room.listenersLabel}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  // EMPTY / IDLE STATE — Still feels luminous, alive, and immediately playable with Live Frequency Rooms
  if (!currentSong) {
    return (
      <div className="flex-1 flex flex-col px-4 sm:px-6 lg:px-8 mt-4 sm:mt-6 pb-10 max-w-xl lg:max-w-[1320px] mx-auto w-full relative select-none space-y-6">
        <section
          aria-label="Sahnen Hazır"
          className="relative rounded-[28px] lh-hero-stage p-7 sm:p-10 text-center flex flex-col items-center justify-center space-y-5 overflow-hidden"
        >
          <div className="lh-grain absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 w-16 h-16 rounded-2xl lh-glass-chip flex items-center justify-center text-white shadow-lg">
            <Disc3
              className="w-8 h-8"
              style={{ color: 'var(--m3-tonal-primary, #F3C48A)' }}
              strokeWidth={1.6}
            />
          </div>

          <div className="relative z-10 space-y-2 max-w-lg">
            <h1 className="m3-display-title text-2xl sm:text-3xl text-white">
              Sahnen Hazır — İlk Parçanı Başlat
            </h1>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              Dilediğin parçayı arayıp canlı zaman rayında aynı saniyedeki dinleyicilerle buluş veya aşağıdaki canlı frekans odalarından birine tek dokunuşla katıl.
            </p>
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(15);
                onOpenSongPicker();
              }}
              className="m3-tonal-cta w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-full shadow-lg font-bold text-xs sm:text-sm active:scale-[0.96] transition cursor-pointer flex items-center justify-center gap-2"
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
                className="lh-glass-chip w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-full text-white font-semibold text-xs sm:text-sm active:scale-[0.96] transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Link2 className="w-4 h-4" strokeWidth={1.85} />
                <span>YouTube Music Kütüphaneni Bağla</span>
              </button>
            )}
          </div>
        </section>

        {renderFrequencyRoomsSection(true)}
      </div>
    );
  }

  const latestMobileMemory =
    activeSongNotes[0] ||
    (socialPool[0]
      ? {
          id: `lead-${socialPool[0].id}`,
          userName: socialPool[0].name.split(' ')[0],
          avatarUrl: socialPool[0].avatarUrl,
          userInitials: socialPool[0].avatarSeed,
          avatarGradient: socialPool[0].avatarGradient,
          second: socialPool[0].currentSecond,
          note:
            socialPool[0].statusBubble ||
            `Tam ${formatTimeShort(socialPool[0].currentSecond)} anındaki geçiş...`,
        }
      : null);

  return (
    <div className="flex-1 flex flex-col px-4 sm:px-6 lg:px-8 mt-3 sm:mt-5 pb-8 max-w-xl lg:max-w-[1380px] mx-auto w-full relative select-none">
      {/* Sleek Single-Line Active Co-Listen Session Bar */}
      {activeCoListen && (
        <div className="mb-4 px-4 py-2.5 rounded-full lh-glass-panel flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs sm:text-[13px] font-semibold text-white truncate">
              {activeCoListen.partnerName} ile birlikte dinliyorsun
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
                className="px-3 py-1 rounded-full lh-glass-chip text-xs font-semibold text-white flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Şarkı Öner</span>
              </button>
            )}
            {onLeaveCoListen && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onLeaveCoListen();
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-rose-500/20 hover:text-rose-300 text-xs font-semibold text-white/70 flex items-center gap-1 transition active:scale-95 cursor-pointer"
                title="Birlikte dinleme oturumundan ayrıl"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.85} />
                <span>Ayrıl</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* LEFT / CENTER COLUMN (Desktop 8 cols): UNIFIED HERO SOCIAL STAGE + LIVE ROOMS */}
        <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
          {/* 1. UNIFIED YÖN 3 HERO SOCIAL STAGE (Cover + Title + Live Cluster + Embedded Timeline + Desktop Reactions) */}
          <section
            aria-label="Canlı Müzik Sahnesi"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative rounded-[28px] lh-hero-stage p-5 sm:p-6 lg:p-7 overflow-hidden"
          >
            <div className="lh-grain absolute inset-0" aria-hidden="true" />

            {/* Swipe Visual Feedback */}
            {swipeHint && (
              <div className="absolute inset-0 z-30 bg-[#0B0C0F]/75 backdrop-blur-sm flex items-center justify-center pointer-events-none">
                <div className="px-4 py-2 rounded-full lh-glass-chip text-white font-semibold text-xs flex items-center gap-2">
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

            {/* Embedded YouTube Player (kept mounted for uninterrupted playback) */}
            {currentSong.youtubeVideoId && (
              <>
                <div
                  className={
                    showKlipMode
                      ? 'mb-4 rounded-2xl overflow-hidden border border-white/[0.12] aspect-video w-full bg-black relative z-10 block shadow-2xl'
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
                    title="ListenHub YouTube Music Player"
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>

                {showKlipMode && (
                  <div className="relative z-10">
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
              </>
            )}

            {/* HERO HEADER: Large Album Cover + Bold Display Title + Live Cluster + MorphPlayButton */}
            <div className="relative z-10 flex items-start gap-4 sm:gap-6">
              {/* Album Cover Art */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onOpenNowPlaying();
                }}
                className="relative w-[96px] h-[96px] sm:w-[136px] sm:h-[136px] xl:w-[148px] xl:h-[148px] rounded-[20px] overflow-hidden shrink-0 cursor-pointer active:scale-[0.97] transition-transform duration-150 bg-[#1B1C24] ring-1 ring-white/15 shadow-[0_18px_40px_rgba(0,0,0,0.55)] group/cover"
                title="Tam ekran oynatıcıyı aç"
                aria-label={`${currentSong.title} tam ekran oynatıcıyı aç`}
              >
                {currentSong.coverUrl ? (
                  <img
                    src={currentSong.coverUrl}
                    alt={currentSong.album}
                    className="w-full h-full object-cover group-hover/cover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-tr ${currentSong.coverGradient}`}
                  />
                )}
              </button>

              {/* Title, Artist, Social Cluster & Controls */}
              <div className="min-w-0 flex-1 flex flex-col justify-between self-stretch py-0.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div
                    onClick={onOpenNowPlaying}
                    className="min-w-0 flex-1 cursor-pointer group/title"
                  >
                    <h1 className="m3-display-title text-[21px] sm:text-[32px] xl:text-[36px] text-white truncate group-hover/title:opacity-85 transition-opacity">
                      {currentSong.title}
                    </h1>
                    <p className="text-sm sm:text-base text-white/65 truncate mt-0.5 font-medium">
                      {currentSong.artist}
                    </p>
                  </div>

                  {/* Mobile Play Button (top-right inside Hero) + Desktop Utility Icons */}
                  <div className="flex items-center gap-2 shrink-0">
                    {currentSong.youtubeVideoId && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          setShowKlipMode((prev) => !prev);
                        }}
                        className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center active:scale-[0.95] transition cursor-pointer ${
                          showKlipMode
                            ? 'm3-tonal-cta'
                            : 'lh-glass-chip text-white/75 hover:text-white'
                        }`}
                        title={showKlipMode ? 'Klip görünümünü kapat' : 'Video klip görünümü'}
                        aria-label={showKlipMode ? 'Klip görünümünü kapat' : 'Video klip görünümü'}
                      >
                        <Video className="w-4 h-4" strokeWidth={1.8} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(12);
                        onOpenSongPicker();
                      }}
                      className="hidden sm:flex w-9 h-9 rounded-full lh-glass-chip text-white/80 hover:text-white items-center justify-center active:scale-[0.95] transition cursor-pointer"
                      title="Şarkı ara veya değiştir"
                      aria-label="Şarkı ara veya değiştir"
                    >
                      <Search className="w-4 h-4" strokeWidth={1.8} />
                    </button>

                    {/* Mobile MorphPlayButton sits top-right matching yon3_mobil_sahne */}
                    <div className="sm:hidden">
                      <MorphPlayButton
                        size="lg"
                        isPlaying={isPlaying}
                        isLoading={isAudioLoading}
                        onClick={() => {
                          triggerHaptic(20);
                          onTogglePlay();
                        }}
                        ariaLabel={isPlaying ? 'Şarkıyı duraklat' : 'Şarkıyı oynat'}
                        title={isPlaying ? 'Duraklat' : 'Oynat'}
                      />
                    </div>
                  </div>
                </div>

                {/* MOBILE Presence Row: Overlapping Portraits + Ellipsis-Safe Floating Status Bubble */}
                <div className="sm:hidden mt-2.5 flex flex-col gap-1.5 min-w-0">
                  <div className="max-w-full self-start px-2.5 py-1 rounded-full bg-white/[0.11] backdrop-blur-md border border-white/[0.14] text-[11px] font-medium text-white/95 shadow-sm overflow-hidden">
                    <span className="block truncate">{heroStatusBubble}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(12);
                        onOpenRoomListeners?.();
                      }}
                      className="flex items-center gap-2 cursor-pointer text-left group min-w-0"
                    >
                      <div className="flex items-center -space-x-2 shrink-0">
                        {heroClusterUsers.map((u) => (
                          <div
                            key={`mob-hero-${u.id}`}
                            className="w-6 h-6 rounded-full overflow-hidden ring-2 ring-[#22242C] bg-[#1C1D24]"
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
                      </div>
                      <span className="text-[11px] font-semibold text-white/75 group-hover:text-white tabular-nums truncate">
                        {displayUsers.length + 1} aynı saniyede
                      </span>
                    </button>

                    {currentSong.youtubeVideoId && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          setShowKlipMode((prev) => !prev);
                        }}
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                          showKlipMode
                            ? 'm3-tonal-cta'
                            : 'lh-glass-chip text-white/75 hover:text-white'
                        }`}
                        title={showKlipMode ? 'Klip görünümünü kapat' : 'Video klip görünümü'}
                        aria-label={showKlipMode ? 'Klip görünümünü kapat' : 'Video klip görünümü'}
                      >
                        <Video className="w-3.5 h-3.5" strokeWidth={1.85} />
                      </button>
                    )}
                  </div>
                </div>

                {/* DESKTOP Controls & Presence Row: Large MorphPlayButton + Overlapping Avatars Pill */}
                <div className="hidden sm:flex items-center gap-3.5 mt-4 flex-wrap">
                  <MorphPlayButton
                    size="lg"
                    isPlaying={isPlaying}
                    isLoading={isAudioLoading}
                    onClick={() => {
                      triggerHaptic(20);
                      onTogglePlay();
                    }}
                    ariaLabel={isPlaying ? 'Şarkıyı duraklat' : 'Şarkıyı oynat'}
                    title={isPlaying ? 'Duraklat' : 'Oynat'}
                    className="!w-[52px] !h-[52px] shadow-lg"
                  />

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      onOpenRoomListeners?.();
                    }}
                    className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full lh-glass-chip cursor-pointer transition active:scale-[0.98]"
                  >
                    <div className="flex items-center -space-x-2">
                      {heroClusterUsers.slice(0, 3).map((u) => (
                        <div
                          key={`desk-hero-${u.id}`}
                          className="w-7 h-7 rounded-full overflow-hidden ring-2 ring-[#20222A] bg-[#1C1D24]"
                        >
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt={u.name}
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
                    </div>
                    <span className="text-xs sm:text-[13px] font-semibold text-white/90 tabular-nums">
                      {displayUsers.length + 1} kişi aynı saniyede
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* EMBEDDED INTERACTIVE SOCIAL TIMELINE (No Box-in-Box!) */}
            <div className="relative z-10 mt-5 sm:mt-6">
              <TimelineTrack
                song={currentSong}
                users={displayUsers}
                privacyMode={privacyMode}
                variant="embedded"
                onSelectUser={onSelectUser}
                onDirectChat={onDirectChat}
                onSeekSecond={onSeekSecond}
                onToggleFriend={onToggleFriend}
                onChangePrivacyMode={onChangePrivacyMode}
                candidateSongs={candidateSongs}
                onWhisperTrack={onWhisperTrack}
                onShowToast={onShowToast}
                onOpenRoomListeners={onOpenRoomListeners}
                onStartCoListen={onStartCoListen ? handleTimelineCoListen : undefined}
              />
            </div>

            {/* DESKTOP REACTIONS FOOTER INSIDE HERO STAGE (Matches yon3_masaustu_sahne) */}
            <div className="hidden lg:block relative z-20">
              <LiveReactionStrip
                song={currentSong}
                variant="desktop-footer"
                sharedMomentUsers={socialPool}
                onOpenRoomListeners={onOpenRoomListeners}
              />
            </div>

            {/* External Audio Handoff Strip (Spotify / YouTube Music / Android Sync) */}
            {(externalSyncState || externalSyncSource) && (() => {
              const source = externalSyncState?.source || externalSyncSource;
              const sourceName = getExternalSourceShortName(source);
              const isExternalOutput = audioOutputMode === 'external';

              return (
                <div className="relative z-10 mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <span className="text-xs font-medium text-white/80 truncate">
                      {isExternalOutput
                        ? `${sourceName} üzerinden dinleniyor`
                        : `ListenHub üzerinden dinleniyor (${sourceName} senkron)`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isExternalOutput ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          onPullAudioToListenHub?.();
                        }}
                        className="m3-tonal-cta px-3 py-1.5 rounded-full text-xs font-semibold active:scale-[0.96] transition cursor-pointer"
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
                        className="lh-glass-chip px-3 py-1.5 rounded-full text-white text-xs font-medium active:scale-[0.96] transition cursor-pointer"
                      >
                        Sesi Geri Bırak
                      </button>
                    )}

                    {onReleaseExternalSync && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          onReleaseExternalSync();
                        }}
                        className="p-1.5 rounded-full text-white/55 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
                        title="Harici senkronu kapat"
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

          {/* 2. MOBILE STANDALONE 4-PILL GLASS REACTION STRIP (Matches yon3_mobil_sahne) */}
          <div className="lg:hidden relative z-20 -mt-1">
            <LiveReactionStrip song={currentSong} variant="mobile-standalone" />
          </div>

          {/* 3. MOBILE "YAKIN FREKANSTA" HORIZONTAL PORTRAIT CAROUSEL (Matches yon3_mobil_sahne) */}
          <section aria-label="Yakın Frekansta" className="lg:hidden space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Radio
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--m3-tonal-primary, #F3C48A)' }}
                  strokeWidth={2}
                />
                <h2 className="m3-display-title text-base text-white truncate">
                  Yakın Frekansta
                </h2>
              </div>
              <span className="text-xs text-white/50 truncate">
                {currentSong.genre || 'Aynı Frekans'}
              </span>
            </div>

            <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 pb-1">
              {nearbyCarouselCards.map(({ user, roomSong, compat }) => (
                <div
                  key={`carousel-${user.id}`}
                  onClick={() => onSelectUser(user)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectUser(user);
                    }
                  }}
                  className="relative w-[144px] h-[188px] rounded-[22px] overflow-hidden shrink-0 snap-start border border-white/[0.12] bg-[#181920] shadow-[0_12px_30px_rgba(0,0,0,0.5)] cursor-pointer group"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-tr ${user.avatarGradient} flex items-center justify-center text-white text-2xl font-bold`}
                    >
                      {user.avatarSeed}
                    </div>
                  )}

                  {/* Smooth bottom gradient vignette */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/22 to-black/15" />

                  {/* Top-left frosted Compatibility Pill */}
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.14] text-[11px] font-semibold text-white tabular-nums">
                    %{compat} Uyum
                  </span>

                  {/* Bottom Name + Warm Tonal Katıl Pill */}
                  <div className="absolute inset-x-3 bottom-3 flex flex-col items-start gap-2">
                    <span className="text-[15px] font-bold text-white leading-tight drop-shadow-sm truncate w-full">
                      {user.name.split(' ')[0]}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic(18);
                        if (onStartCoListen) {
                          onStartCoListen(user, roomSong, user.currentSecond);
                        } else {
                          onSelectSong(roomSong);
                        }
                      }}
                      className="m3-tonal-cta px-3.5 py-1 rounded-full text-xs font-bold shadow-md active:scale-95 transition cursor-pointer"
                    >
                      Katıl
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. MOBILE COMPACT EXPANDABLE "SANİYE ANILARI" CARD (Matches yon3_mobil_sahne) */}
          <section
            aria-label="Saniye Anıları Mobil"
            className="lg:hidden rounded-[24px] lh-glass-panel overflow-hidden"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setIsMobileMemoriesOpen((prev) => !prev);
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full overflow-hidden ring-1 ring-white/15 shrink-0 bg-[#1C1D24]">
                  {latestMobileMemory?.avatarUrl ? (
                    <img
                      src={latestMobileMemory.avatarUrl}
                      alt={latestMobileMemory.userName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-bold text-white bg-white/10">
                      {latestMobileMemory?.userInitials || 'SA'}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white leading-snug">
                    Saniye Anıları
                  </div>
                  <p className="text-xs text-white/60 truncate mt-0.5">
                    {latestMobileMemory
                      ? latestMobileMemory.note
                      : 'Bu parçada ilk saniye anısını sen bırak...'}
                  </p>
                </div>
              </div>
              {isMobileMemoriesOpen ? (
                <ChevronDown className="w-4 h-4 text-white/55 shrink-0" strokeWidth={2} />
              ) : (
                <ChevronRight className="w-4 h-4 text-white/55 shrink-0" strokeWidth={2} />
              )}
            </button>

            {isMobileMemoriesOpen && (
              <div className="px-4 pb-4 pt-1 border-t border-white/[0.07] space-y-3">
                {activeSongNotes.length > 0 && (
                  <div className="divide-y divide-white/[0.06]">
                    {activeSongNotes.slice(0, 5).map((vibe) => (
                      <div
                        key={`mob-note-${vibe.id}`}
                        className="py-2.5 flex items-start justify-between gap-3"
                      >
                        <div
                          onClick={() => handleVibeUserOpen(vibe)}
                          className="min-w-0 flex-1 cursor-pointer"
                        >
                          <p className="text-xs text-white/90 leading-relaxed">"{vibe.note}"</p>
                          <span className="text-[11px] text-white/50 block mt-0.5">
                            {vibe.userName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleVibeRowSeek(vibe)}
                          className="px-2.5 py-1 rounded-full lh-glass-chip text-[11px] font-semibold text-white/90 tabular-nums shrink-0 cursor-pointer"
                        >
                          {formatTimeShort(vibe.second)}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <NoteComposer
                  customNoteText={customNoteText}
                  onChangeCustomNoteText={setCustomNoteText}
                  onSubmitNote={handleSendCustomNote}
                />

                <div className="pt-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-white/55 truncate">
                    {nextRadioSong ? `Sıradaki: ${nextRadioSong.title}` : 'Sürekli Akış'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleAutoRadio?.(!autoRadioEnabled)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 border ${
                      autoRadioEnabled
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                        : 'bg-white/[0.06] text-white/60 border-white/[0.10]'
                    }`}
                  >
                    {autoRadioEnabled ? 'Radyo Açık' : 'Radyo Kapalı'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 5. DESKTOP "CANLI FREKANS ODALARI" VISUAL ROW (Matches yon3_masaustu_sahne) */}
          <div className="hidden lg:block">{renderFrequencyRoomsSection(false)}</div>
        </div>

        {/* RIGHT COLUMN (Desktop 4 cols): UNIFIED "SANİYE ANILARI & CANLI AKIŞ" FROSTED GLASS PANEL */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col min-w-0 lg:sticky lg:top-6">
          <section
            aria-label="Saniye Anıları ve Canlı Akış"
            className="rounded-[28px] lh-glass-panel p-5 sm:p-6 flex flex-col space-y-4"
          >
            {/* Panel Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="m3-display-title text-[19px] text-white tracking-tight">
                  Saniye Anıları & Canlı Akış
                </h2>
                <p className="text-xs text-white/50 mt-0.5 tabular-nums">
                  Canlı Dinleyenler · {displayUsers.length + 1} aktif
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-[11px] font-medium text-white/65 tabular-nums shrink-0">
                {activeSongNotes.length} anı
              </span>
            </div>

            {/* Hairline-Divided Social Stream (NO Box-in-Box!) */}
            <div className="divide-y divide-white/[0.07]">
              {desktopStreamEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3 group"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (entry.userRef) onSelectUser(entry.userRef);
                    }}
                    className="w-10 h-10 rounded-full overflow-hidden shrink-0 ring-1 ring-white/15 bg-[#1C1D24] cursor-pointer"
                  >
                    {entry.avatarUrl ? (
                      <img
                        src={entry.avatarUrl}
                        alt={entry.userName}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-tr ${entry.avatarGradient} flex items-center justify-center text-xs font-bold text-white`}
                      >
                        {entry.avatarSeed}
                      </div>
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (entry.userRef) onSelectUser(entry.userRef);
                        }}
                        className="text-sm font-bold text-white hover:opacity-80 transition cursor-pointer truncate"
                      >
                        {entry.userName}
                      </button>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold tabular-nums shrink-0">
                        {entry.badgeLabel}
                      </span>
                    </div>

                    <p className="text-[13px] text-white/75 leading-relaxed line-clamp-2">
                      "{entry.quote}"
                    </p>

                    {/* Mini Album Thumbnail + Understated Tonal "Birlikte Dinle" Chip */}
                    <div className="flex items-center gap-2.5 pt-1">
                      {entry.song?.coverUrl && (
                        <img
                          src={entry.song.coverUrl}
                          alt={entry.song.title}
                          className="w-7 h-7 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(15);
                          if (entry.isMine || !entry.userRef) {
                            handleVibeRowSeek({
                              id: entry.id,
                              userName: entry.userName,
                              second: entry.second,
                            });
                          } else if (onStartCoListen && entry.song) {
                            onStartCoListen(entry.userRef, entry.song, entry.second);
                          } else {
                            onSeekSecond(entry.second);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.14)] hover:bg-[var(--m3-tonal-primary,#F3C48A)] text-[#F7DFC0] hover:text-[#0B0C0F] border border-[rgba(var(--m3-tonal-primary-rgb,243,196,138),0.26)] text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                      >
                        <Music className="w-3 h-3 shrink-0" strokeWidth={2} />
                        <span>
                          {entry.isMine ? `${formatTimeShort(entry.second)} Anına Sar` : 'Birlikte Dinle'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Inline Timestamped Memory Composer */}
            <NoteComposer
              customNoteText={customNoteText}
              onChangeCustomNoteText={setCustomNoteText}
              onSubmitNote={handleSendCustomNote}
            />

            {/* Quiet Single-Line Continuous Radio Footer */}
            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs">
              <span className="text-white/50 truncate">
                {nextRadioSong ? `Sıradaki: ${nextRadioSong.title}` : 'Sürekli Akış'}
              </span>
              <button
                type="button"
                onClick={() => onToggleAutoRadio?.(!autoRadioEnabled)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold active:scale-[0.96] transition cursor-pointer shrink-0 border ${
                  autoRadioEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                    : 'bg-white/[0.06] text-white/55 border-white/[0.10]'
                }`}
              >
                {autoRadioEnabled ? 'Radyo Açık' : 'Radyo Kapalı'}
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
});
LiveLoungeTab.displayName = 'LiveLoungeTab';
