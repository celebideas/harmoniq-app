import { Song } from '../types';
import { getSongCanonicalKey } from './canonicalTrackService';

export type MomentMoodTag = 'gece' | 'nostalji' | 'yol' | 'zirve';

export interface MomentMoodMeta {
  id: MomentMoodTag;
  label: string;
}

export const MOMENT_MOOD_TAGS: ReadonlyArray<MomentMoodMeta> = [
  { id: 'gece', label: 'Gece' },
  { id: 'nostalji', label: 'Nostalji' },
  { id: 'yol', label: 'Yol' },
  { id: 'zirve', label: 'Zirve' },
];

export interface MomentDrop {
  id: string;
  trackKey: string;
  songId: string;
  trackTitle: string;
  trackArtist: string;
  second: number;
  text: string;
  moodTag: MomentMoodTag;
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorAvatarUrl?: string;
  authorGradient: string;
  likesCount: number;
  likedByMe: boolean;
  isMine: boolean;
  createdAt: number;
}

export interface DailyMomentDrop {
  dateKey: string; // YYYY-MM-DD (local date)
  songId: string;
  trackKey: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  coverGradient: string;
  durationSeconds: number;
  second: number;
  note: string;
  moodTag: MomentMoodTag;
  createdAt: number;
}

export interface SafetyReportEntry {
  id: string;
  targetUserId: string;
  targetUserName: string;
  category: string;
  createdAt: number;
}

export const MOMENT_DROPS_STORAGE_KEY = 'lisphere_moment_drops_v2';
export const DAILY_DROPS_STORAGE_KEY = 'lisphere_daily_drops_v1';
export const SAFETY_REPORTS_STORAGE_KEY = 'lisphere_safety_reports_v1';
export const BLOCKED_USERS_STORAGE_KEY = 'lisphere_blocked_users';
const LEGACY_VIBE_NOTES_KEY = 'lisphere_vibe_notes_by_song';

const MAX_DROPS_PER_TRACK = 40;
const MAX_DAILY_DROPS_HISTORY = 90;

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) return fallback;
  try {
    const raw = globalThis.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) return;
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAllMomentDrops(): Record<string, MomentDrop[]> {
  const current = safeReadJson<Record<string, MomentDrop[]>>(MOMENT_DROPS_STORAGE_KEY, {});
  if (current && typeof current === 'object' && !Array.isArray(current)) {
    return current;
  }
  return {};
}

export function getMomentDropsForSong(
  song: Pick<Song, 'id' | 'artist' | 'title'> | null | undefined,
  blockedUserIds: string[] = []
): MomentDrop[] {
  if (!song) return [];
  const trackKey = getSongCanonicalKey(song);
  const store = loadAllMomentDrops();
  const blockedSet = new Set(blockedUserIds);

  let drops = Array.isArray(store[trackKey]) ? store[trackKey] : [];

  // One-time seamless migration of user's own legacy vibe notes for this song
  if (drops.length === 0) {
    const legacy = safeReadJson<Record<string, Array<{
      id?: string;
      userInitials?: string;
      userName?: string;
      avatarGradient?: string;
      avatarUrl?: string;
      second?: number;
      note?: string;
      isMine?: boolean;
    }>>>(LEGACY_VIBE_NOTES_KEY, {});
    const legacySongNotes = legacy?.[song.id];
    if (Array.isArray(legacySongNotes) && legacySongNotes.length > 0) {
      const migrated: MomentDrop[] = legacySongNotes
        .filter((n) => n && typeof n.note === 'string' && n.note.trim().length > 0)
        .map((n, idx) => ({
          id: n.id || `migrated-${song.id}-${idx}`,
          trackKey,
          songId: song.id,
          trackTitle: song.title,
          trackArtist: song.artist,
          second: Math.max(0, Math.floor(n.second || 0)),
          text: (n.note || '').trim().slice(0, 180),
          moodTag: 'gece',
          authorId: n.isMine ? 'me' : `legacy-${idx}`,
          authorName: n.userName || 'Sen',
          authorInitials: (n.userInitials || 'SN').slice(0, 2).toUpperCase(),
          authorAvatarUrl: n.avatarUrl,
          authorGradient: n.avatarGradient || 'from-[#D8EE78] to-[#98B84E]',
          likesCount: 0,
          likedByMe: false,
          isMine: Boolean(n.isMine),
          createdAt: Date.now() - idx * 1000,
        }));
      if (migrated.length > 0) {
        store[trackKey] = migrated;
        safeWriteJson(MOMENT_DROPS_STORAGE_KEY, store);
        drops = migrated;
      }
    }
  }

  return drops
    .filter((d) => !blockedSet.has(d.authorId))
    .slice()
    .sort((a, b) => a.second - b.second || b.createdAt - a.createdAt);
}

