import { Song } from '../types';
import { SAMPLE_SONGS } from '../data/mockData';

export interface CuratedFrequencyRoom {
  id: string;
  title: string;
  subtitle: string;
  vibeTag: string;
  moodCategory: 'night' | 'rock' | 'energy' | 'calm';
  accentGradient: string;
  /** Deterministic phase offset in seconds so rooms stay out of phase */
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

function makeCuratedSong(params: {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSeconds: number;
  coverGradient: string;
  coverUrl?: string;
  bpm: number;
  keyNote: string;
  releaseYear: number;
  soundType: Song['soundType'];
}): Song {
  const dur = Math.max(60, Math.floor(params.durationSeconds));
  return {
    id: params.id,
    title: params.title,
    artist: params.artist,
    album: params.album,
    genre: params.genre,
    rawMediaTitle: `${params.artist} - ${params.title}`,
    coverGradient: params.coverGradient,
    coverUrl: params.coverUrl,
    durationSeconds: dur,
    bpm: params.bpm,
    keyNote: params.keyNote,
    catalogNumber: `CAT: ${params.id.toUpperCase()}`,
    releaseYear: params.releaseYear,
    soundType: params.soundType,
    timelineMarkers: [
      { second: Math.round(dur * 0.12), label: 'Giriş Melodisi', emoji: '⚡' },
      { second: Math.round(dur * 0.36), label: 'Nakarat', emoji: '🔥' },
      { second: Math.round(dur * 0.66), label: 'Zirve', emoji: '✨' },
    ],
    lyrics: [],
  };
}

// 6 pairwise-disjoint anchor songs from SAMPLE_SONGS
const duman = byId('song-duman', 0);
const morVeOtesi = byId('song-morveotesi', 1);
const arctic = byId('song-arctic', 2);
const jakuzi = byId('song-jakuzi', 3);
const teoman = byId('song-teoman', 4);
const shePastAway = byId('song-shepastaway', 5);

// 18 additional curated tracks so every room has a unique 4-track pool (24 distinct tracks total)
const reddNefes = makeCuratedSong({
  id: 'cur-redd-nefes',
  title: 'Nefes Bile Almadan',
  artist: 'Redd',
  album: '21',
  genre: 'Alternatif Rock',
  durationSeconds: 254,
  coverGradient: 'from-rose-800 via-zinc-900 to-black',
  bpm: 120,
  keyNote: 'Am',
  releaseYear: 2009,
  soundType: 'rock',
});
const pilliBebekBak = makeCuratedSong({
  id: 'cur-pillibebek-bak',
  title: 'Bak',
  artist: 'Pilli Bebek',
  album: 'Olsun',
  genre: 'Türkçe Rock',
  durationSeconds: 248,
  coverGradient: 'from-amber-800 via-zinc-900 to-black',
  bpm: 108,
  keyNote: 'Dm',
  releaseYear: 2007,
  soundType: 'rock',
});
const dedublumanBelki = makeCuratedSong({
  id: 'cur-dedubluman-belki',
  title: 'Belki',
  artist: 'Dedublüman',
  album: 'Belki',
  genre: 'Alternatif Rock',
  durationSeconds: 216,
  coverGradient: 'from-slate-800 via-zinc-900 to-black',
  bpm: 110,
  keyNote: 'Em',
  releaseYear: 2021,
  soundType: 'rock',
});

const adamlarSarhos = makeCuratedSong({
  id: 'cur-adamlar-sarhos',
  title: 'Sarhoş',
  artist: 'Adamlar',
  album: 'Dünya Günlükleri',
  genre: 'Alternatif Rock',
  durationSeconds: 234,
  coverGradient: 'from-emerald-800 via-zinc-900 to-black',
  bpm: 114,
  keyNote: 'G',
  releaseYear: 2019,
  soundType: 'indie',
});
const madrigalSeniDert = makeCuratedSong({
  id: 'cur-madrigal-seni-dert',
  title: 'Seni Dert Etmeler',
  artist: 'Madrigal',
  album: 'Neogazino',
  genre: 'Alternatif Pop',
  durationSeconds: 188,
  coverGradient: 'from-purple-800 via-zinc-900 to-black',
  bpm: 122,
  keyNote: 'Bm',
  releaseYear: 2020,
  soundType: 'indie',
});
const beaArayanBulur = makeCuratedSong({
  id: 'cur-bea-arayan-bulur',
  title: 'Arayan Bulur',
  artist: 'Büyük Ev Ablukada',
  album: 'Fırtınayt',
  genre: 'Alternatif & Elektronik',
  durationSeconds: 242,
  coverGradient: 'from-indigo-800 via-stone-900 to-black',
  bpm: 124,
  keyNote: 'Cm',
  releaseYear: 2017,
  soundType: 'synthwave',
});

const molchatSudno = makeCuratedSong({
  id: 'cur-molchat-sudno',
  title: 'Sudno',
  artist: 'Molchat Doma',
  album: 'Etazhi',
  genre: 'Karanlık Dalga / Post-Punk',
  durationSeconds: 142,
  coverGradient: 'from-zinc-700 via-neutral-900 to-black',
  bpm: 126,
  keyNote: 'Fm',
  releaseYear: 2018,
  soundType: 'indie',
});
const gsaIstikrarli = makeCuratedSong({
  id: 'cur-gsa-istikrarli',
  title: 'İstikrarlı Hayal Hakikattir',
  artist: 'Gaye Su Akyol',
  album: 'İstikrarlı Hayal Hakikattir',
  genre: 'Psikedelik Rock',
  durationSeconds: 246,
  coverGradient: 'from-fuchsia-900 via-stone-900 to-black',
  bpm: 118,
  keyNote: 'Em',
  releaseYear: 2018,
  soundType: 'anatolian',
});
const jakuziSuphe = makeCuratedSong({
  id: 'cur-jakuzi-suphe',
  title: 'Şüphe',
  artist: 'Jakuzi',
  album: 'Hata Payı',
  genre: 'Synth Pop / Karanlık Dalga',
  durationSeconds: 226,
  coverGradient: 'from-teal-900 via-zinc-900 to-black',
  coverUrl: '/covers/jakuzi.jpg',
  bpm: 122,
  keyNote: 'Am',
  releaseYear: 2019,
  soundType: 'synthwave',
});

const sebnemSilBastan = makeCuratedSong({
  id: 'cur-sebnem-sil-bastan',
  title: 'Sil Baştan',
  artist: 'Şebnem Ferah',
  album: 'Kelimeler Yetse',
  genre: 'Türkçe Rock',
  durationSeconds: 295,
  coverGradient: 'from-violet-800 via-zinc-900 to-black',
  bpm: 92,
  keyNote: 'Fm',
  releaseYear: 2003,
  soundType: 'rock',
});
const dumanSendenDaha = makeCuratedSong({
  id: 'cur-duman-senden-daha',
  title: 'Senden Daha Güzel',
  artist: 'Duman',
  album: 'Duman II',
  genre: 'Türkçe Rock',
  durationSeconds: 212,
  coverGradient: 'from-orange-800 via-neutral-900 to-black',
  coverUrl: '/covers/duman.jpg',
  bpm: 128,
  keyNote: 'C',
  releaseYear: 2009,
  soundType: 'rock',
});
const athenaKafamaGore = makeCuratedSong({
  id: 'cur-athena-kafama-gore',
  title: 'Kafama Göre',
  artist: 'Athena',
  album: 'Altüst',
  genre: 'Türkçe Rock',
  durationSeconds: 210,
  coverGradient: 'from-yellow-700 via-amber-950 to-black',
  bpm: 145,
  keyNote: 'A',
  releaseYear: 2014,
  soundType: 'rock',
});

const kalbenSaclar = makeCuratedSong({
  id: 'cur-kalben-saclar',
  title: 'Saçlar',
  artist: 'Kalben',
  album: 'Kalben',
  genre: 'Akustik & Alternatif',
  durationSeconds: 229,
  coverGradient: 'from-amber-900 via-stone-900 to-black',
  bpm: 96,
  keyNote: 'G',
  releaseYear: 2016,
  soundType: 'lofi',
});
const perdeninAnlatOna = makeCuratedSong({
  id: 'cur-perdenin-anlat-ona',
  title: 'Anlat Ona',
  artist: 'Perdenin Ardındakiler',
  album: 'Anlat Ona',
  genre: 'Alternatif Akustik',
  durationSeconds: 224,
  coverGradient: 'from-indigo-800 via-zinc-900 to-black',
  bpm: 112,
  keyNote: 'Em',
  releaseYear: 2019,
  soundType: 'lofi',
});
const yzkBosGemiler = makeCuratedSong({
  id: 'cur-yzk-bos-gemiler',
  title: 'Boş Gemiler',
  artist: 'Yüzyüzeyken Konuşuruz',
  album: 'Akustik Travma',
  genre: 'Alternatif Akustik',
  durationSeconds: 219,
  coverGradient: 'from-stone-700 via-neutral-900 to-black',
  bpm: 106,
  keyNote: 'Dm',
  releaseYear: 2018,
  soundType: 'lofi',
});

const kavinskyNightcall = makeCuratedSong({
  id: 'cur-kavinsky-nightcall',
  title: 'Nightcall',
  artist: 'Kavinsky',
  album: 'OutRun',
  genre: 'Synthwave & Elektronik',
  durationSeconds: 258,
  coverGradient: 'from-pink-900 via-indigo-950 to-black',
  bpm: 91,
  keyNote: 'Am',
  releaseYear: 2010,
  soundType: 'synthwave',
});
const tameLetItHappen = makeCuratedSong({
  id: 'cur-tame-let-it-happen',
  title: 'Let It Happen',
  artist: 'Tame Impala',
  album: 'Currents',
  genre: 'Psikedelik & Elektronik',
  durationSeconds: 256,
  coverGradient: 'from-purple-800 via-rose-950 to-black',
  bpm: 125,
  keyNote: 'D',
  releaseYear: 2015,
  soundType: 'synthwave',
});
const daftVeridisQuo = makeCuratedSong({
  id: 'cur-daft-veridis-quo',
  title: 'Veridis Quo',
  artist: 'Daft Punk',
  album: 'Discovery',
  genre: 'Elektronik',
  durationSeconds: 344,
  coverGradient: 'from-cyan-900 via-slate-950 to-black',
  bpm: 107,
  keyNote: 'Gm',
  releaseYear: 2001,
  soundType: 'synthwave',
});

/**
 * 6 Always-On Curated Frequency Rooms (Solves Cold-Start Fragmentation)
 * Every room has its own 4-track disjoint pool (24 distinct tracks) so no two rooms
 * ever spin the same song simultaneously under the deterministic UTC clock.
 */
export const CURATED_FREQUENCY_ROOMS: ReadonlyArray<CuratedFrequencyRoom> = [
  {
    id: 'gece-alternatif',
    title: 'Gece Yarısı Türkçe Alternatif',
    subtitle: 'Duman, Redd, Pilli Bebek ve geç saat klasikleri',
    vibeTag: 'Gece',
    moodCategory: 'night',
    accentGradient: 'from-amber-700/80 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 0,
    tracks: [duman, reddNefes, pilliBebekBak, dedublumanBelki],
  },
  {
    id: 'kadikoy-indie',
    title: 'Kadıköy Alternatif & Post-Punk',
    subtitle: 'Arctic Monkeys, Adamlar, Madrigal ve sahil sonrası gitarlar',
    vibeTag: 'Alternatif',
    moodCategory: 'rock',
    accentGradient: 'from-stone-700/80 via-zinc-900 to-[#121210]',
    clockOffsetSeconds: 137,
    tracks: [arctic, adamlarSarhos, madrigalSeniDert, beaArayanBulur],
  },
  {
    id: 'gece-surusu-darkwave',
    title: 'Gece Sürüşü Karanlık Dalga',
    subtitle: 'Analog synthler, soğuk dalga ve şehir ışıkları',
    vibeTag: 'Karanlık Dalga',
    moodCategory: 'energy',
    accentGradient: 'from-teal-900/80 via-neutral-900 to-[#121210]',
    clockOffsetSeconds: 295,
    tracks: [shePastAway, molchatSudno, gsaIstikrarli, jakuziSuphe],
  },
  {
    id: 'rock-klasikleri',
    title: '2000’ler Türkçe Rock',
    subtitle: 'Mor ve Ötesi, Şebnem Ferah, Duman ve yüksek ses nakaratlar',
    vibeTag: 'Türkçe Rock',
    moodCategory: 'rock',
    accentGradient: 'from-rose-900/75 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 412,
    tracks: [morVeOtesi, sebnemSilBastan, dumanSendenDaha, athenaKafamaGore],
  },
  {
    id: 'sabah-akustik',
    title: 'Sakin Akustik & Kahve',
    subtitle: 'Teoman, Kalben ve güne yavaş başlarken dingin tınılar',
    vibeTag: 'Dingin',
    moodCategory: 'calm',
    accentGradient: 'from-amber-900/70 via-neutral-900 to-[#121210]',
    clockOffsetSeconds: 530,
    tracks: [teoman, kalbenSaclar, perdeninAnlatOna, yzkBosGemiler],
  },
  {
    id: 'odak-frekansi',
    title: 'Derin Odak & Gece Masası',
    subtitle: 'Akışı bölmeyen hipnotik ritimler ve elektronik hatlar',
    vibeTag: 'Odak',
    moodCategory: 'energy',
    accentGradient: 'from-cyan-950/85 via-stone-900 to-[#121210]',
    clockOffsetSeconds: 678,
    tracks: [jakuzi, kavinskyNightcall, tameLetItHappen, daftVeridisQuo],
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
  const cyclePos =
    (((utcSeconds + room.clockOffsetSeconds) % totalCycleSeconds) + totalCycleSeconds) %
    totalCycleSeconds;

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
