import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Music,
  Play,
  ChevronRight,
  Search,
  X,
  Disc3,
  Radio,
  Sparkles,
} from 'lucide-react';
import { Song, UserPlaylist, PersonalMusicTaste, LoungeUser } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';
import {
  isMusicArtistOrChannel,
  NON_ARTIST_BLACKLIST,
  purgeNonMusicFromLocalStorage,
  getArtistArtwork,
} from '../services/artistFilterService';
import { triggerHaptic } from '../services/themeService';
import { LiveMiniEqualizer } from './LiveMiniEqualizer';
import {
  CURATED_FREQUENCY_ROOMS,
  CuratedFrequencyRoom,
  getCuratedRoomLiveState,
  getCachedCuratedTrackCover,
  resolveCuratedTrackCover,
} from '../services/curatedRoomsService';
import {
  getMomentDropsForSong,
  getTodayDailyDrop,
  getLocalDateKey,
  MOMENT_MOOD_TAGS,
} from '../services/momentDropsService';
import {
  CloudDailyDrop,
  mergeTodayDailyDrops,
  subscribeTodayCloudDailyDrops,
} from '../services/cloudMomentDropsService';
import { localizeGenreLabel } from '../services/listeningHistoryService';

const ARTIST_ARTWORK_CACHE_KEY = 'lisphere_artist_artwork_cache_v1';
const moduleArtistArtworkCache = new Map<string, string>();
let hasHydratedArtworkCache = false;
let hasPurgedRoomsSession = false;

