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
  Clock,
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
 * Curated Always-On UTC-Synced Room Card (Zero Fake Listener Counts)
 */
const CuratedRoomCard: React.FC<{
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

  const momentsCount = useMemo(
    () => getMomentDropsForSong(live.currentSong).length,
    [live.currentSong]
  );

  return (
    <div
      onClick={() => {
        triggerHaptic(16);
        const songWithCover = effectiveCoverUrl
          ? { ...live.currentSong, coverUrl: effectiveCoverUrl }
          : live.currentSong;
        onJoin(songWithCover, live.currentSecond);
      }}
      className={`p-4 sm:p-5 rounded-[26px] flex flex-col justify-between gap-4 group cursor-pointer active:scale-[0.985] transition-all duration-200 ${
        isJoined
          ? 'ls-hero-stage ring-1 ring-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.38)]'
          : 'ls-glass-panel hover:border-white/[0.18]'
      }`}
    >
      {/* Top Row: Room Identity + Honest Sync Pill */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="m3e-tone-transition px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.26)]">
            {room.vibeTag}
          </span>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-white/65">
            {isJoined ? (
              <>
                <LiveMiniEqualizer />
                <span className="text-[var(--m3-tonal-primary,#D8EE78)] font-semibold">
                  {realListenerCount > 0 ? `Sen + ${realListenerCount} kişi` : 'Odadasın'}
                </span>
              </>
            ) : realListenerCount > 0 ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="text-emerald-300">{realListenerCount} canlı</span>
              </>
            ) : (
              <>
                <Clock className="w-3 h-3 text-white/45" strokeWidth={1.8} />
                <span>Canlı Saat</span>
              </>
            )}
          </span>
        </div>

        <div>
          <h3 className="m3-display-title text-base sm:text-[17px] text-[#F6F5F1] leading-snug">
            {room.title}
          </h3>
          <p className="text-xs text-[#ABA79E] mt-0.5 line-clamp-1">{room.subtitle}</p>
        </div>
      </div>

      {/* Currently Spinning Track (Exact UTC-Synced Position) */}
      <div className="rounded-2xl bg-[#121210]/60 border border-white/[0.06] p-3 space-y-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#1E1D1A] shrink-0 ring-1 ring-white/15 shadow-sm">
            <div
              className={`absolute inset-0 bg-gradient-to-tr ${
                live.currentSong.coverGradient || room.accentGradient
              } flex items-center justify-center`}
            >
              <Music className="w-4 h-4 text-white/80" strokeWidth={1.75} />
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

          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#F6F5F1] truncate">
              {live.currentSong.title}
            </div>
            <div className="text-[11px] text-[#ABA79E] truncate mt-0.5">
              {live.currentSong.artist}
              {momentsCount > 0 ? ` · ${momentsCount} saniye izi` : ''}
            </div>
          </div>

          <span className="text-[11px] tabular-nums text-[#F6F5F1]/75 shrink-0 font-medium">
            {formatClock(live.currentSecond)}
          </span>
        </div>

        {/* Live Synchronized Progress Bar */}
        <div className="h-1 w-full rounded-full bg-white/[0.09] overflow-hidden">
          <div
            className="m3e-tone-transition h-full rounded-full bg-[var(--m3-tonal-primary,#D8EE78)]"
            style={{ width: `${live.progressPercent}%` }}
          />
        </div>
      </div>

      {/* Footer: Next Up + Sync Join CTA */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] text-[#ABA79E] truncate">
          Sonraki: <span className="text-[#F6F5F1]/80">{live.nextSong.title}</span>
        </span>

        <span
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 transition ${
            isJoined
              ? 'ls-vinyl-join-btn text-[#F6F5F1]'
              : 'm3-tonal-cta shadow-sm'
          }`}
        >
          <Play className="w-3 h-3 fill-current" strokeWidth={2} />
          <span>{isJoined ? 'Senkronla' : 'Odaya Gir'}</span>
        </span>
      </div>
    </div>
  );
});
CuratedRoomCard.displayName = 'CuratedRoomCard';

/**
 * Memoized Compact Horizontal Artist Card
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
      className={`w-full p-4 h-full rounded-[22px] active:scale-[0.98] transition-all duration-200 cursor-pointer flex flex-col items-center justify-between text-center group ${
        isCurrentArtist
          ? 'ls-hero-stage'
          : 'ls-glass-panel hover:border-white/[0.18]'
      }`}
    >
      <div className="flex flex-col items-center w-full min-w-0">
        <div className="relative mb-2.5 w-14 h-14 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/15 shadow-md">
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
        <span className="text-xs text-white/55 truncate w-full mt-0.5">
          {room.topSongTitle}
        </span>
      </div>

      <div className="mt-2.5 inline-flex items-center gap-1 text-[11px] text-[#ABA79E] font-medium truncate max-w-full">
        <Radio className="w-3 h-3 shrink-0 text-[var(--m3-tonal-primary,#D8EE78)]" strokeWidth={1.8} />
        <span className="truncate">{localizeGenreLabel(room.genre.split('·')[0].trim(), 'Alternatif')}</span>
      </div>
    </div>
  );
});
ArtistCardCompact.displayName = 'ArtistCardCompact';

/**
 * Memoized Track Moment Row (Shows real saved Moment Drops count, zero fake numbers)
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
      className={`p-3.5 sm:p-4 rounded-[22px] flex items-center justify-between gap-3 group cursor-pointer active:scale-[0.98] transition-[transform,border-color,background-color] duration-150 min-h-[68px] ${
        isCurrent
          ? 'ls-hero-stage'
          : 'ls-glass-panel hover:border-white/[0.18]'
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#1E1D1A] shrink-0 ring-1 ring-white/15 shadow-sm">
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
          <div className="text-xs text-white/55 truncate mt-0.5">
            {song.artist} · <span className="tabular-nums">{formatDuration(song.durationSeconds)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {momentsCount > 0 ? (
          <span className="m3e-tone-transition px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)]">
            {momentsCount} iz
          </span>
        ) : (
          <span className="text-[11px] text-white/40 hidden sm:inline">İz bırak</span>
        )}
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
            isCurrent
              ? 'm3-tonal-cta shadow-sm'
              : 'ls-glass-chip text-white/75 group-hover:bg-[var(--m3-tonal-primary,#D8EE78)] group-hover:text-[#161B06]'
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

  return (
    <div className="flex-1 flex flex-col px-4 sm:px-6 lg:px-8 mt-3 sm:mt-4 pb-8 max-w-2xl lg:max-w-6xl mx-auto w-full space-y-5 select-none">
      {/* Top 2-Lens Switcher: Canlı Frekans Odaları | Parça & Sanatçı */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Keşfet görünümü"
          className="grid grid-cols-2 gap-1 p-1 rounded-full ls-glass-panel w-full sm:w-auto sm:min-w-[310px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={exploreLens === 'curated'}
            onClick={() => {
              triggerHaptic(12);
              setExploreLens('curated');
            }}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
              exploreLens === 'curated'
                ? 'm3-tonal-cta shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" strokeWidth={1.85} />
            <span>Canlı Odalar</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={exploreLens === 'catalog'}
            onClick={() => {
              triggerHaptic(12);
              setExploreLens('catalog');
            }}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
              exploreLens === 'catalog'
                ? 'm3-tonal-cta shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <Disc3 className="w-4 h-4 shrink-0" strokeWidth={1.85} />
            <span>Parça &amp; Sanatçı</span>
          </button>
        </div>

        {/* Honest Live Status Pill (No fabricated listener counts) */}
        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
          <span className="px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.09] text-[#F6F5F1]/85 tabular-nums flex items-center gap-2 font-medium">
            <span className="m3e-tone-transition w-2 h-2 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)]" />
            <span>
              {realOnlineUsers.length > 0
                ? `${realOnlineUsers.length} aktif dinleyici · 6 senkron oda`
                : '6 senkron frekans odası açık'}
            </span>
          </span>
        </div>
      </div>

      {/* Shared Search + Mood Filter Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.8}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              exploreLens === 'curated'
                ? 'Frekans odası, sanatçı veya ruh hali ara...'
                : 'Sanatçı veya şarkı ara...'
            }
            className="w-full pl-10 pr-9 py-2.5 ls-glass-panel focus:border-white/30 rounded-full text-xs text-white placeholder:text-white/45 focus:outline-none transition"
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

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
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
                className={`px-3.5 py-2 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${
                  isSelected
                    ? 'm3-tonal-cta shadow-sm'
                    : 'ls-glass-chip text-white/70 hover:text-white'
                }`}
              >
                {mood.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* LENS 1: 6 CURATED UTC-SYNCED FREQUENCY ROOMS */}
      {exploreLens === 'curated' && (
        <div className="space-y-5">
          {/* Calm Explainers Strip */}
          <div className="px-4 py-3 rounded-[22px] ls-vinyl-glass flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="m3e-tone-transition w-8 h-8 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F6F5F1]">
                  Herkesle Aynı Saniyede Ak
                </div>
                <p className="text-[11px] text-[#ABA79E] truncate">
                  Kürasyon odaları küresel saatle senkron akar; girdiğinde o an çalan saniyeden yakalarsın.
                </p>
              </div>
            </div>

            {onStartPersonalRadio && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(16);
                  onStartPersonalRadio();
                }}
                className="ls-vinyl-join-btn px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Kişisel Frekansım</span>
              </button>
            )}
          </div>

          {filteredCuratedRooms.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#ABA79E] rounded-[24px] ls-glass-panel">
              Aramanıza uygun canlı frekans odası bulunamadı.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCuratedRooms.map((room) => (
                <CuratedRoomCard
                  key={room.id}
                  room={room}
                  nowMs={nowMs}
                  isJoined={activeCuratedRoomId === room.id}
                  realListenerCount={countRealUsersInCuratedRoom(room)}
                  onJoin={(song, liveSecond) => handleJoinCurated(room, song, liveSecond)}
                />
              ))}
            </div>
          )}

          {/* BUGÜNÜN SANİYELERİ — Real Daily Drop Community Stream (Zero Fake Entries) */}
          <section aria-label="Bugünün Saniyeleri" className="pt-2 space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles
                  className="w-4 h-4 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0"
                  strokeWidth={1.85}
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#F6F5F1] tracking-tight truncate">
                    Bugünün Saniyeleri
                  </h2>
                  <p className="text-[11px] text-[#ABA79E] truncate">
                    Günün akışında sabitlenen gerçek saniye izleri
                  </p>
                </div>
              </div>
              {todayDailyDrops.length > 0 && (
                <span className="m3e-tone-transition px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)] shrink-0">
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
                      className="p-4 rounded-[22px] ls-glass-panel hover:border-white/[0.2] active:scale-[0.985] transition text-left flex flex-col justify-between gap-3 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full overflow-hidden shrink-0 bg-gradient-to-tr ${drop.authorGradient} flex items-center justify-center text-[10px] font-bold text-white ring-1 ring-white/15`}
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
                          <span className="text-xs font-semibold text-[#F6F5F1] truncate">
                            {drop.isMine ? 'Sen' : drop.authorName}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.06] text-[#ABA79E] shrink-0">
                          {moodLabel}
                        </span>
                      </div>

                      <p className="text-xs italic text-[#F6F5F1]/85 leading-relaxed line-clamp-2">
                        “{drop.note}”
                      </p>

                      <div className="flex items-center justify-between gap-2.5 pt-1 border-t border-white/[0.06] w-full">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-gradient-to-tr ${drop.coverGradient} flex items-center justify-center ring-1 ring-white/10`}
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
                            <div className="text-xs font-semibold text-[#F6F5F1] truncate">
                              {drop.title}
                            </div>
                            <div className="text-[11px] text-[#ABA79E] truncate">{drop.artist}</div>
                          </div>
                        </div>

                        <span className="m3-tonal-cta px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums shrink-0 inline-flex items-center gap-1 shadow-sm">
                          <Play className="w-2.5 h-2.5 fill-current" strokeWidth={2} />
                          <span>{formatClock(drop.second)}</span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-[22px] ls-glass-panel flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F6F5F1]">
                    Bugün henüz sabitlenen bir saniye yok
                  </div>
                  <p className="text-[11px] text-[#ABA79E] mt-0.5 leading-relaxed">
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
                    <Sparkles className="w-3 h-3 text-[var(--m3-tonal-primary,#D8EE78)]" />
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
        <div className="space-y-5">
          {onStartPersonalRadio && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(18);
                onStartPersonalRadio();
              }}
              className="w-full px-4 py-3 rounded-[22px] ls-hero-stage hover:border-white/25 flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="m3-tonal-cta w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm">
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
              <ChevronRight className="w-4 h-4 text-[#ABA79E] group-hover:text-[#F6F5F1] transition shrink-0" />
            </button>
          )}

          {/* Section 1: Parça Sahneleri */}
          <section className="space-y-3">
            <div className="flex items-center justify-between text-xs text-[#ABA79E]">
              <span className="font-bold text-[#F6F5F1]">Parça Sahneleri</span>
              <span className="tabular-nums text-xs">
                {Math.min(allModeSongLimit, filteredSongRooms.length)} / {filteredSongRooms.length}
              </span>
            </div>

            {filteredSongRooms.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#ABA79E]">
                Aramanıza uygun parça bulunamadı.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4">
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
                  className="w-full py-2.5 rounded-full bg-[#1E1D1A] hover:bg-[#272522] border border-white/[0.08] text-xs font-semibold text-[#F6F5F1] transition cursor-pointer"
                >
                  Daha Fazla Parça Göster (+{filteredSongRooms.length - allModeSongLimit})
                </button>
              </div>
            )}
          </section>

          {/* Section 2: Sanatçı Frekansları */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#F6F5F1]">Sanatçı Frekansları</span>
                <span className="text-[#ABA79E] tabular-nums">({filteredArtistRooms.length})</span>
              </div>
              {filteredArtistRooms.length > visibleArtistsCount && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setVisibleArtistsCount((prev) => prev + 12);
                  }}
                  className="text-[#F6F5F1] hover:underline font-semibold text-xs transition cursor-pointer"
                >
                  Daha Fazla (+{filteredArtistRooms.length - visibleArtistsCount})
                </button>
              )}
            </div>

            {filteredArtistRooms.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#ABA79E]">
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