export function createMomentDrop(params: {
  song: Pick<Song, 'id' | 'artist' | 'title' | 'durationSeconds'>;
  second: number;
  text: string;
  moodTag: MomentMoodTag;
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorAvatarUrl?: string;
  authorGradient?: string;
}): MomentDrop | null {
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 180);
  if (!cleanText) return null;

  const trackKey = getSongCanonicalKey(params.song);
  const maxDur = Math.max(1, Math.floor(params.song.durationSeconds || 240));
  const clampedSecond = Math.min(maxDur, Math.max(0, Math.floor(params.second || 0)));

  const drop: MomentDrop = {
    id: `drop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    trackKey,
    songId: params.song.id,
    trackTitle: params.song.title,
    trackArtist: params.song.artist,
    second: clampedSecond,
    text: cleanText,
    moodTag: params.moodTag,
    authorId: params.authorId || 'me',
    authorName: params.authorName || 'Sen',
    authorInitials: (params.authorInitials || 'SN').slice(0, 2).toUpperCase(),
    authorAvatarUrl: params.authorAvatarUrl,
    authorGradient: params.authorGradient || 'from-[#D8EE78] to-[#98B84E]',
    likesCount: 0,
    likedByMe: false,
    isMine: true,
    createdAt: Date.now(),
  };

  const store = loadAllMomentDrops();
  const existing = Array.isArray(store[trackKey]) ? store[trackKey] : [];
  store[trackKey] = [drop, ...existing].slice(0, MAX_DROPS_PER_TRACK);
  safeWriteJson(MOMENT_DROPS_STORAGE_KEY, store);

  return drop;
}

export function toggleMomentDropLike(trackKey: string, dropId: string): MomentDrop[] {
  const store = loadAllMomentDrops();
  const list = Array.isArray(store[trackKey]) ? store[trackKey] : [];
  const next = list.map((d) => {
    if (d.id !== dropId) return d;
    const nextLiked = !d.likedByMe;
    return {
      ...d,
      likedByMe: nextLiked,
      likesCount: Math.max(0, d.likesCount + (nextLiked ? 1 : -1)),
    };
  });
  store[trackKey] = next;
  safeWriteJson(MOMENT_DROPS_STORAGE_KEY, store);
  return next.slice().sort((a, b) => a.second - b.second || b.createdAt - a.createdAt);
}

export function deleteMomentDrop(trackKey: string, dropId: string): MomentDrop[] {
  const store = loadAllMomentDrops();
  const list = Array.isArray(store[trackKey]) ? store[trackKey] : [];
  const next = list.filter((d) => d.id !== dropId);
  store[trackKey] = next;
  safeWriteJson(MOMENT_DROPS_STORAGE_KEY, store);
  return next.slice().sort((a, b) => a.second - b.second || b.createdAt - a.createdAt);
}

export function getTotalMomentDropsCount(): number {
  const store = loadAllMomentDrops();
  return Object.values(store).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
}

// =========================================================================
// "BUGÜNÜN SANİYESİ" — Daily Moment Drop Ritual
// =========================================================================

export function loadDailyDropsHistory(): Record<string, DailyMomentDrop> {
  const raw = safeReadJson<Record<string, DailyMomentDrop>>(DAILY_DROPS_STORAGE_KEY, {});
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }
  return {};
}

export function getTodayDailyDrop(now: Date = new Date()): DailyMomentDrop | null {
  const history = loadDailyDropsHistory();
  return history[getLocalDateKey(now)] || null;
}

export function saveTodayDailyDrop(params: {
  song: Song;
  second: number;
  note: string;
  moodTag: MomentMoodTag;
  now?: Date;
}): DailyMomentDrop | null {
  const cleanNote = params.note.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!cleanNote) return null;

  const dateKey = getLocalDateKey(params.now);
  const maxDur = Math.max(1, Math.floor(params.song.durationSeconds || 240));
  const entry: DailyMomentDrop = {
    dateKey,
    songId: params.song.id,
    trackKey: getSongCanonicalKey(params.song),
    title: params.song.title,
    artist: params.song.artist,
    album: params.song.album,
    coverUrl: params.song.coverUrl,
    coverGradient: params.song.coverGradient || 'from-zinc-700 to-zinc-900',
    durationSeconds: maxDur,
    second: Math.min(maxDur, Math.max(0, Math.floor(params.second || 0))),
    note: cleanNote,
    moodTag: params.moodTag,
    createdAt: Date.now(),
  };

  const history = loadDailyDropsHistory();
  history[dateKey] = entry;

  // Prune old entries beyond MAX_DAILY_DROPS_HISTORY
  const keys = Object.keys(history).sort();
  if (keys.length > MAX_DAILY_DROPS_HISTORY) {
    const excess = keys.length - MAX_DAILY_DROPS_HISTORY;
    for (let i = 0; i < excess; i++) {
      delete history[keys[i]];
    }
  }

  safeWriteJson(DAILY_DROPS_STORAGE_KEY, history);
  return entry;
}

/**
 * Calculates the user's consecutive-day "Bugünün Saniyesi" streak.
 * Counts backwards starting from today (or yesterday if today isn't dropped yet).
 */
export function getDailyDropStreak(now: Date = new Date()): number {
  const history = loadDailyDropsHistory();
  const keys = Object.keys(history);
  if (keys.length === 0) return 0;

  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = getLocalDateKey(cursor);

  // If not yet dropped today, check if streak is alive from yesterday
  if (!history[todayKey]) {
    cursor.setDate(cursor.getDate() - 1);
    if (!history[getLocalDateKey(cursor)]) return 0;
  }

  let streak = 0;
  while (history[getLocalDateKey(cursor)]) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// =========================================================================
// STORE-REQUIRED UGC SAFETY HELPERS (Reports & Blocked Users)
// =========================================================================

export function submitSafetyReport(params: {
  targetUserId: string;
  targetUserName: string;
  category: string;
}): SafetyReportEntry {
  const entry: SafetyReportEntry = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    targetUserId: params.targetUserId,
    targetUserName: params.targetUserName,
    category: params.category,
    createdAt: Date.now(),
  };
  const existing = safeReadJson<SafetyReportEntry[]>(SAFETY_REPORTS_STORAGE_KEY, []);
  const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 50);
  safeWriteJson(SAFETY_REPORTS_STORAGE_KEY, next);
  return entry;
}

export function getBlockedUsersList(): string[] {
  const list = safeReadJson<string[]>(BLOCKED_USERS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function removeBlockedUser(userId: string): string[] {
  const next = getBlockedUsersList().filter((id) => id !== userId);
  safeWriteJson(BLOCKED_USERS_STORAGE_KEY, next);
  return next;
}