function hydrateArtistArtworkCache(): Record<string, string> {
  if (!hasHydratedArtworkCache && typeof window !== 'undefined') {
    hasHydratedArtworkCache = true;
    try {
      const raw = localStorage.getItem(ARTIST_ARTWORK_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v) {
              moduleArtistArtworkCache.set(k.toLowerCase(), v);
            }
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  const obj: Record<string, string> = {};
  moduleArtistArtworkCache.forEach((v, k) => {
    obj[k] = v;
  });
  return obj;
}

function persistArtistArtworkCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(moduleArtistArtworkCache.entries()).slice(-120);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(ARTIST_ARTWORK_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

interface Props {
  currentSong: Song | null;
  onSelectRoom: (song: Song) => void;
  onJoinCuratedRoom?: (room: CuratedFrequencyRoom, song: Song, liveSecond: number) => void;
  activeCuratedRoomId?: string | null;
  syncedPlaylists?: UserPlaylist[];
  onPlayPlaylist?: (playlist: UserPlaylist) => void;
  onStartPersonalRadio?: () => void;
  favoriteArtists?: string[];
  favoriteSongs?: Song[];
  personalTaste?: PersonalMusicTaste;
  onStartArtistRadio?: (artistName: string) => void;
  users?: LoungeUser[];
  onSelectUser?: (user: LoungeUser) => void;
  onDirectChat?: (user: LoungeUser) => void;
  onSeekSecond?: (sec: number) => void;
  userCity?: string;
  onUpdateCity?: (city: string) => void;
  themeMode?: 'dark' | 'light';
  cloudUid?: string | null;
  userProfile?: {
    name: string;
    avatarSeed?: string;
    avatarInitials?: string;
    avatarUrl?: string;
    avatarGradient: string;
  };
  blockedUserIds?: string[];
  dailyDropsVersion?: number;
  onPlayDailyDrop?: (drop: CloudDailyDrop) => void;
  onGoToStage?: () => void;
}

type MoodTunerId = 'all' | 'energy' | 'night' | 'rock';
type ExploreLens = 'curated' | 'catalog';

interface ArtistRoomInfo {
  artist: string;
  genre: string;
  topSongTitle: string;
  songObj: Song;
  avatarGradient: string;
  avatarSeed: string;
  isPersonalFavorite: boolean;
  imageUrl?: string;
  moodTags: MoodTunerId[];
}

const GRADIENTS = [
  'from-zinc-800 to-zinc-950',
  'from-neutral-800 to-stone-950',
  'from-stone-800 to-neutral-950',
  'from-zinc-700 to-zinc-900',
  'from-neutral-700 to-neutral-950',
  'from-stone-700 to-stone-900',
];

const CURATED_DEFAULT_ARTISTS = [
  { artist: 'Duman', genre: 'Türkçe Rock · Grunge', song: SAMPLE_SONGS[0] },
  { artist: 'Mor ve Ötesi', genre: 'Alternatif Rock', song: SAMPLE_SONGS[1] },
  { artist: 'Arctic Monkeys', genre: 'Alternatif Rock · Post-Punk', song: SAMPLE_SONGS[2] },
  { artist: 'She Past Away', genre: 'Karanlık Dalga · Post-Punk', song: SAMPLE_SONGS[5] },
  { artist: 'Teoman', genre: 'Türkçe Rock · Akustik', song: SAMPLE_SONGS[4] },
  { artist: 'Jakuzi', genre: 'Synth Pop · Karanlık Synth', song: SAMPLE_SONGS[3] },
  { artist: 'Adamlar', genre: 'Alternatif Rock', song: null },
  { artist: 'Perdenin Ardındakiler', genre: 'Alternatif Pop', song: null },
  { artist: 'Madrigal', genre: 'Alternatif Rock', song: null },
  { artist: 'Şebnem Ferah', genre: 'Türkçe Rock', song: null },
  { artist: 'Daft Punk', genre: 'Elektronik · Fransız Elektronik', song: null },
  { artist: 'The Weeknd', genre: 'Synthwave · R&B', song: null },
  { artist: 'Tame Impala', genre: 'Psikedelik Rock', song: null },
];

const MOOD_TUNER_OPTIONS: { id: MoodTunerId; label: string; desc: string }[] = [
  { id: 'all', label: 'Tümü', desc: 'Tüm canlı odalar ve parçalar' },
  { id: 'night', label: 'Gece', desc: 'Karanlık dalga, synth pop ve gece tınıları' },
  { id: 'rock', label: 'Rock & Alternatif', desc: 'Türkçe Rock, alternatif gitar ve bağımsız tınılar' },
  { id: 'energy', label: 'Yüksek Enerji', desc: 'Yüksek BPM, elektronik ve dinamik ritimler' },
];

function inferArtistGenre(artistName: string, fallbackGenre?: string): string {
  const lower = artistName.toLowerCase();
  if (/duman|mor ve ötesi|teoman|şebnem ferah|pilli bebek|kurban|redd|model|athena|adamlar|madrigal|dedublüman|perdenin/i.test(lower)) {
    return 'Türkçe Rock · Alternatif';
  }
  if (/jakuzi|she past away|gaye su akyol|büyük ev ablukada|lin pehlivan/i.test(lower)) {
    return 'Karanlık Dalga · Synth Pop';
  }
  if (/arctic monkeys|the strokes|interpol|radiohead|nirvana|muse|placebo|the cure/i.test(lower)) {
    return 'Alternatif Rock · Post-Punk';
  }
  if (/daft punk|the weeknd|justice|kavinsky|gesaffelstein|depeche mode/i.test(lower)) {
    return 'Synthwave · Elektronik';
  }
  if (/tame impala|beach house|cigaratte|khruangbin|alt-j/i.test(lower)) {
    return 'Psikedelik · Alternatif';
  }
  if (/ezhel|ceza|sagopa|şam|motive|uzi|gazapizm|no\.1/i.test(lower)) {
    return 'Türkçe Rap · Hip-Hop';
  }
  if (fallbackGenre && fallbackGenre !== 'Genel' && fallbackGenre !== 'YouTube Music') {
    return localizeGenreLabel(fallbackGenre, 'Alternatif');
  }
  return 'Alternatif';
}

function inferMoodTags(artistName: string, genre: string): MoodTunerId[] {
  const combined = `${artistName} ${genre}`.toLowerCase();
  const tags: MoodTunerId[] = [];
  if (/rock|indie|alternatif|grunge|gitar|guitar|metal|punk|duman|mor ve ötesi|teoman|şebnem|adamlar|kurban|redd|athena|arctic monkeys|tame impala|madrigal|perdenin/i.test(combined)) {
    tags.push('rock');
  }
  if (/dark|synth|melankoli|akustik|gece|slow|post-punk|she past away|jakuzi|teoman|perdenin|dedublüman|madrigal/i.test(combined)) {
    tags.push('night');
  }
  if (/electronic|dance|rap|hip-hop|pop|upbeat|enerji|daft punk|the weeknd|athena|arctic monkeys|adamlar/i.test(combined)) {
    tags.push('energy');
  }
  if (tags.length === 0) {
    tags.push('rock', 'energy');
  }
  return tags;
}

const formatClock = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

/**
 * Full-Bleed Featured Curated Room Hero Poster (Cover ambient light + vinyl disc peek + monospace timecode)
 */
const FeaturedCuratedRoomHero: React.FC<{
  room: CuratedFrequencyRoom;
  nowMs: number;
  isJoined: boolean;
  realListenerCount: number;
  onJoin: (song: Song, liveSecond: number) => void;
}> = React.memo(({ room, nowMs, isJoined, realListenerCount, onJoin }) => {
  const live = getCuratedRoomLiveState(room, nowMs);
  const [coverError, setCoverError] = useState(false);
  const [resolvedCoverUrl, setResolvedCoverUrl] = useState<string | null>(() =>
    getCachedCuratedTrackCover(live.currentSong)
  );

  useEffect(() => {
    setCoverError(false);
    const cached = getCachedCuratedTrackCover(live.currentSong);
    setResolvedCoverUrl(cached);
    if (cached) return;
    let cancelled = false;
    void resolveCuratedTrackCover(live.currentSong).then((url) => {
      if (!cancelled && url) {
        setResolvedCoverUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [live.currentSong.id, live.currentSong.coverUrl, live.currentSong.artist, live.currentSong.title]);

  const effectiveCoverUrl = live.currentSong.coverUrl || resolvedCoverUrl || undefined;

  return (
    <div
      onClick={() => {
        triggerHaptic(16);
        const songWithCover = effectiveCoverUrl
          ? { ...live.currentSong, coverUrl: effectiveCoverUrl }
          : live.currentSong;
        onJoin(songWithCover, live.currentSecond);
      }}
      className="relative overflow-hidden rounded-[28px] min-h-[258px] sm:min-h-[276px] p-5 sm:p-6 flex flex-col justify-between gap-4 group cursor-pointer active:scale-[0.988] transition-transform duration-200 bg-[#111116] shadow-[0_26px_70px_-16px_rgba(0,0,0,0.88)]"
    >
      {/* Full-Bleed Luminous Cover Backdrop + Ambient Gradient */}
      <div
        className={`absolute inset-0 bg-gradient-to-br ${
          live.currentSong.coverGradient || room.accentGradient
        } opacity-85`}
        aria-hidden="true"
      />
      {effectiveCoverUrl && !coverError && (
        <img
          src={effectiveCoverUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setCoverError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-[2px] brightness-[0.68] saturate-125 group-hover:scale-[1.13] transition-transform duration-700"
          aria-hidden="true"
        />
      )}
      <div
        className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/62 to-[#08080A]/22"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 rounded-[28px] ring-1 ring-inset ring-white/[0.11] pointer-events-none"
        aria-hidden="true"
      />

      {/* Top Row: Frosted CANLI Badge + Real Listener / Room Tag */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md text-[10.5px] font-mono font-semibold tracking-wider text-white uppercase">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
          <span>CANLI</span>
        </span>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md text-[11px] font-medium text-white/80">
          {isJoined ? (
            <>
              <LiveMiniEqualizer />
              <span className="text-white font-semibold">
                {realListenerCount > 0 ? `Sen + ${realListenerCount}` : 'Odadasın'}
              </span>
            </>
          ) : realListenerCount > 0 ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="font-mono text-emerald-300">{realListenerCount} canlı</span>
            </>
          ) : (
            <span>{room.vibeTag}</span>
          )}
        </span>
      </div>

      {/* Center-Bottom: Editorial Headline + Monospace Track + Vinyl Disc Peek */}
      <div className="relative z-10 space-y-3.5 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="font-editorial text-[26px] sm:text-[31px] text-white leading-[1.06] tracking-[-0.03em] line-clamp-2 drop-shadow-[0_2px_14px_rgba(0,0,0,0.6)]">
              {room.title}
            </h2>
            <p className="font-mono text-[11px] sm:text-xs text-white/75 tracking-tight truncate uppercase">
              {formatClock(live.currentSecond)} · {live.currentSong.artist} — {live.currentSong.title}
            </p>
          </div>

          {/* Signature Album Sleeve + Subtle Spinning Glossy Vinyl Peek */}
          <div className="relative shrink-0 pr-5 sm:pr-6">
            <div
              className="ls-vinyl-disc absolute top-1/2 -translate-y-1/2 right-0 w-[62px] h-[62px] sm:w-[70px] sm:h-[70px]"
              data-playing="true"
              aria-hidden="true"
            />
            <div className="relative z-10 w-[66px] h-[66px] sm:w-[74px] sm:h-[74px] rounded-[14px] overflow-hidden bg-[#141418] shadow-[0_14px_30px_rgba(0,0,0,0.75)] ring-1 ring-white/20">
              <div
                className={`absolute inset-0 bg-gradient-to-tr ${
                  live.currentSong.coverGradient || room.accentGradient
                } flex items-center justify-center`}
              >
                <Music className="w-5 h-5 text-white/75" strokeWidth={1.75} />
              </div>
              {effectiveCoverUrl && !coverError && (
                <img
                  src={effectiveCoverUrl}
                  alt={live.currentSong.title}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setCoverError(true)}
                  className="relative z-10 w-full h-full object-cover"
                />
              )}
            </div>
          </div>
        </div>

        {/* Crisp Pure-White Studio Progress Scrubber */}
        <div className="relative h-[3px] w-full rounded-full bg-white/15 overflow-visible">
          <div
            className="h-full rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.6)] transition-[width] duration-700 ease-linear relative"
            style={{ width: `${Math.max(4, live.progressPercent)}%` }}
          >
            <span
              aria-hidden="true"
              className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]"
            />
          </div>
        </div>

        {/* Bottom Action Row: Pure White Pill CTA + Next Up */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <span
            className={`px-5 py-2 rounded-full text-xs font-bold shrink-0 inline-flex items-center gap-1.5 transition ${
              isJoined ? 'ls-vinyl-join-btn text-white' : 'm3-tonal-cta'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" strokeWidth={2} />
            <span>{isJoined ? 'Odadasın' : 'Odaya Gir'}</span>
          </span>

          <span className="text-[11px] text-white/55 truncate">
            Sonraki: <span className="text-white/85 font-medium">{live.nextSong.title}</span>
          </span>
        </div>
      </div>
    </div>
  );
});
FeaturedCuratedRoomHero.displayName = 'FeaturedCuratedRoomHero';

/**
 * Borderless Numbered Editorial Room Index Row (01, 02, 03 — Instant Zero-Friction Scanning)
 */
const CuratedRoomRow: React.FC<{
  room: CuratedFrequencyRoom;
  indexNumber: number;
  nowMs: number;
  isJoined: boolean;
  realListenerCount: number;
  onJoin: (song: Song, liveSecond: number) => void;
}> = React.memo(({ room, indexNumber, nowMs, isJoined, realListenerCount, onJoin }) => {
  const live = getCuratedRoomLiveState(room, nowMs);
  const [coverError, setCoverError] = useState(false);
  const [resolvedCoverUrl, setResolvedCoverUrl] = useState<string | null>(() =>
    getCachedCuratedTrackCover(live.currentSong)
  );

  useEffect(() => {
    setCoverError(false);
    const cached = getCachedCuratedTrackCover(live.currentSong);
    setResolvedCoverUrl(cached);
    if (cached) return;
    let cancelled = false;
    void resolveCuratedTrackCover(live.currentSong).then((url) => {
      if (!cancelled && url) {
        setResolvedCoverUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [live.currentSong.id, live.currentSong.coverUrl, live.currentSong.artist, live.currentSong.title]);

  const effectiveCoverUrl = live.currentSong.coverUrl || resolvedCoverUrl || undefined;
  const formattedIndex = String(indexNumber).padStart(2, '0');

  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic(16);
        const songWithCover = effectiveCoverUrl
          ? { ...live.currentSong, coverUrl: effectiveCoverUrl }
          : live.currentSong;
        onJoin(songWithCover, live.currentSecond);
      }}
      className={`w-full py-3.5 px-1.5 sm:px-2.5 flex items-center justify-between gap-3 text-left group cursor-pointer active:scale-[0.988] transition rounded-2xl ${
        isJoined ? 'bg-white/[0.06]' : 'hover:bg-white/[0.035]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Editorial Monospace Index */}
        <span
          className={`font-mono text-xs w-5 shrink-0 text-center ${
            isJoined ? 'text-white font-semibold' : 'text-white/35'
          }`}
        >
          {formattedIndex}
        </span>

        {/* Crisp 56x56 Album Cover */}
        <div className="relative w-14 h-14 rounded-[14px] overflow-hidden bg-[#141418] shrink-0 shadow-[0_10px_24px_rgba(0,0,0,0.55)]">
          <div
            className={`absolute inset-0 bg-gradient-to-tr ${
              live.currentSong.coverGradient || room.accentGradient
            } flex items-center justify-center`}
          >
            <Music className="w-4 h-4 text-white/75" strokeWidth={1.75} />
          </div>
          {effectiveCoverUrl && !coverError && (
            <img
              src={effectiveCoverUrl}
              alt={live.currentSong.title}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setCoverError(true)}
              className="relative z-10 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          )}
        </div>

        {/* High-Contrast Room Title + Live Track */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[14.5px] font-bold text-white leading-snug truncate">
              {room.title}
            </span>
            {realListenerCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            )}
          </div>
          <div className="text-xs text-[#9898A3] truncate mt-0.5">
            {live.currentSong.title} · {live.currentSong.artist}
          </div>
        </div>
      </div>

      {/* Right: Monospace Live Clock + Crisp Live EQ */}
      <div className="flex items-center gap-2.5 shrink-0 pl-1">
        <span className="font-mono text-xs text-white/65">
          {formatClock(live.currentSecond)}
        </span>
        <span className={isJoined ? 'opacity-100' : 'opacity-65 group-hover:opacity-100 transition'}>
          <LiveMiniEqualizer tone="white" />
        </span>
      </div>
    </button>
  );
});
CuratedRoomRow.displayName = 'CuratedRoomRow';

/**
 * Memoized Borderless Artist Tile
 */
const ArtistCardCompact: React.FC<{
  room: ArtistRoomInfo;
  isCurrentArtist: boolean;
  onEnter: () => void;
}> = React.memo(({ room, isCurrentArtist, onEnter }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [room.imageUrl]);

  return (
    <div
      onClick={onEnter}
      className={`w-full p-3.5 h-full rounded-[22px] active:scale-[0.98] transition-all duration-200 cursor-pointer flex flex-col items-center justify-between text-center group ${
        isCurrentArtist
          ? 'bg-white/[0.09] shadow-lg'
          : 'bg-white/[0.03] hover:bg-white/[0.06]'
      }`}
    >
      <div className="flex flex-col items-center w-full min-w-0">
        <div className="relative mb-2.5 w-16 h-16 rounded-2xl overflow-hidden shrink-0 shadow-[0_10px_24px_rgba(0,0,0,0.5)]">
          <div
            className={`absolute inset-0 bg-gradient-to-tr ${room.avatarGradient} flex items-center justify-center text-white font-bold text-sm`}
          >
            <span>{room.avatarSeed}</span>
          </div>
          {room.imageUrl && !imgError && (
            <img
              src={room.imageUrl}
              alt={room.artist}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="relative z-10 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          )}
        </div>

        <span className="text-[13px] font-bold text-white truncate w-full">
          {room.artist}
        </span>
        <span className="text-xs text-[#9898A3] truncate w-full mt-0.5">
          {room.topSongTitle}
        </span>
      </div>

      <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-white/55 font-medium truncate max-w-full">
        <Radio className="w-3 h-3 shrink-0 text-white/70" strokeWidth={1.8} />
        <span className="truncate">{localizeGenreLabel(room.genre.split('·')[0].trim(), 'Alternatif')}</span>
      </div>
    </div>
  );
});
ArtistCardCompact.displayName = 'ArtistCardCompact';

/**
 * Memoized Borderless Track Row (Shows real saved Moment Drops count, zero fake numbers)
 */
const SongRoomRow: React.FC<{
  song: Song;
  isCurrent: boolean;
  momentsCount: number;
  onSelect: () => void;
  formatDuration: (secs: number) => string;
}> = React.memo(({ song, isCurrent, momentsCount, onSelect, formatDuration }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [song.coverUrl]);

  return (
    <div
      onClick={onSelect}
      className={`p-3 rounded-[20px] flex items-center justify-between gap-3 group cursor-pointer active:scale-[0.98] transition min-h-[68px] ${
        isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative w-12 h-12 rounded-[12px] overflow-hidden bg-[#141418] shrink-0 shadow-md">
          <div
            className={`absolute inset-0 bg-gradient-to-tr ${
              song.coverGradient || 'from-zinc-700 to-zinc-900'
            } flex items-center justify-center`}
          >
            <Music className="w-4 h-4 text-white/80" strokeWidth={1.75} />
          </div>
          {song.coverUrl && !imgError && (
            <img
              src={song.coverUrl}
              alt={song.album}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="relative z-10 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="text-sm font-semibold text-white truncate">
            {song.title}
          </div>
          <div className="text-xs text-[#9898A3] truncate mt-0.5">
            {song.artist} · <span className="font-mono">{formatDuration(song.durationSeconds)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {momentsCount > 0 ? (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white/[0.09] text-white">
            {momentsCount} iz
          </span>
        ) : (
          <span className="text-[11px] text-white/40 hidden sm:inline">İz bırak</span>
        )}
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
            isCurrent
              ? 'm3-tonal-cta'
              : 'bg-white/[0.06] text-white/75 group-hover:bg-white group-hover:text-[#08080A]'
          }`}
        >
          <ChevronRight className="w-4 h-4" strokeWidth={1.85} />
        </div>
      </div>
    </div>
  );
});
SongRoomRow.displayName = 'SongRoomRow';

export const RoomsTab: React.FC<Props> = React.memo(({
  currentSong,
  onSelectRoom,
  onJoinCuratedRoom,
  activeCuratedRoomId,
  syncedPlaylists = [],
  onStartPersonalRadio,
  favoriteArtists = [],
  favoriteSongs = [],
  personalTaste,
  onStartArtistRadio,
  users = [],
  onSeekSecond,
  cloudUid = null,
  userProfile,
  blockedUserIds = [],
  dailyDropsVersion = 0,
  onPlayDailyDrop,
  onGoToStage,
}) => {
  const [exploreLens, setExploreLens] = useState<ExploreLens>('curated');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRoomSearch, setShowRoomSearch] = useState(false);
  const [selectedMood, setSelectedMood] = useState<MoodTunerId>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [artistArtworkMap, setArtistArtworkMap] = useState<Record<string, string>>(
    () => hydrateArtistArtworkCache()
  );
  const [cloudDailyDrops, setCloudDailyDrops] = useState<CloudDailyDrop[]>([]);
  const hasPurgedSessionRef = useRef<boolean>(hasPurgedRoomsSession);

  const [visibleArtistsCount, setVisibleArtistsCount] = useState<number>(8);
  const [allModeSongLimit, setAllModeSongLimit] = useState<number>(6);

  const todayDateKey = useMemo(() => getLocalDateKey(new Date(nowMs)), [Math.floor(nowMs / 60000)]);

  useEffect(() => {
    setCloudDailyDrops([]);
    if (!cloudUid) return;
    return subscribeTodayCloudDailyDrops({
      dateKey: todayDateKey,
      myUid: cloudUid,
      onUpdate: setCloudDailyDrops,
    });
  }, [cloudUid, todayDateKey]);

  const todayDailyDrops = useMemo(() => {
    const localDrop = getTodayDailyDrop();
    return mergeTodayDailyDrops({
      cloudDrops: cloudDailyDrops,
      localDrop,
      myUid: cloudUid,
      myName: userProfile?.name || 'Sen',
      myInitials: userProfile?.avatarInitials || userProfile?.avatarSeed || 'SN',
      myAvatarUrl: userProfile?.avatarUrl,
      myGradient: userProfile?.avatarGradient,
      blockedUserIds,
      dateKey: todayDateKey,
    });
  }, [cloudDailyDrops, cloudUid, userProfile, blockedUserIds, todayDateKey, dailyDropsVersion]);

  // Live 1-second UTC clock ticker so all 6 curated rooms stay synchronized visibly
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const allUserTracks = useMemo(() => {
    const list: Song[] = [...favoriteSongs];
    for (const pl of syncedPlaylists) {
      if (pl.tracks && pl.tracks.length > 0) {
        list.push(...pl.tracks);
      }
    }
    return list;
  }, [favoriteSongs, syncedPlaylists]);

  useEffect(() => {
    if (hasPurgedSessionRef.current || hasPurgedRoomsSession) return;
    hasPurgedSessionRef.current = true;
    hasPurgedRoomsSession = true;
    purgeNonMusicFromLocalStorage(allUserTracks);
  }, [allUserTracks]);

  const baseArtistRooms: ArtistRoomInfo[] = useMemo(() => {
    const artistSources = [
      ...favoriteArtists,
      ...allUserTracks.map((t) => t.artist).filter(Boolean),
      ...(personalTaste?.topArtists || []),
    ];

    const seen = new Set<string>();
    const result: ArtistRoomInfo[] = [];

    const addArtist = (artistName: string, isPersonal: boolean, fallbackSong?: Song | null, explicitGenre?: string) => {
      const clean = (artistName || '').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) return;
      if (!isMusicArtistOrChannel(clean) || NON_ARTIST_BLACKLIST.test(clean)) return;
      seen.add(lower);

      const matchingTrack =
        fallbackSong ||
        allUserTracks.find((t) => t.artist.toLowerCase() === lower) ||
        SAMPLE_SONGS.find((s) => s.artist.toLowerCase() === lower);

      const genre = explicitGenre || inferArtistGenre(clean, matchingTrack?.genre);
      const songObj: Song = matchingTrack || {
        id: `artist-room-${lower.replace(/[^a-z0-9]+/g, '-')}`,
        title: `${clean} Frekansı`,
        artist: clean,
        album: 'Sanatçı Radyosu',
        genre,
        rawMediaTitle: `${clean} - Frekans`,
        coverGradient: GRADIENTS[result.length % GRADIENTS.length],
        durationSeconds: 215,
        bpm: 118,
        keyNote: 'Am',
        catalogNumber: `ART-${result.length + 1}`,
        releaseYear: 2026,
        soundType: 'indie',
        timelineMarkers: [],
        lyrics: [],
      };

      const initials = clean
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

      result.push({
        artist: clean,
        genre,
        topSongTitle: matchingTrack ? matchingTrack.title : 'Sanatçı Radyosu',
        songObj,
        avatarGradient: GRADIENTS[result.length % GRADIENTS.length],
        avatarSeed: initials || 'AR',
        isPersonalFavorite: isPersonal,
        imageUrl: matchingTrack?.coverUrl || undefined,
        moodTags: inferMoodTags(clean, genre),
      });
    };

    for (const a of artistSources) {
      addArtist(a, true);
    }

    for (const def of CURATED_DEFAULT_ARTISTS) {
      addArtist(def.artist, false, def.song, def.genre);
    }

    return result;
  }, [favoriteArtists, allUserTracks, personalTaste]);

  const artistRooms: ArtistRoomInfo[] = useMemo(() => {
    return baseArtistRooms.map((r) => ({
      ...r,
      imageUrl: r.imageUrl || artistArtworkMap[r.artist.toLowerCase()] || undefined,
    }));
  }, [baseArtistRooms, artistArtworkMap]);

  useEffect(() => {
    let cancelled = false;
    const missing = artistRooms
      .slice(0, visibleArtistsCount + 4)
      .filter((r) => !r.imageUrl && !moduleArtistArtworkCache.has(r.artist.toLowerCase()));

    if (missing.length === 0) return;

    (async () => {
      for (const item of missing.slice(0, 6)) {
        if (cancelled) return;
        try {
          const url = await getArtistArtwork(item.artist);
          if (url && !cancelled) {
            const key = item.artist.toLowerCase();
            moduleArtistArtworkCache.set(key, url);
            persistArtistArtworkCache();
            setArtistArtworkMap((prev) => ({ ...prev, [key]: url }));
          }
        } catch {
          // ignore lookup errors
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [artistRooms, visibleArtistsCount]);

  const songRoomsWithMoods = useMemo(() => {
    const seen = new Set<string>();
    const combined: Song[] = [];

    const addSong = (s: Song | null | undefined) => {
      if (!s || !s.title || !s.artist) return;
      if (NON_ARTIST_BLACKLIST.test(s.artist)) return;
      const key = `${s.artist.toLowerCase()}::${s.title.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      combined.push(s);
    };

    if (currentSong) addSong(currentSong);
    for (const s of allUserTracks.slice(0, 16)) addSong(s);
    for (const s of SAMPLE_SONGS) addSong(s);

    return combined.map((song) => ({
      song,
      moods: inferMoodTags(song.artist, song.genre || ''),
    }));
  }, [currentSong, allUserTracks]);

  const filteredCuratedRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CURATED_FREQUENCY_ROOMS.filter((room) => {
      const matchSearch =
        q === '' ||
        room.title.toLowerCase().includes(q) ||
        room.subtitle.toLowerCase().includes(q) ||
        room.vibeTag.toLowerCase().includes(q) ||
        room.tracks.some(
          (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
        );
      const matchMood =
        selectedMood === 'all' ||
        (selectedMood === 'night' && (room.moodCategory === 'night' || room.moodCategory === 'calm')) ||
        (selectedMood === 'rock' && room.moodCategory === 'rock') ||
        (selectedMood === 'energy' && room.moodCategory === 'energy');
      return matchSearch && matchMood;
    });
  }, [searchQuery, selectedMood]);

  const filteredArtistRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return artistRooms.filter((r) => {
      const matchSearch =
        q === '' ||
        r.artist.toLowerCase().includes(q) ||
        r.topSongTitle.toLowerCase().includes(q) ||
        r.genre.toLowerCase().includes(q);
      const matchMood = selectedMood === 'all' || r.moodTags.includes(selectedMood);
      return matchSearch && matchMood;
    });
  }, [artistRooms, searchQuery, selectedMood]);

  const filteredSongRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songRoomsWithMoods
      .filter(({ song: s, moods }) => {
        const matchSearch =
          q === '' ||
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          (s.genre || '').toLowerCase().includes(q);
        const matchMood = selectedMood === 'all' || moods.includes(selectedMood);
        return matchSearch && matchMood;
      })
      .map(({ song }) => song);
  }, [songRoomsWithMoods, searchQuery, selectedMood]);

  // Honest real-user count only (zero fabricated numbers)
  const realOnlineUsers = useMemo(
    () => users.filter((u) => u.isRealUser && u.isOnline),
    [users]
  );

  const countRealUsersInCuratedRoom = useCallback(
    (room: CuratedFrequencyRoom) => {
      const live = getCuratedRoomLiveState(room, nowMs);
      const roomSongIds = new Set(room.tracks.map((t) => t.id));
      return realOnlineUsers.filter(
        (u) =>
          u.currentSong?.id === `room:${room.id}` ||
          u.currentSong?.id === live.currentSong.id ||
          (u.currentSong?.id && roomSongIds.has(u.currentSong.id))
      ).length;
    },
    [nowMs, realOnlineUsers]
  );

  const handleEnterArtistRoom = useCallback(
    (room: ArtistRoomInfo) => {
      triggerHaptic(15);
      if (onStartArtistRadio) {
        onStartArtistRadio(room.artist);
      } else {
        onSelectRoom(room.songObj);
      }
    },
    [onStartArtistRadio, onSelectRoom]
  );

  const handleJoinCurated = useCallback(
    (room: CuratedFrequencyRoom, song: Song, liveSecond: number) => {
      if (onJoinCuratedRoom) {
        onJoinCuratedRoom(room, song, liveSecond);
      } else {
        onSelectRoom(song);
        onSeekSecond?.(liveSecond);
      }
    },
    [onJoinCuratedRoom, onSelectRoom, onSeekSecond]
  );

  const formatDuration = useCallback((secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }, []);

  const hasActiveSearch = searchQuery.trim().length > 0;
  const featuredRoom =
    exploreLens === 'curated' && !hasActiveSearch && filteredCuratedRooms.length > 0
      ? filteredCuratedRooms[0]
      : null;
  const indexedRooms = featuredRoom
    ? filteredCuratedRooms.slice(1)
    : filteredCuratedRooms;

  return (
    <div className="flex-1 flex flex-col px-4 sm:px-6 lg:px-8 mt-1.5 sm:mt-4 pb-8 max-w-2xl lg:max-w-6xl mx-auto w-full space-y-5 select-none">
      {/* LENS 1: CANLI ODALAR — HERO POSTER + BORDERLESS NUMBERED ROOM INDEX */}
      {exploreLens === 'curated' && (
        <div className="space-y-5">
          {/* Desktop Top Subtle Header Bar (Mobile uses airy TopHeader directly above Hero) */}
          <div className="hidden lg:flex items-center justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl text-white tracking-tight">Keşfet</h1>
              <p className="text-xs text-[#9898A3] mt-0.5">
                Küresel saatle senkron akan canlı frekans odaları
              </p>
            </div>
            <div className="flex items-center gap-2">
              {realOnlineUsers.length > 0 && (
                <span className="px-3 py-1.5 rounded-full bg-white/[0.05] text-white/85 text-xs font-mono flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>{realOnlineUsers.length} aktif</span>
                </span>
              )}
              {onStartPersonalRadio && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(16);
                    onStartPersonalRadio();
                  }}
                  className="ls-vinyl-join-btn px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Kişisel Frekansım</span>
                </button>
              )}
            </div>
          </div>

          {/* FEATURED LIVE ROOM HERO POSTER (Full-bleed artwork + vinyl peek + pure-white CTA) */}
          {featuredRoom && (
            <FeaturedCuratedRoomHero
              room={featuredRoom}
              nowMs={nowMs}
              isJoined={activeCuratedRoomId === featuredRoom.id}
              realListenerCount={countRealUsersInCuratedRoom(featuredRoom)}
              onJoin={(song, liveSecond) => handleJoinCurated(featuredRoom, song, liveSecond)}
            />
          )}

          {/* AÇIK ODALAR HEADER + LENS SWITCH + MOOD FILTERS */}
          <section aria-label="Açık Odalar" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="font-editorial text-[19px] sm:text-[21px] text-white tracking-[-0.025em] truncate">
                  Açık Odalar
                </h2>
                {realOnlineUsers.length > 0 && (
                  <span className="lg:hidden inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{realOnlineUsers.length} Canlı</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setShowRoomSearch((prev) => !prev);
                  }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                    showRoomSearch || hasActiveSearch
                      ? 'bg-white text-[#08080A]'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white'
                  }`}
                  aria-label="Odalarda ara"
                  title="Odalarda ara"
                >
                  <Search className="w-3.5 h-3.5" strokeWidth={2} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    setExploreLens('catalog');
                  }}
                  className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-white/85 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Disc3 className="w-3.5 h-3.5" strokeWidth={1.85} />
                  <span>Parça &amp; Sanatçı</span>
                </button>
              </div>
            </div>

            {/* On-Demand Inline Room Filter Search */}
            {(showRoomSearch || hasActiveSearch) && (
              <div className="relative">
                <Search
                  className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.8}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Frekans odası, sanatçı veya ruh hali ara..."
                  className="w-full pl-10 pr-9 py-2.5 bg-white/[0.05] border border-white/[0.08] focus:border-white/25 rounded-full text-xs text-white placeholder:text-white/45 focus:outline-none transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-white cursor-pointer"
                    aria-label="Temizle"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}

            {/* Clean Mood Filter Pills (Pure White Active + Translucent Obsidian Inactive) */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pr-6 sm:pr-0 ls-scroll-fade-r sm:[mask-image:none]">
              {MOOD_TUNER_OPTIONS.map((mood) => {
                const isSelected = selectedMood === mood.id;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      setSelectedMood(mood.id);
                    }}
                    title={mood.desc}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-white text-[#08080A] shadow-sm'
                        : 'bg-white/[0.06] hover:bg-white/[0.11] text-white/75 hover:text-white'
                    }`}
                  >
                    {mood.label}
                  </button>
                );
              })}
              {onStartPersonalRadio && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(16);
                    onStartPersonalRadio();
                  }}
                  className="lg:hidden px-3.5 py-1.5 text-xs font-semibold rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Kişisel Frekansım</span>
                </button>
              )}
            </div>

            {/* BORDERLESS NUMBERED EDITORIAL ROOM INDEX (01, 02, 03...) */}
            {filteredCuratedRooms.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#9898A3] rounded-[24px] bg-white/[0.03]">
                Aramanıza uygun canlı frekans odası bulunamadı.
              </div>
            ) : indexedRooms.length > 0 ? (
              <div className="divide-y divide-white/[0.06] lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
                {indexedRooms.map((room, idx) => (
                  <div
                    key={room.id}
                    className="lg:border-b lg:border-white/[0.06]"
                  >
                    <CuratedRoomRow
                      room={room}
                      indexNumber={idx + 1}
                      nowMs={nowMs}
                      isJoined={activeCuratedRoomId === room.id}
                      realListenerCount={countRealUsersInCuratedRoom(room)}
                      onJoin={(song, liveSecond) => handleJoinCurated(room, song, liveSecond)}
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {/* BUGÜNÜN SANİYELERİ — Real Daily Drop Community Stream (Zero Fake Entries) */}
          <section aria-label="Bugünün Saniyeleri" className="pt-2 space-y-3 border-t border-white/[0.06]">
            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-white/80 shrink-0" strokeWidth={1.85} />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-white tracking-tight truncate">
                    Bugünün Saniyeleri
                  </h2>
                  <p className="text-[11px] text-[#9898A3] truncate">
                    Günün akışında sabitlenen gerçek saniye izleri
                  </p>
                </div>
              </div>
              {todayDailyDrops.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white/[0.09] text-white shrink-0">
                  {todayDailyDrops.length} an
                </span>
              )}
            </div>

            {todayDailyDrops.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {todayDailyDrops.map((drop) => {
                  const moodLabel =
                    MOMENT_MOOD_TAGS.find((t) => t.id === drop.moodTag)?.label || 'Gece';
                  return (
                    <button
                      key={drop.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(16);
                        onPlayDailyDrop?.(drop);
                      }}
                      className="p-4 rounded-[22px] bg-white/[0.035] hover:bg-white/[0.06] active:scale-[0.985] transition text-left flex flex-col justify-between gap-3 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full overflow-hidden shrink-0 bg-gradient-to-tr ${drop.authorGradient} flex items-center justify-center text-[10px] font-bold text-white`}
                          >
                            {drop.authorAvatarUrl ? (
                              <img
                                src={drop.authorAvatarUrl}
                                alt={drop.authorName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span>{drop.authorInitials}</span>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-white truncate">
                            {drop.isMine ? 'Sen' : drop.authorName}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.06] text-[#9898A3] shrink-0">
                          {moodLabel}
                        </span>
                      </div>

                      <p className="text-xs italic text-white/85 leading-relaxed line-clamp-2">
                        “{drop.note}”
                      </p>

                      <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-white/[0.06] w-full">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-gradient-to-tr ${drop.coverGradient} flex items-center justify-center`}
                          >
                            {drop.coverUrl ? (
                              <img
                                src={drop.coverUrl}
                                alt={drop.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Music className="w-3.5 h-3.5 text-white/75" strokeWidth={1.75} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {drop.title}
                            </div>
                            <div className="text-[11px] text-[#9898A3] truncate">{drop.artist}</div>
                          </div>
                        </div>

                        <span className="m3-tonal-cta px-2.5 py-1 rounded-full text-[11px] font-mono font-bold shrink-0 inline-flex items-center gap-1">
                          <Play className="w-2.5 h-2.5 fill-current" strokeWidth={2} />
                          <span>{formatClock(drop.second)}</span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-[22px] bg-white/[0.03] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    Bugün henüz sabitlenen bir saniye yok
                  </div>
                  <p className="text-[11px] text-[#9898A3] mt-0.5 leading-relaxed">
                    Sahnede çalan parçanın vurucu saniyesini sabitleyip günün akışını başlatabilirsin.
                  </p>
                </div>
                {onGoToStage && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(14);
                      onGoToStage();
                    }}
                    className="ls-vinyl-join-btn px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                  >
                    <Sparkles className="w-3 h-3 text-white" />
                    <span>Sahneye Git</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* LENS 2: PARÇA & SANATÇI KEŞFİ (Track Moment Threads + Artist Frequencies) */}
      {exploreLens === 'catalog' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-editorial text-xl sm:text-2xl text-white tracking-tight">
              Parça &amp; Sanatçı
            </h1>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                setExploreLens('curated');
              }}
              className="px-3.5 py-1.5 rounded-full bg-white text-[#08080A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
            >
              <Radio className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Canlı Odalar</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.8}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Sanatçı veya şarkı ara..."
                className="w-full pl-10 pr-9 py-2.5 bg-white/[0.05] border border-white/[0.08] focus:border-white/25 rounded-full text-xs text-white placeholder:text-white/45 focus:outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-white cursor-pointer"
                  aria-label="Temizle"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 pr-6 sm:pr-0 ls-scroll-fade-r sm:[mask-image:none]">
              {MOOD_TUNER_OPTIONS.map((mood) => {
                const isSelected = selectedMood === mood.id;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      setSelectedMood(mood.id);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-white text-[#08080A] shadow-sm'
                        : 'bg-white/[0.06] hover:bg-white/[0.11] text-white/75 hover:text-white'
                    }`}
                  >
                    {mood.label}
                  </button>
                );
              })}
            </div>
          </div>

          {onStartPersonalRadio && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(18);
                onStartPersonalRadio();
              }}
              className="w-full px-4 py-3.5 rounded-[22px] bg-white/[0.05] hover:bg-white/[0.08] flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="m3-tonal-cta w-9 h-9 rounded-full flex items-center justify-center shrink-0">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" strokeWidth={1.9} />
                </span>
                <span className="text-xs sm:text-sm font-bold text-white truncate">
                  Kişisel Frekansına Gir
                </span>
                <span className="hidden sm:inline text-xs text-white/60 truncate">
                  ·{' '}
                  {favoriteArtists.length > 0
                    ? favoriteArtists
                        .filter((a) => !NON_ARTIST_BLACKLIST.test(a))
                        .slice(0, 2)
                        .join(', ')
                    : 'Zevkine özel canlı akış'}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#9898A3] group-hover:text-white transition shrink-0" />
            </button>
          )}

          {/* Section 1: Parça Sahneleri */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#9898A3]">
              <span className="font-bold text-white text-sm">Parça Sahneleri</span>
              <span className="font-mono text-xs">
                {Math.min(allModeSongLimit, filteredSongRooms.length)} / {filteredSongRooms.length}
              </span>
            </div>

            {filteredSongRooms.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#9898A3]">
                Aramanıza uygun parça bulunamadı.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] sm:divide-y-0 sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:gap-2">
                {filteredSongRooms.slice(0, allModeSongLimit).map((song, index) => {
                  const isCurrent = Boolean(currentSong && song.id === currentSong.id);
                  const momentsCount = getMomentDropsForSong(song).length;
                  return (
                    <SongRoomRow
                      key={song.id || index}
                      song={song}
                      isCurrent={isCurrent}
                      momentsCount={momentsCount}
                      onSelect={() => {
                        triggerHaptic(15);
                        onSelectRoom(song);
                      }}
                      formatDuration={formatDuration}
                    />
                  );
                })}
              </div>
            )}

            {filteredSongRooms.length > allModeSongLimit && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setAllModeSongLimit((prev) => prev + 6);
                  }}
                  className="w-full py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-semibold text-white transition cursor-pointer"
                >
                  Daha Fazla Parça Göster (+{filteredSongRooms.length - allModeSongLimit})
                </button>
              </div>
            )}
          </section>

          {/* Section 2: Sanatçı Frekansları */}
          <section className="space-y-3 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-sm">Sanatçı Frekansları</span>
                <span className="text-[#9898A3] font-mono">({filteredArtistRooms.length})</span>
              </div>
              {filteredArtistRooms.length > visibleArtistsCount && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setVisibleArtistsCount((prev) => prev + 12);
                  }}
                  className="text-white hover:underline font-semibold text-xs transition cursor-pointer"
                >
                  Daha Fazla (+{filteredArtistRooms.length - visibleArtistsCount})
                </button>
              )}
            </div>

            {filteredArtistRooms.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#9898A3]">
                Aramanıza uygun müzik sanatçısı bulunamadı.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 w-full">
                {filteredArtistRooms.slice(0, visibleArtistsCount).map((room) => {
                  const isCurrentArtist = Boolean(
                    currentSong && currentSong.artist.toLowerCase() === room.artist.toLowerCase()
                  );
                  return (
                    <ArtistCardCompact
                      key={room.artist}
                      room={room}
                      isCurrentArtist={isCurrentArtist}
                      onEnter={() => handleEnterArtistRoom(room)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
});
RoomsTab.displayName = 'RoomsTab';
