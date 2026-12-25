import { Song } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';

export interface CuratedFrequencyRoom {
  id: string;
  title: string;
  subtitle: string;
  vibeTag: string;
  moodCategory: 'night' | 'rock' | 'energy' | 'calm';
  accentGradient: string;
  /** Deterministic phase offset in seconds so rooms never spin the same track simultaneously */
  clockOffsetSeconds: number;
  tracks: Song[];
}

export interface CuratedRoomLiveState {
  room: CuratedFrequencyRoom;
  currentSong: Song;
  nextSong: Song;
  currentSecond: number;
  durationSeconds: number;
  progressPercent: number;
  trackIndex: number;
}

const byId = (id: string, fallbackIdx: number): Song =>
  SAMPLE_SONGS.find((s) => s.id === id) || SAMPLE_SONGS[fallbackIdx % SAMPLE_SONGS.length];

const duman = byId('song-duman', 0);
const morVeOtesi = byId('song-morveotesi', 1);
const arctic = byId('song-arctic', 2);
const jakuzi = byId('song-jakuzi', 3);
const teoman = byId('song-teoman', 4);
const shePastAway = byId('song-shepastaway', 5);

/**
 * 6 Always-On Curated Frequency Rooms (Solves Cold-Start Fragmentation)
 * Instead of splitting 50 users across 50 empty tracks, everyone entering a room
 * syncs deterministically to the exact same UTC clock position with zero server drift.
 */
export const CURATED_FREQUENCY_ROOMS: ReadonlyArray<CuratedFrequencyRoom> = [
  {
    id: 'gece-alternatif',
    title: 'Gece Yarısı Türkçe Alternatif',
    subtitle: 'Duman, Mor ve Ötesi, Teoman ve geç saat klasikleri',
    vibeTag: 'Gece',
    moodCategory: 'night',
    accentGradient: 'from-amber-700/80 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 0,
    tracks: [duman, morVeOtesi, teoman, jakuzi],
  },
  {
    id: 'kadikoy-indie',
    title: 'Kadıköy Indie & Post-Punk',
    subtitle: 'Arctic Monkeys, Jakuzi ve sahil sonrası gitarlar',
    vibeTag: 'Indie',
    moodCategory: 'rock',
    accentGradient: 'from-stone-700/80 via-zinc-900 to-[#121210]',
    clockOffsetSeconds: 137,
    tracks: [arctic, jakuzi, shePastAway, duman],
  },
  {
    id: 'gece-surusu-darkwave',
    title: 'Gece Sürüşü Darkwave',
    subtitle: 'Analog synthler, soğuk dalga ve şehir ışıkları',
    vibeTag: 'Synth',
    moodCategory: 'energy',
    accentGradient: 'from-teal-900/80 via-neutral-900 to-[#121210]',
    clockOffsetSeconds: 295,
    tracks: [shePastAway, jakuzi, arctic],
  },
  {
    id: 'rock-klasikleri',
    title: '2000’ler Türkçe Rock',
    subtitle: 'Yüksek ses nakaratlar ve unutulmayan gitar soloları',
    vibeTag: 'Rock',
    moodCategory: 'rock',
    accentGradient: 'from-rose-900/75 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 412,
    tracks: [morVeOtesi, duman, teoman],
  },
  {
    id: 'sabah-akustik',
    title: 'Sakin Akustik & Kahve',
    subtitle: 'Güne yavaş başlarken eşlik eden dingin tınılar',
    vibeTag: 'Dingin',
    moodCategory: 'calm',
    accentGradient: 'from-amber-900/70 via-neutral-900 to-[#121210]',
    clockOffsetSeconds: 530,
    tracks: [teoman, arctic, duman],
  },
  {
    id: 'odak-frekansi',
    title: 'Derin Odak & Gece Masası',
    subtitle: 'Akışı bölmeyen hipnotik ritimler ve synth hatları',
    vibeTag: 'Odak',
    moodCategory: 'energy',
    accentGradient: 'from-cyan-950/85 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 678,
    tracks: [jakuzi, shePastAway, morVeOtesi],
  },
];

/**
 * Deterministic UTC clock resolver:
 * Any two clients calling this with the same timestamp (Date.now()) compute
 * the exact same track and playback second for a curated room.
 */
export function getCuratedRoomLiveState(
  room: CuratedFrequencyRoom,
  nowMs: number = Date.now()
): CuratedRoomLiveState {
  const safeTracks = room.tracks.length > 0 ? room.tracks : SAMPLE_SONGS;
  const durations = safeTracks.map((t) => Math.max(60, Math.floor(t.durationSeconds || 210)));
  const totalCycleSeconds = durations.reduce((sum, d) => sum + d, 0);

  const utcSeconds = Math.floor(Math.max(0, nowMs) / 1000);
  const cyclePos = ((utcSeconds + room.clockOffsetSeconds) % totalCycleSeconds + totalCycleSeconds) % totalCycleSeconds;

  let elapsed = 0;
  let trackIndex = 0;
  for (let i = 0; i < durations.length; i++) {
    if (cyclePos < elapsed + durations[i]) {
      trackIndex = i;
      break;
    }
    elapsed += durations[i];
  }

  const currentSong = safeTracks[trackIndex];
  const nextSong = safeTracks[(trackIndex + 1) % safeTracks.length];
  const durationSeconds = durations[trackIndex];
  const currentSecond = Math.max(0, Math.min(durationSeconds - 1, cyclePos - elapsed));
  const progressPercent = Math.min(100, Math.max(0, (currentSecond / durationSeconds) * 100));

  return {
    room,
    currentSong,
    nextSong,
    currentSecond,
    durationSeconds,
    progressPercent,
    trackIndex,
  };
}
