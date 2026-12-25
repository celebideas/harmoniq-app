import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Share2,
  Radio,
  ListMusic,
  Mic2,
  Music,
  Music2,
  Loader2,
  Users,
  Search,
  MessageCircle,
  Zap,
  ExternalLink,
  Check,
} from 'lucide-react';
import { Song, PlatformType, LoungeUser } from '../types';
import { fetchArtistRadio } from '../services/musicResolver';
import { triggerHaptic } from '../services/themeService';
import {
  fetchSongLyrics,
  getGoogleLyricsSearchUrl,
  LyricsResult,
} from '../services/lyricsService';
import { usePlaybackTime } from '../services/playbackTimeStore';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { MorphPlayButton } from './MorphPlayButton';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  song: Song;
  isPlaying: boolean;
  onTogglePlay: () => void;
  progressSeconds?: number;
  onSeek: (seconds: number) => void;
  onNextSong: () => void;
  onPrevSong: () => void;
  onSelectSong: (song: Song) => void;
  allSongs: Song[];
  onOpenSongPicker: () => void;
  activePlatform: PlatformType;
  onShowToast: (message: string) => void;
  onOpenRoomListeners?: () => void;
  onStartRadioStation?: (seedSong: Song) => Promise<any> | void;
  isFavorite?: boolean;
  onToggleFavorite?: (song: Song) => void;
  listeners?: LoungeUser[];
  onSelectUser?: (user: LoungeUser) => void;
  onStartChatWithUser?: (user: LoungeUser) => void;
  onStartCoListen?: (user: LoungeUser) => void;
  isAudioLoading?: boolean;
  isShuffle?: boolean;
  onToggleShuffle?: () => void;
  repeatMode?: 'off' | 'all' | 'one';
  onCycleRepeatMode?: () => void;
}

interface ModernSeekBarProps {
  progressSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
}

type DesktopPanelTab = 'lyrics' | 'queue' | 'radio' | 'listeners';
type MobileBottomTab = 'queue' | 'radio' | 'listeners';

const ModernSeekBar: React.FC<ModernSeekBarProps> = ({
  progressSeconds,
  durationSeconds,
  onSeek,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const [dragPercent, setDragPercent] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const safeDuration = Math.max(1, durationSeconds || 1);
  const livePercent = Math.min(100, Math.max(0, (progressSeconds / safeDuration) * 100));
  const activePercent = dragPercent !== null ? dragPercent : livePercent;

  const computeRatioFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingRef.current = true;
    setIsDragging(true);
    const ratio = computeRatioFromClientX(e.clientX);
    setDragPercent(ratio * 100);
    triggerHaptic(12);
    onSeek(Math.round(ratio * safeDuration));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const ratio = computeRatioFromClientX(e.clientX);
    setDragPercent(ratio * 100);
    onSeek(Math.round(ratio * safeDuration));
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const ratio = computeRatioFromClientX(e.clientX);
    isDraggingRef.current = false;
    setIsDragging(false);
    setDragPercent(null);
    onSeek(Math.round(ratio * safeDuration));
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Şarkı ilerleme çubuğu"
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round((activePercent / 100) * safeDuration)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          onSeek(Math.min(safeDuration, progressSeconds + 5));
        } else if (e.key === 'ArrowLeft') {
          onSeek(Math.max(0, progressSeconds - 5));
        }
      }}
      className="py-2 select-none touch-none cursor-pointer group"
      title="Sarmak için dokun veya sürükle"
    >
      <div className="relative h-[30px] w-full flex items-center">
        {/* Remaining straight M3E track */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center pointer-events-none"
          style={{ clipPath: `inset(0 0 0 ${Math.min(100, activePercent + 0.6)}%)` }}
        >
          <div className="w-full h-[4px] rounded-full bg-white/[0.17]" />
        </div>

        {/* Played sinusoidal wavy track */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${Math.max(0, 100 - activePercent)}% 0 0)` }}
        >
          <svg
            width={640}
            height={24}
            viewBox="0 0 640 24"
            fill="none"
            className="h-[24px] w-[640px] shrink-0"
          >
            <path
              d="M 0 12 Q 8 3, 16 12 T 32 12 T 48 12 T 64 12 T 80 12 T 96 12 T 112 12 T 128 12 T 144 12 T 160 12 T 176 12 T 192 12 T 208 12 T 224 12 T 240 12 T 256 12 T 272 12 T 288 12 T 304 12 T 320 12 T 336 12 T 352 12 T 368 12 T 384 12 T 400 12 T 416 12 T 432 12 T 448 12 T 464 12 T 480 12 T 496 12 T 512 12 T 528 12 T 544 12 T 560 12 T 576 12 T 592 12 T 608 12 T 624 12 T 640 12"
              stroke="var(--m3-tonal-primary, #D8EE78)"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="m3e-tone-transition"
            />
          </svg>
        </div>

        {/* M3E Vertical Capsule Thumb */}
        <div
          className={`m3e-tone-transition absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[4px] h-[20px] rounded-full pointer-events-none transition-transform duration-150 ${
            isDragging ? 'scale-y-125 scale-x-115' : 'group-hover:scale-y-115'
          }`}
          style={{
            left: `${activePercent}%`,
            backgroundColor: 'var(--m3-tonal-primary, #D8EE78)',
            boxShadow:
              '0 0 0 3px rgba(18, 18, 16, 0.78), 0 0 12px rgba(var(--m3-tonal-primary-rgb, 216, 238, 120), 0.7)',
          }}
        />
      </div>
    </div>
  );
};

const NowPlayingModalInner: React.FC<Props> = ({
  isOpen,
  onClose,
  song,
  isPlaying,
  onTogglePlay,
  progressSeconds: propProgressSeconds,
  onSeek,
  onNextSong,
  onPrevSong,
  onSelectSong,
  allSongs,
  onOpenSongPicker,
  activePlatform,
  onShowToast,
  onStartRadioStation,
  isFavorite,
  onToggleFavorite,
  listeners = [],
  onSelectUser,
  onStartChatWithUser,
  onStartCoListen,
  isAudioLoading = false,
  isShuffle: propIsShuffle,
  onToggleShuffle,
  repeatMode: propRepeatMode,
  onCycleRepeatMode,
}) => {
  const isDesktop = useIsDesktop();
  const { currentTime: storeTime } = usePlaybackTime();
  const progressSeconds = propProgressSeconds ?? Math.floor(storeTime);
  // Desktop right-column panel tab (Sözler | Sıradaki | Radyo | Odadakiler)
  const [desktopTab, setDesktopTab] = useState<DesktopPanelTab>('lyrics');
  // Mobile hero mode (Kapak | Sözler) & bottom list tab (Sıradaki | Radyo | Odadakiler)
  const [mobileHeroMode, setMobileHeroMode] = useState<'cover' | 'lyrics'>('cover');
  const [mobileBottomTab, setMobileBottomTab] = useState<MobileBottomTab>('queue');

  const [coverError, setCoverError] = useState<boolean>(false);
  const [isLiked, setIsLiked] = useState<boolean>(false);
  const [likeCount, setLikeCount] = useState<number>(142);
  const [isHeartPopping, setIsHeartPopping] = useState<boolean>(false);
  const [localShuffle, setLocalShuffle] = useState<boolean>(false);
  const [localRepeatMode, setLocalRepeatMode] = useState<'off' | 'all' | 'one'>('all');
  const isShuffle = propIsShuffle ?? localShuffle;
  const repeatMode = propRepeatMode ?? localRepeatMode;
  const [radioStation, setRadioStation] = useState<{
    stationName: string;
    description: string;
    tracks: Song[];
  } | null>(null);
  const [isLoadingRadio, setIsLoadingRadio] = useState<boolean>(false);

  // Room listeners filter state (used in both Desktop right column and Mobile bottom tab)
  const [listenerSearchQuery, setListenerSearchQuery] = useState<string>('');
  const [listenerFilter, setListenerFilter] = useState<'all' | 'synced' | 'kadikoy'>('all');

  const desktopLyricsRef = useRef<HTMLDivElement>(null);
  const mobileLyricsRef = useRef<HTMLDivElement>(null);
  const mobileQueueSectionRef = useRef<HTMLDivElement>(null);

  const [shareCopied, setShareCopied] = useState(false);
  const shareCopiedTimerRef = useRef<number | null>(null);

  // Lock background scroll & support Escape key while full-screen player is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setCoverError(false);
  }, [song.coverUrl, song.id]);

  useEffect(() => {
    if (!isOpen) {
      setShareCopied(false);
      if (shareCopiedTimerRef.current) {
        window.clearTimeout(shareCopiedTimerRef.current);
        shareCopiedTimerRef.current = null;
      }
    }
    return () => {
      if (shareCopiedTimerRef.current) {
        window.clearTimeout(shareCopiedTimerRef.current);
        shareCopiedTimerRef.current = null;
      }
    };
  }, [isOpen]);

  // Initialize like state with song favorite status
  useEffect(() => {
    if (isFavorite !== undefined) {
      setIsLiked(isFavorite);
    }
  }, [isFavorite, song.id]);

  // Dynamically generate genuine artist radio whenever song changes
  useEffect(() => {
    let cancelled = false;
    setIsLoadingRadio(true);
    fetchArtistRadio(song).then((radio) => {
      if (!cancelled) {
        setRadioStation(radio);
        setIsLoadingRadio(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [song]);

  // Format mm:ss
  const formatTime = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Real LRCLIB synchronized & plain lyrics state (zero fabricated lyrics)
  const [lyricsData, setLyricsData] = useState<LyricsResult | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoadingLyrics(true);
    setLyricsData(null);

    fetchSongLyrics({
      id: song.id,
      title: song.title,
      artist: song.artist,
    })
      .then((result) => {
        if (!cancelled) {
          setLyricsData(result);
          setIsLoadingLyrics(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsData({ status: 'not_found', syncedLines: [], plainLines: [] });
          setIsLoadingLyrics(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, song.id, song.title, song.artist]);

  // Auto-scroll active lyric line smoothly inside its own scroll container (prevents outer layout shift or end-of-track clipping)
  useEffect(() => {
    if (lyricsData?.status !== 'synced') return;

    const scrollContainerToActive = (container: HTMLDivElement | null) => {
      if (!container) return;
      const activeEl = container.querySelector('.active-lyric-line') as HTMLElement | null;
      if (!activeEl) return;
      const targetTop =
        activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    };

    if (desktopTab === 'lyrics') {
      scrollContainerToActive(desktopLyricsRef.current);
    }

    if (mobileHeroMode === 'lyrics') {
      scrollContainerToActive(mobileLyricsRef.current);
    }
  }, [progressSeconds, desktopTab, mobileHeroMode, lyricsData?.status]);

  // Active room listeners list
  const activeRoomListeners: LoungeUser[] = useMemo(() => {
    if (listeners && listeners.length >= 14) {
      return listeners;
    }
    const seed = [
      ...(listeners || []),
      {
        id: 'user-mert-room',
        name: 'Mert Arslan',
        age: 24,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'mert',
        avatarGradient: 'from-emerald-500 to-teal-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: Math.max(0, progressSeconds - 8),
        statusBubble: 'Gitar solosu tüyler ürpertiyor',
        topArtists: ['Duman', 'Mor ve Ötesi', 'Teoman'],
        bio: 'Kadıköy sahilinde indie & rock dinleyicisi.',
        trustScore: 98,
        lastHeartbeatAgoSeconds: 3,
        isOnline: true,
        distanceKm: 0.8,
        compatibilityScore: 96,
      },
      {
        id: 'user-selin-room',
        name: 'Selin Kaya',
        age: 22,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'selin',
        avatarGradient: 'from-purple-500 to-pink-600',
        platform: 'youtube_music' as PlatformType,
        currentSecond: progressSeconds,
        statusBubble: 'Aynı saniyedeyiz!',
        topArtists: ['Duman', 'Arctic Monkeys', 'Jakuzi'],
        bio: 'Konserlerde ön sıralarda buluşalım.',
        trustScore: 95,
        lastHeartbeatAgoSeconds: 2,
        isOnline: true,
        distanceKm: 1.2,
        compatibilityScore: 94,
      },
      {
        id: 'user-burak-room',
        name: 'Burak Çelik',
        age: 26,
        city: 'İstanbul, Beşiktaş',
        avatarSeed: 'burak',
        avatarGradient: 'from-zinc-600 to-zinc-800',
        platform: 'youtube_music' as PlatformType,
        currentSecond: Math.min(song.durationSeconds, progressSeconds + 12),
        statusBubble: 'Bas yürüyüşleri çok temiz',
        topArtists: ['Duman', 'Yüzyüzeyken Konuşuruz'],
        bio: 'Analog ses tutkunu.',
        trustScore: 92,
        lastHeartbeatAgoSeconds: 5,
        isOnline: true,
        distanceKm: 3.5,
        compatibilityScore: 91,
      },
      {
        id: 'user-ezgi-room',
        name: 'Ezgi Demir',
        age: 23,
        city: 'İstanbul, Beyoğlu',
        avatarSeed: 'ezgi',
        avatarGradient: 'from-blue-500 to-indigo-600',
        platform: 'youtube_music' as PlatformType,
        currentSecond: Math.max(0, progressSeconds - 20),
        statusBubble: 'Sözleri ezbere bilenler derneği',
        topArtists: ['Duman', 'Büyük Ev Ablukada'],
        bio: 'Kahve & plak günleri.',
        trustScore: 94,
        lastHeartbeatAgoSeconds: 4,
        isOnline: true,
        distanceKm: 4.1,
        compatibilityScore: 89,
      },
      {
        id: 'user-can-room',
        name: 'Can Yılmaz',
        age: 25,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'can',
        avatarGradient: 'from-rose-500 to-red-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 85,
        statusBubble: 'Nakarat bekleyenler',
        topArtists: ['Duman', 'Kurban'],
        bio: 'Elektro gitar çalıyorum.',
        trustScore: 90,
        lastHeartbeatAgoSeconds: 8,
        isOnline: true,
        distanceKm: 1.5,
        compatibilityScore: 88,
      },
      {
        id: 'user-deniz-room',
        name: 'Deniz Aksoy',
        age: 21,
        city: 'İstanbul, Üsküdar',
        avatarSeed: 'deniz',
        avatarGradient: 'from-cyan-500 to-blue-600',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 142,
        statusBubble: 'Soloda durdum bekliyorum',
        topArtists: ['Duman', 'Athena'],
        bio: 'Müzik zevkim hayatım.',
        trustScore: 96,
        lastHeartbeatAgoSeconds: 1,
        isOnline: true,
        distanceKm: 2.8,
        compatibilityScore: 92,
      },
      {
        id: 'user-alp-room',
        name: 'Alp Eren',
        age: 27,
        city: 'İstanbul, Bakırköy',
        avatarSeed: 'alp',
        avatarGradient: 'from-teal-500 to-emerald-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 28,
        statusBubble: 'Giriş riffi efsanedir',
        topArtists: ['Duman', 'Pentagram'],
        bio: 'Canlı performans sevdalısı.',
        trustScore: 91,
        lastHeartbeatAgoSeconds: 9,
        isOnline: true,
        distanceKm: 11.0,
        compatibilityScore: 85,
      },
      {
        id: 'user-yagmur-room',
        name: 'Yağmur Tan',
        age: 23,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'yagmur',
        avatarGradient: 'from-violet-500 to-purple-800',
        platform: 'youtube_music' as PlatformType,
        currentSecond: Math.max(0, progressSeconds - 5),
        statusBubble: 'Sürekli replay',
        topArtists: ['Duman', 'Son Feci Bisiklet'],
        bio: 'Gündüz öğrenci, gece indie dinleyicisi.',
        trustScore: 93,
        lastHeartbeatAgoSeconds: 6,
        isOnline: true,
        distanceKm: 0.9,
        compatibilityScore: 95,
      },
      {
        id: 'user-onur-room',
        name: 'Onur Şahin',
        age: 28,
        city: 'İstanbul, Şişli',
        avatarSeed: 'onur',
        avatarGradient: 'from-slate-600 to-zinc-800',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 74,
        statusBubble: 'Kulaklıkla yüksek ses',
        topArtists: ['Duman', 'Manga'],
        bio: 'Prodüksiyon ve miksajla ilgileniyorum.',
        trustScore: 89,
        lastHeartbeatAgoSeconds: 12,
        isOnline: true,
        distanceKm: 6.2,
        compatibilityScore: 84,
      },
      {
        id: 'user-zeynep-room',
        name: 'Zeynep Koç',
        age: 22,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'zeynep',
        avatarGradient: 'from-fuchsia-500 to-pink-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: progressSeconds,
        statusBubble: 'Tam bu saniye harika',
        topArtists: ['Duman', 'Jakuzi', 'Palmiyeler'],
        bio: 'Kadıköy sahil buluşmaları & indie rock.',
        trustScore: 97,
        lastHeartbeatAgoSeconds: 2,
        isOnline: true,
        distanceKm: 1.1,
        compatibilityScore: 97,
      },
      {
        id: 'user-berk-room',
        name: 'Berk Aydın',
        age: 24,
        city: 'İstanbul, Ataşehir',
        avatarSeed: 'berk',
        avatarGradient: 'from-sky-500 to-blue-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 120,
        statusBubble: 'Albüm baştan sona başyapıt',
        topArtists: ['Duman', 'Adamlar'],
        bio: 'Kod yazarken arka planda Türkçe Rock.',
        trustScore: 92,
        lastHeartbeatAgoSeconds: 7,
        isOnline: true,
        distanceKm: 8.5,
        compatibilityScore: 87,
      },
      {
        id: 'user-irem-room',
        name: 'İrem Vural',
        age: 25,
        city: 'İstanbul, Beyoğlu',
        avatarSeed: 'irem',
        avatarGradient: 'from-indigo-500 to-slate-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 180,
        statusBubble: 'Bırak dönsün devran',
        topArtists: ['Duman', 'Gripin'],
        bio: 'Tasarımcı & müzik gurmesi.',
        trustScore: 95,
        lastHeartbeatAgoSeconds: 3,
        isOnline: true,
        distanceKm: 5.0,
        compatibilityScore: 90,
      },
      {
        id: 'user-tolga-room',
        name: 'Tolga Çetin',
        age: 29,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'tolga',
        avatarGradient: 'from-stone-500 to-zinc-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: 215,
        statusBubble: 'Kapanış riffleri',
        topArtists: ['Duman', 'Redd'],
        bio: 'Konser biletleri koleksiyoneri.',
        trustScore: 94,
        lastHeartbeatAgoSeconds: 10,
        isOnline: true,
        distanceKm: 7.2,
        compatibilityScore: 86,
      },
      {
        id: 'user-asli-room',
        name: 'Aslı Güneş',
        age: 23,
        city: 'İstanbul, Kadıköy',
        avatarSeed: 'asli',
        avatarGradient: 'from-rose-500 to-pink-700',
        platform: 'youtube_music' as PlatformType,
        currentSecond: progressSeconds,
        statusBubble: 'Aynı frekanstayız',
        topArtists: ['Duman', 'Mor ve Ötesi'],
        bio: 'Lisphere canlı dinleyicisi.',
        trustScore: 98,
        lastHeartbeatAgoSeconds: 1,
        isOnline: true,
        distanceKm: 0.6,
        compatibilityScore: 98,
      },
    ];

    const uniqueMap = new Map<string, LoungeUser>();
    for (const u of seed) {
      if (!uniqueMap.has(u.id)) {
        uniqueMap.set(u.id, u);
      }
    }
    return Array.from(uniqueMap.values()).slice(0, 14);
  }, [listeners, progressSeconds, song.durationSeconds]);

  const filteredListeners = useMemo(() => {
    return activeRoomListeners.filter((user) => {
      const q = listenerSearchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        user.name.toLowerCase().includes(q) ||
        user.city.toLowerCase().includes(q) ||
        (user.statusBubble && user.statusBubble.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (listenerFilter === 'synced') {
        return Math.abs(user.currentSecond - progressSeconds) <= 15;
      }
      if (listenerFilter === 'kadikoy') {
        return (
          user.city.toLowerCase().includes('kadıköy') || user.city.toLowerCase().includes('moda')
        );
      }
      return true;
    }).sort((a, b) => a.currentSecond - b.currentSecond);
  }, [activeRoomListeners, listenerSearchQuery, listenerFilter, progressSeconds]);

  if (!isOpen) return null;

  const effectiveIsLiked = isFavorite !== undefined ? isFavorite : isLiked;

  const handleToggleLike = () => {
    setIsHeartPopping(false);
    requestAnimationFrame(() => setIsHeartPopping(true));
    setTimeout(() => setIsHeartPopping(false), 240);

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(25);
      } catch {
        // ignore
      }
    }

    if (effectiveIsLiked) {
      setIsLiked(false);
      setLikeCount((prev) => Math.max(0, prev - 1));
      onShowToast(`"${song.title}" favorilerden çıkarıldı.`);
    } else {
      setIsLiked(true);
      setLikeCount((prev) => prev + 1);
      onShowToast(`"${song.title}" favorilerine eklendi.`);
    }

    if (onToggleFavorite) {
      onToggleFavorite(song);
    }
  };

  const handleToggleRepeat = () => {
    triggerHaptic(12);
    if (onCycleRepeatMode) {
      onCycleRepeatMode();
      return;
    }
    if (repeatMode === 'off') {
      setLocalRepeatMode('all');
      onShowToast('Tümünü Tekrarla Açık');
    } else if (repeatMode === 'all') {
      setLocalRepeatMode('one');
      onShowToast('Tek Şarkıyı Tekrarla Açık');
    } else {
      setLocalRepeatMode('off');
      onShowToast('Tekrar Kapalı');
    }
  };

  const handleStartRadio = async () => {
    setIsLoadingRadio(true);
    setDesktopTab('radio');
    setMobileBottomTab('radio');
    try {
      let radio: any = null;
      if (onStartRadioStation) {
        radio = await onStartRadioStation(song);
      } else {
        radio = await fetchArtistRadio(song);
      }
      if (radio) {
        setRadioStation(radio);
      }
      setIsLoadingRadio(false);
      onShowToast(
        `${radio?.stationName || song.artist + ' Radyosu'} başlatıldı. 35+ parça kesintisiz akıyor.`
      );
    } catch {
      setIsLoadingRadio(false);
    }
  };

  const handleShare = async () => {
    triggerHaptic(15);
    const shareUrl = `${window.location.origin}/?track=${encodeURIComponent(
      song.title
    )}&artist=${encodeURIComponent(song.artist)}&t=${Math.floor(progressSeconds)}`;
    const shareText = `Lisphere'de ${song.artist} – ${song.title} (${formatTime(
      progressSeconds
    )}) anına katıl!`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Lisphere',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    let copied = false;
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '0';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, shareUrl.length);
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(textarea);
    }

    setShareCopied(true);
    if (shareCopiedTimerRef.current) {
      window.clearTimeout(shareCopiedTimerRef.current);
    }
    shareCopiedTimerRef.current = window.setTimeout(() => {
      setShareCopied(false);
      shareCopiedTimerRef.current = null;
    }, 2000);
  };

  // Upcoming queue songs (strictly deduplicated by id)
  const currentIndex = allSongs.findIndex((s) => s.id === song.id);
  const rawQueueSongs =
    currentIndex !== -1
      ? [...allSongs.slice(currentIndex + 1), ...allSongs.slice(0, currentIndex)]
      : allSongs.filter((s) => s.id !== song.id);
  const seenQueueIds = new Set<string>([song.id]);
  const queueSongs = rawQueueSongs.filter((s) => {
    if (!s?.id || seenQueueIds.has(s.id)) return false;
    seenQueueIds.add(s.id);
    return true;
  });

  // Reusable Lyrics Content Renderer
  const renderLyricsContent = (
    scrollRef: React.RefObject<HTMLDivElement | null>,
    compact: boolean
  ) => {
    if (isLoadingLyrics) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 px-6 py-10 text-center">
          <Loader2 className="w-5 h-5 text-[#111113] dark:text-[#F6F5F1] animate-spin" />
          <span className="text-xs font-semibold text-[#111113] dark:text-[#F6F5F1]">
            Şarkı sözleri getiriliyor...
          </span>
          <span className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate max-w-full">
            {song.artist} — {song.title}
          </span>
        </div>
      );
    }

    if (lyricsData?.status === 'synced') {
      const lines = lyricsData.syncedLines;
      let activeIdx = -1;
      for (let i = lines.length - 1; i >= 0; i--) {
        if (progressSeconds >= lines[i].second) {
          activeIdx = i;
          break;
        }
      }

      return (
        <div
          ref={scrollRef}
          className={`relative flex-1 w-full overflow-y-auto no-scrollbar ${
            compact
              ? 'pt-10 pb-24 px-4 text-center space-y-3'
              : 'pt-14 pb-32 px-6 text-left space-y-4'
          } [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_90%,transparent_100%)]`}
        >
          {lines.map((line, idx) => {
            const isActive = idx === activeIdx;
            return (
              <div
                key={`${line.second}-${idx}`}
                onClick={() => {
                  triggerHaptic(10);
                  onSeek(Math.floor(line.second));
                }}
                className={`cursor-pointer transition-colors duration-200 py-1.5 select-none leading-snug break-words ${
                  isActive
                    ? `active-lyric-line text-[#111113] dark:text-[#F6F5F1] ${
                        compact
                          ? 'text-lg justify-center items-center'
                          : 'text-xl lg:text-2xl justify-start items-start'
                      } font-bold flex gap-2.5`
                    : `${
                        compact ? 'text-sm' : 'text-base'
                      } font-medium text-[#63636B]/55 dark:text-white/35 hover:text-[#111113] dark:hover:text-white/80`
                }`}
              >
                {isActive && (
                  <span
                    className={`m3e-tone-transition w-2 h-2 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] shrink-0 ${
                      compact ? '' : 'mt-2.5'
                    }`}
                  />
                )}
                <span className="min-w-0">{line.text}</span>
              </div>
            );
          })}
        </div>
      );
    }

    if (lyricsData?.status === 'plain') {
      return (
        <div
          ref={scrollRef}
          className={`flex-1 w-full overflow-y-auto no-scrollbar ${
            compact ? 'py-5 px-4 text-center space-y-2.5' : 'py-6 px-6 text-left space-y-3'
          }`}
        >
          <div className="tabular-nums text-xs font-semibold uppercase tracking-wider text-[#63636B] dark:text-[#ABA79E] pb-1">
            Şarkı Sözleri
          </div>
          {lyricsData.plainLines.map((line, idx) => (
            <p
              key={idx}
              className={`${
                compact ? 'text-sm' : 'text-[15px]'
              } font-medium text-[#111113] dark:text-[#F6F5F1] leading-relaxed`}
            >
              {line}
            </p>
          ))}
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[#F1EFEA] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] flex items-center justify-center text-[#63636B] dark:text-[#ABA79E]">
          <Mic2 className="w-5 h-5" strokeWidth={1.75} />
        </div>
        <p className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F6F5F1] max-w-xs">
          Bu parça için senkronize şarkı sözü bulunamadı.
        </p>
        <a
          href={getGoogleLyricsSearchUrl(song.artist, song.title)}
          target="_blank"
          rel="noopener noreferrer"
          className="m3-tonal-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl shadow-sm text-xs font-semibold transition active:scale-95"
        >
          <span>Sözleri Web&apos;de Ara</span>
          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
        </a>
      </div>
    );
  };

  // Reusable Queue List Renderer
  const renderQueueList = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs px-1 text-[#63636B] dark:text-[#ABA79E]">
        <span className="font-semibold text-[#111113] dark:text-[#F6F5F1]">
          Sırada ({queueSongs.length} parça)
        </span>
        <span className="text-xs">Dokunup anında çal</span>
      </div>

      {queueSongs.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#63636B] dark:text-[#ABA79E] space-y-2">
          <p>Sırada başka parça yok.</p>
          <button
            type="button"
            onClick={onOpenSongPicker}
            className="m3-tonal-cta px-4 py-2 rounded-xl font-semibold text-xs cursor-pointer"
          >
            Şarkı Ekle / Ara
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          {queueSongs.map((nextSong, idx) => (
            <button
              key={`${nextSong.id}-${idx}`}
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onSelectSong(nextSong);
                onShowToast(`Şimdi çalıyor: ${nextSong.title} - ${nextSong.artist}`);
              }}
              className="w-full p-2.5 rounded-xl bg-white dark:bg-[#272522]/75 hover:bg-[#F1EFEA] dark:hover:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.06] active:scale-[0.98] transition-colors flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs text-[#63636B] dark:text-[#ABA79E] w-5 text-center tabular-nums shrink-0">
                  {idx + 1}
                </span>
                <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-900 border border-[#E6E4DF] dark:border-white/[0.08] shrink-0">
                  {nextSong.coverUrl ? (
                    <img
                      src={nextSong.coverUrl}
                      alt={nextSong.album}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-tr ${
                        nextSong.coverGradient || 'from-zinc-700 to-zinc-900'
                      }`}
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#111113] dark:text-[#F6F5F1] truncate">
                    {nextSong.title}
                  </div>
                  <div className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate">
                    {nextSong.artist}
                    {nextSong.genre ? ` · ${nextSong.genre}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-2">
                <span className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums">
                  {formatTime(nextSong.durationSeconds)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#F1EFEA] dark:bg-white/[0.08] text-xs text-[#111113] dark:text-[#F6F5F1] font-semibold">
                  Çal
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // Reusable Radio Content Renderer
  const renderRadioList = () => (
    <div className="space-y-3">
      {isLoadingRadio ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-center text-xs text-[#63636B] dark:text-[#ABA79E]">
          <Loader2 className="w-5 h-5 text-[#111113] dark:text-[#F6F5F1] animate-spin" />
          <span className="font-medium text-[#111113] dark:text-[#F6F5F1]">
            {song.artist} Radyosu Hazırlanıyor...
          </span>
        </div>
      ) : radioStation ? (
        <>
          <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#F1EFEA] dark:bg-[#272522] border border-[#E2DFD9] dark:border-white/[0.06]">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#111113] dark:text-[#F6F5F1]">
                <Radio className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#22C55E] shrink-0" strokeWidth={1.75} />
                <span className="truncate">{radioStation.stationName}</span>
              </div>
              <p className="text-xs text-[#63636B] dark:text-[#ABA79E] leading-relaxed">
                {radioStation.description}
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartRadio}
              className="m3-tonal-cta px-3 py-1.5 rounded-xl shadow-sm text-xs font-semibold shrink-0 active:scale-[0.96] transition-transform duration-100 ease-out flex items-center gap-1 min-h-[34px] cursor-pointer"
            >
              <span>Yenile</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {radioStation.tracks.map((rTrack, idx) => {
              const isCurrent = rTrack.id === song.id;
              return (
                <button
                  key={`${rTrack.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    onSelectSong(rTrack);
                    onShowToast(`Radyo: ${rTrack.title} çalınıyor`);
                  }}
                  className={`w-full p-2.5 rounded-xl border active:scale-[0.98] transition-colors flex items-center justify-between text-left group min-h-[44px] cursor-pointer ${
                    isCurrent
                      ? 'bg-[#F1EFEA] dark:bg-[#272522] border-[#16A34A]/40 dark:border-[#22C55E]/40'
                      : 'bg-white dark:bg-[#272522]/60 border-[#E6E4DF] dark:border-white/[0.06] hover:bg-[#F1EFEA] dark:hover:bg-[#272522]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-[#E6E4DF] dark:border-white/[0.08] bg-zinc-900">
                      {rTrack.coverUrl ? (
                        <img
                          src={rTrack.coverUrl}
                          alt={rTrack.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          className={`w-full h-full bg-gradient-to-tr ${
                            rTrack.coverGradient || 'from-zinc-700 to-zinc-900'
                          }`}
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111113] dark:text-[#F6F5F1] truncate flex items-center gap-1.5">
                        <span className="truncate">{rTrack.title}</span>
                        {isCurrent && (
                          <span className="text-[#16A34A] dark:text-[#22C55E] font-medium shrink-0">
                            · Çalıyor
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#63636B] dark:text-[#ABA79E] truncate mt-0.5">
                        {rTrack.artist} {rTrack.album ? `· ${rTrack.album}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs text-[#63636B] dark:text-[#ABA79E] tabular-nums shrink-0 ml-2">
                    {formatTime(rTrack.durationSeconds)}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );

  // Reusable Room Listeners Panel Renderer
  const renderRoomListeners = () => (
    <div className="space-y-3">
      {/* Search & Filter Row */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#63636B] dark:text-[#ABA79E]" />
          <input
            type="text"
            value={listenerSearchQuery}
            onChange={(e) => setListenerSearchQuery(e.target.value)}
            placeholder="Dinleyici adı veya şehir ara..."
            className="w-full pl-8 pr-7 py-2 rounded-xl bg-[#FAF9F6] dark:bg-[#272522] border border-[#E6E4DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F6F5F1] placeholder-[#63636B] dark:placeholder-[#ABA79E] focus:outline-none focus:border-[#111113]/40 dark:focus:border-white/30"
          />
          {listenerSearchQuery && (
            <button
              type="button"
              onClick={() => setListenerSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] text-xs cursor-pointer"
              aria-label="Aramayı temizle"
            >
              ×
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
          <button
            type="button"
            onClick={() => setListenerFilter('all')}
            className={`px-2.5 py-1 rounded-lg font-medium transition shrink-0 border cursor-pointer ${
              listenerFilter === 'all'
                ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-white border-[#111113]/15 dark:border-white/20 font-semibold'
                : 'bg-white dark:bg-[#272522] text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] border-[#E6E4DF] dark:border-white/[0.06]'
            }`}
          >
            Tümü ({activeRoomListeners.length})
          </button>
          <button
            type="button"
            onClick={() => setListenerFilter('synced')}
            className={`px-2.5 py-1 rounded-lg font-medium transition shrink-0 flex items-center gap-1 border cursor-pointer ${
              listenerFilter === 'synced'
                ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-white border-[#111113]/15 dark:border-white/20 font-semibold'
                : 'bg-white dark:bg-[#272522] text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] border-[#E6E4DF] dark:border-white/[0.06]'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>Aynı Saniyede (±15s)</span>
          </button>
          <button
            type="button"
            onClick={() => setListenerFilter('kadikoy')}
            className={`px-2.5 py-1 rounded-lg font-medium transition shrink-0 border cursor-pointer ${
              listenerFilter === 'kadikoy'
                ? 'bg-[#111113]/[0.08] dark:bg-white/[0.10] text-[#111113] dark:text-white border-[#111113]/15 dark:border-white/20 font-semibold'
                : 'bg-white dark:bg-[#272522] text-[#63636B] dark:text-[#ABA79E] hover:text-[#111113] dark:hover:text-[#F6F5F1] border-[#E6E4DF] dark:border-white/[0.06]'
            }`}
          >
            Kadıköy / Moda
          </button>
        </div>
      </div>

      {/* Fixed Summary Row */}
      <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#16A34A] dark:bg-[#22C55E] shrink-0" />
          <span className="font-semibold text-[#111113] dark:text-[#F6F5F1] truncate">
            {filteredListeners.length} kişi şu an bu parçada
          </span>
        </div>
        <span className="text-xs font-medium text-[#63636B] dark:text-[#ABA79E] shrink-0">
          Sırala: Saniye
        </span>
      </div>

      {/* Symmetric 3-Column Studio Listener Rows */}
      <div className="space-y-2">
        {filteredListeners.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#63636B] dark:text-[#ABA79E]">
            Arama kriterine uygun dinleyici bulunamadı.
          </div>
        ) : (
          filteredListeners.map((user) => (
            <div
              key={user.id}
              className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#272522]/60 border border-white/[0.05] transition hover:bg-[#272522]"
            >
              {/* Left: Thin Emerald Live Ring Avatar + Name + City, District */}
              <button
                type="button"
                onClick={() => onSelectUser?.(user)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="relative shrink-0">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-9 h-9 rounded-full object-cover ring-[1.5px] ring-emerald-500/80 ring-offset-2 ring-offset-[#272522]"
                    />
                  ) : (
                    <div
                      className={`avatar-circle w-9 h-9 rounded-full bg-gradient-to-tr ${user.avatarGradient} flex items-center justify-center text-white text-xs font-bold ring-[1.5px] ring-emerald-500/80 ring-offset-2 ring-offset-[#272522]`}
                    >
                      {user.avatarSeed || user.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#F6F5F1] truncate">
                    {user.name}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {user.city}
                  </div>
                </div>
              </button>

              {/* Middle/Right: Monospace Second Badge + Compact Equal Katıl & MessageCircle */}
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs tabular-nums px-2 py-1 rounded-lg bg-white/[0.06] text-[#F6F5F1]">
                  {formatTime(user.currentSecond)}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(15);
                    if (onStartCoListen) {
                      onStartCoListen(user);
                    } else {
                      onSeek(user.currentSecond);
                      onShowToast(
                        `${user.name} ile senkronize olundu (${formatTime(user.currentSecond)})`
                      );
                    }
                  }}
                  className="m3-tonal-cta h-8 px-3 rounded-lg text-xs font-semibold transition active:scale-95 cursor-pointer"
                  title={`${user.name} ile birlikte dinle`}
                >
                  Katıl
                </button>

                {onStartChatWithUser && (
                  <button
                    type="button"
                    onClick={() => onStartChatWithUser(user)}
                    className="w-8 h-8 rounded-lg bg-[#1E1D1A] hover:bg-white/10 border border-white/[0.08] text-[#F6F5F1] flex items-center justify-center transition active:scale-95 cursor-pointer"
                    title={`${user.name} ile sohbet et`}
                    aria-label={`${user.name} ile sohbet et`}
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  // Reusable Track Metadata + Like Row
  const renderTrackMeta = () => (
    <div className="flex items-center justify-between gap-3 w-full">
      <div className="min-w-0 flex-1">
        <h2 className="m3-display-title text-xl sm:text-2xl text-[#111113] dark:text-[#F6F5F1] truncate">
          {song.title}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-[13px] text-[#63636B] dark:text-[#ABA79E] mt-1">
          <span className="font-semibold text-[#111113] dark:text-[#F6F5F1] truncate">
            {song.artist}
          </span>
          {song.album && (
            <>
              <span>·</span>
              <span className="truncate">{song.album}</span>
            </>
          )}
          {song.releaseYear && (
            <>
              <span>·</span>
              <span className="tabular-nums">{song.releaseYear}</span>
            </>
          )}
        </div>
      </div>

      {/* Like Heart Button */}
      <button
        type="button"
        onClick={handleToggleLike}
        className={`m3e-tone-transition p-2.5 rounded-2xl border active:scale-[0.96] flex flex-col items-center gap-0.5 min-w-[52px] shrink-0 cursor-pointer ${
          effectiveIsLiked
            ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.34)] text-[var(--m3-tonal-primary,#D8EE78)]'
            : 'bg-[#1E1D1A]/85 border-white/[0.09] text-[#ABA79E] hover:text-[#F6F5F1]'
        }`}
        title="Şarkıyı Beğen"
        aria-label="Şarkıyı Beğen"
      >
        <Heart
          className={`w-5 h-5 ${
            isHeartPopping ? 'animate-heart-pulse' : ''
          } ${effectiveIsLiked ? 'fill-current' : ''}`}
          strokeWidth={1.8}
        />
        <span className="text-xs font-semibold tabular-nums">{likeCount}</span>
      </button>
    </div>
  );

  // Reusable Seek Bar + Timestamps
  const renderSeekBlock = () => (
    <div className="w-full space-y-1">
      <ModernSeekBar
        progressSeconds={progressSeconds}
        durationSeconds={song.durationSeconds || 1}
        onSeek={onSeek}
      />
      <div className="flex items-center justify-between text-xs tabular-nums text-[#ABA79E] -mt-1.5">
        <span className="text-[#F6F5F1]/85">{formatTime(progressSeconds)}</span>
        <span>{formatTime(song.durationSeconds)}</span>
      </div>
    </div>
  );

  // Reusable M3E Connected Transport Controls (Shuffle | Prev | Big Morph Play | Next | Repeat)
  const renderTransportControls = () => (
    <div
      role="group"
      aria-label="Tam ekran oynatma kontrolleri"
      className="w-full flex items-center justify-center gap-[3px]"
    >
      <button
        type="button"
        onClick={() => {
          triggerHaptic(12);
          if (onToggleShuffle) {
            onToggleShuffle();
            return;
          }
          setLocalShuffle(!isShuffle);
          onShowToast(!isShuffle ? 'Karışık çalma açık' : 'Karışık çalma kapalı');
        }}
        className={`m3e-connected-btn m3e-tone-transition h-[52px] w-[48px] rounded-l-[26px] rounded-r-[8px] flex items-center justify-center cursor-pointer ${
          isShuffle ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
        }`}
        title="Karışık Çal"
        aria-label="Karışık Çal"
      >
        <Shuffle className="w-[18px] h-[18px]" strokeWidth={1.85} />
      </button>

      <button
        type="button"
        onClick={() => {
          triggerHaptic(14);
          onPrevSong();
        }}
        className="m3e-connected-btn h-[52px] w-[52px] rounded-[8px] flex items-center justify-center cursor-pointer"
        title="Önceki Şarkı"
        aria-label="Önceki Şarkı"
      >
        <SkipBack className="w-5 h-5 fill-current" />
      </button>

      <div className="mx-1.5">
        <MorphPlayButton
          size="xl"
          isPlaying={isPlaying}
          isLoading={isAudioLoading}
          onClick={() => {
            triggerHaptic(18);
            onTogglePlay();
          }}
          className="!w-[78px] !h-[62px] shadow-lg"
        />
      </div>

      <button
        type="button"
        onClick={() => {
          triggerHaptic(14);
          onNextSong();
        }}
        className="m3e-connected-btn h-[52px] w-[52px] rounded-[8px] flex items-center justify-center cursor-pointer"
        title="Sonraki Şarkı"
        aria-label="Sonraki Şarkı"
      >
        <SkipForward className="w-5 h-5 fill-current" />
      </button>

      <button
        type="button"
        onClick={handleToggleRepeat}
        className={`m3e-connected-btn m3e-tone-transition h-[52px] w-[48px] rounded-l-[8px] rounded-r-[26px] flex items-center justify-center cursor-pointer ${
          repeatMode !== 'off' ? '!text-[var(--m3-tonal-primary,#D8EE78)]' : ''
        }`}
        title="Tekrar Modu"
        aria-label="Tekrar Modu"
      >
        {repeatMode === 'one' ? (
          <Repeat1 className="w-[18px] h-[18px]" strokeWidth={1.85} />
        ) : (
          <Repeat className="w-[18px] h-[18px]" strokeWidth={1.85} />
        )}
      </button>
    </div>
  );

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tam Ekran Müzik Oynatıcı"
      className="fixed inset-0 z-[120] h-[100dvh] w-full flex flex-col bg-[#121210] text-[#F6F5F1] overflow-hidden"
    >
      {/* GPU-Friendly Blurred Album Cover + Calm Drifting Dynamic Tone Wash */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          key={`np-drift-a-${song.id}`}
          className="m3e-tone-transition m3e-drift-primary absolute -inset-12 transform-gpu"
          style={{
            background:
              'radial-gradient(ellipse 76% 54% at 38% 18%, rgba(var(--m3-tonal-primary-rgb, 216, 238, 120), 0.22) 0%, rgba(var(--m3-tonal-primary-rgb, 216, 238, 120), 0.06) 46%, transparent 74%)',
          }}
        />
        <div
          key={`np-drift-b-${song.id}`}
          className="m3e-tone-transition m3e-drift-secondary absolute -inset-12 transform-gpu"
          style={{
            background:
              'radial-gradient(ellipse 68% 52% at 68% 66%, rgba(var(--m3-tonal-secondary-rgb, 168, 194, 120), 0.14) 0%, transparent 72%)',
          }}
        />
        <div className="relative max-w-3xl mx-auto h-96">
          {song.coverUrl?.trim() && !coverError && (
            <img
              key={song.id}
              src={song.coverUrl}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="m3e-drift-cover w-full h-full object-cover blur-3xl opacity-[0.22] transform-gpu select-none transition-opacity duration-1000 ease-in-out"
            />
          )}
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#121210]/15 via-[#121210]/68 to-[#121210]/94" />
      </div>

      {/* TOP STUDIO HEADER BAR */}
      <header className="relative z-20 shrink-0 w-full border-b border-white/[0.06] bg-[#121210]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2">
          {/* Left: Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-3 py-2 rounded-full text-[#F6F5F1] hover:bg-white/[0.08] transition-transform duration-100 ease-out active:scale-[0.96] flex items-center gap-1.5 cursor-pointer"
            title="Kapat / Simge Durumuna Küçült"
            aria-label="Kapat"
          >
            <ChevronDown className="w-5 h-5" strokeWidth={1.85} />
            <span className="text-xs font-semibold">Kapat</span>
          </button>

          {/* Center: Passive Source Info Label */}
          <div className="flex items-center gap-1.5 text-xs text-[#ABA79E] font-medium truncate max-w-[160px] sm:max-w-xs">
            <Music2 className="m3e-tone-transition w-3.5 h-3.5 shrink-0 text-[var(--m3-tonal-primary,#D8EE78)]" strokeWidth={1.75} />
            <span className="truncate">
              {activePlatform === 'youtube_music'
                ? 'YouTube Music'
                : activePlatform === 'spotify'
                ? 'Spotify'
                : 'Apple Music'}
            </span>
          </div>

          {/* Right: Share Lisphere Moment + Queue/Song Picker */}
          <div className="flex items-center gap-1">
            <div className="relative flex items-center">
              {shareCopied && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute right-full mr-2 top-1/2 -translate-y-1/2 z-[130] whitespace-nowrap px-3 py-1 rounded-full text-xs font-semibold bg-[#272522] text-[#F6F5F1] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.35)] shadow-lg flex items-center gap-1.5 pointer-events-none"
                >
                  <Check className="w-3 h-3 text-[var(--m3-tonal-primary,#D8EE78)] shrink-0" strokeWidth={2.5} />
                  <span>Lisphere an bağlantısı kopyalandı</span>
                </div>
              )}
              <button
                type="button"
                onClick={handleShare}
                className={`min-h-[42px] min-w-[42px] p-2 rounded-full transition-transform duration-100 ease-out active:scale-[0.96] flex items-center justify-center cursor-pointer ${
                  shareCopied
                    ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] text-[var(--m3-tonal-primary,#D8EE78)]'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1] hover:bg-white/[0.08]'
                }`}
                title={shareCopied ? 'Lisphere an bağlantısı kopyalandı' : 'Lisphere Anını Paylaş'}
                aria-label="Lisphere Anını Paylaş"
              >
                {shareCopied ? (
                  <Check className="w-4 h-4" strokeWidth={2.25} />
                ) : (
                  <Share2 className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onOpenSongPicker();
              }}
              className="min-h-[42px] px-3 py-2 rounded-full text-[#ABA79E] hover:text-[#F6F5F1] hover:bg-white/[0.08] transition-transform duration-100 ease-out active:scale-[0.96] flex items-center gap-1.5 cursor-pointer"
              title="Şarkı Değiştir / Sıra"
              aria-label="Şarkı Değiştir"
            >
              <ListMusic className="w-5 h-5" strokeWidth={1.75} />
              <span className="text-xs font-semibold hidden sm:inline">Sıra</span>
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          DESKTOP LAYOUT (>= 1024px): 2-Column Wide Full-Screen M3E Stage
         ===================================================================== */}
      {isDesktop ? (
      <main className="grid relative z-10 flex-1 min-h-0 max-w-5xl mx-auto w-full grid-cols-12 gap-8 lg:gap-12 items-start px-6 py-6 overflow-y-auto no-scrollbar">
        {/* LEFT COLUMN: Unclipped 28px Squircle Album Cover + Metadata + Seek + Connected Controls */}
        <section className="lg:col-span-6 flex flex-col items-center w-full max-w-[380px] mx-auto space-y-5">
          <div className="w-full max-w-[320px] aspect-square rounded-[28px] overflow-hidden shadow-2xl border border-white/[0.11] bg-[#1E1D1A] shrink-0 group">
            {song.coverUrl && !coverError ? (
              <img
                src={song.coverUrl}
                alt={song.album || song.title}
                referrerPolicy="no-referrer"
                onError={() => setCoverError(true)}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-br ${
                  song.coverGradient || 'from-zinc-700 to-zinc-900'
                } flex items-center justify-center text-white/80`}
              >
                <Music className="w-20 h-20" strokeWidth={1.5} />
              </div>
            )}
          </div>

          {/* Metadata + Heart */}
          <div className="w-full max-w-[340px] space-y-3">
            {renderTrackMeta()}

            {/* Live Room Counter Quick Jump */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                setDesktopTab('listeners');
              }}
              className="m3e-tone-transition text-xs font-medium text-[var(--m3-tonal-primary,#D8EE78)] hover:underline underline-offset-2 flex items-center gap-1.5 transition cursor-pointer"
            >
              <span className="m3e-tone-transition w-1.5 h-1.5 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)]" />
              <span className="tabular-nums">{activeRoomListeners.length}</span>
              <span>kişi şu an bu odada</span>
            </button>

            {/* Seek Bar */}
            {renderSeekBlock()}

            {/* Connected Transport Controls */}
            <div className="pt-1">{renderTransportControls()}</div>
          </div>
        </section>

        {/* RIGHT COLUMN: Full-Height Scrollable M3E Panel (Sözler | Sıradaki | Radyo | Oda (X)) */}
        <section className="lg:col-span-6 h-[calc(100dvh-132px)] max-h-[680px] flex flex-col rounded-[28px] ls-vinyl-glass overflow-hidden">
          {/* Clean Single-Line 4-Tab Bar */}
          <div
            role="tablist"
            aria-label="Oynatıcı sekmeleri"
            className="shrink-0 p-2.5 border-b border-white/[0.08] bg-[#121210]/45"
          >
            <div className="grid grid-cols-4 gap-1 w-full p-1 rounded-full bg-white/[0.04] border border-white/[0.06]">
              <button
                type="button"
                role="tab"
                aria-selected={desktopTab === 'lyrics'}
                onClick={() => {
                  triggerHaptic(12);
                  setDesktopTab('lyrics');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  desktopTab === 'lyrics'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-white'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Sözler</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={desktopTab === 'queue'}
                onClick={() => {
                  triggerHaptic(12);
                  setDesktopTab('queue');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  desktopTab === 'queue'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-white'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Sıradaki</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={desktopTab === 'radio'}
                onClick={() => {
                  triggerHaptic(12);
                  setDesktopTab('radio');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  desktopTab === 'radio'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-white'
                }`}
              >
                <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Radyo</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={desktopTab === 'listeners'}
                onClick={() => {
                  triggerHaptic(12);
                  setDesktopTab('listeners');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  desktopTab === 'listeners'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] shrink-0" />
                <span>Oda ({activeRoomListeners.length})</span>
              </button>
            </div>
          </div>

          {/* Scrollable Tab Content Filling Full Right Column Height */}
          {desktopTab === 'lyrics' ? (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {renderLyricsContent(desktopLyricsRef, false)}
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-4">
              {desktopTab === 'queue' && renderQueueList()}
              {desktopTab === 'radio' && renderRadioList()}
              {desktopTab === 'listeners' && renderRoomListeners()}
            </div>
          )}
        </section>
      </main>
      ) : (
      /* =====================================================================
          MOBILE & TABLET LAYOUT (< 1024px): Full-Screen Balanced M3E Vertical Stage
         ===================================================================== */
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar">
        <div className="min-h-full w-full max-w-md mx-auto px-5 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col">
          {/* Primary Viewport Hero Block: Switcher + Cover/Lyrics + Metadata + Seek + Controls */}
          <div className="flex flex-col items-center justify-center space-y-5">
            {/* Compact Hero Mode Switcher: Kapak | Sözler */}
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#1E1D1A] border border-white/[0.09]">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setMobileHeroMode('cover');
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  mobileHeroMode === 'cover'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1]'
                }`}
              >
                <Music className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Kapak</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setMobileHeroMode('lyrics');
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  mobileHeroMode === 'lyrics'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1]'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Sözler</span>
              </button>
            </div>

            {/* Unclipped 28px Squircle Album Cover OR Synchronized Lyrics */}
            {mobileHeroMode === 'cover' ? (
              <div className="w-[72vw] max-w-[300px] aspect-square mx-auto rounded-[28px] overflow-hidden shadow-2xl border border-white/[0.11] bg-[#1E1D1A] shrink-0">
                {song.coverUrl && !coverError ? (
                  <img
                    src={song.coverUrl}
                    alt={song.album || song.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${
                      song.coverGradient || 'from-zinc-700 to-zinc-900'
                    } flex items-center justify-center text-white/80`}
                  >
                    <Music className="w-16 h-16" strokeWidth={1.5} />
                  </div>
                )}
              </div>
            ) : (
              <div className="w-[82vw] max-w-[320px] aspect-square mx-auto rounded-[28px] ls-vinyl-glass shadow-xl flex flex-col overflow-hidden shrink-0">
                {renderLyricsContent(mobileLyricsRef, true)}
              </div>
            )}

            {/* Track Title, Artist & Like Button */}
            <div className="w-full space-y-3 pt-1">
              {renderTrackMeta()}
              {renderSeekBlock()}
              <div className="pt-1">{renderTransportControls()}</div>
            </div>
          </div>

          {/* Bottom Drawer/List Area: Sıradaki | Radyo | Oda (X) */}
          <section
            ref={mobileQueueSectionRef}
            className="mt-7 pt-5 border-t border-white/[0.08] space-y-4"
          >
            <div
              role="tablist"
              aria-label="Alt oynatıcı listeleri"
              className="grid grid-cols-3 gap-1 w-full p-1 rounded-full bg-[#1E1D1A] border border-white/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileBottomTab === 'queue'}
                onClick={() => {
                  triggerHaptic(12);
                  setMobileBottomTab('queue');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mobileBottomTab === 'queue'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1]'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Sıradaki</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mobileBottomTab === 'radio'}
                onClick={() => {
                  triggerHaptic(12);
                  setMobileBottomTab('radio');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mobileBottomTab === 'radio'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1]'
                }`}
              >
                <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Radyo</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mobileBottomTab === 'listeners'}
                onClick={() => {
                  triggerHaptic(12);
                  setMobileBottomTab('listeners');
                }}
                className={`whitespace-nowrap text-xs px-2 py-2 rounded-full font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mobileBottomTab === 'listeners'
                    ? 'm3-tonal-cta shadow-sm'
                    : 'text-[#ABA79E] hover:text-[#F6F5F1]'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Oda ({activeRoomListeners.length})</span>
              </button>
            </div>

            <div className="pb-4">
              {mobileBottomTab === 'queue' && renderQueueList()}
              {mobileBottomTab === 'radio' && renderRadioList()}
              {mobileBottomTab === 'listeners' && renderRoomListeners()}
            </div>
          </section>
        </div>
      </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

export const NowPlayingModal: React.FC<Props> = React.memo((props) => {
  if (!props.isOpen) return null;
  return <NowPlayingModalInner {...props} />;
});
NowPlayingModal.displayName = 'NowPlayingModal';
