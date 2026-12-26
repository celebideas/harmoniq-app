import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  increment,
  Timestamp,
  DocumentData,
  UpdateData,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  DailyMomentDrop,
  MomentDrop,
  MomentMoodTag,
  getLocalDateKey,
} from './momentDropsService';

export const LIKED_MOMENT_DROPS_STORAGE_KEY = 'lisphere_liked_moment_drop_ids_v1';
const VALID_MOODS = new Set<MomentMoodTag>(['gece', 'nostalji', 'yol', 'zirve']);
const MAX_DROPS_PER_TRACK = 40;

function tsToMs(ts: unknown): number {
  if (!ts) return Date.now();
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

function clampStr(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const cleaned = (value ?? '').trim();
  if (!cleaned) return fallback.slice(0, maxLen);
  return cleaned.slice(0, maxLen);
}

function clampHttpUrl(value: string | undefined | null, maxLen: number): string {
  const cleaned = (value ?? '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('https://') || cleaned.startsWith('http://')) {
    return cleaned.slice(0, maxLen);
  }
  return '';
}

function clampCoverUrl(value: string | undefined | null, maxLen: number): string {
  const cleaned = (value ?? '').trim();
  if (!cleaned) return '';
  if (
    cleaned.startsWith('https://') ||
    cleaned.startsWith('http://') ||
    cleaned.startsWith('/covers/')
  ) {
    return cleaned.slice(0, maxLen);
  }
  return '';
}

function sanitizeDocId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function getLikedMomentDropIds(): Set<string> {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) return new Set();
  try {
    const raw = globalThis.localStorage.getItem(LIKED_MOMENT_DROPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function setMomentDropLikedLocally(dropId: string, liked: boolean): void {
  if (!dropId || typeof globalThis === 'undefined' || !globalThis.localStorage) return;
  try {
    const set = getLikedMomentDropIds();
    if (liked) {
      set.add(dropId);
    } else {
      set.delete(dropId);
    }
    const trimmed = Array.from(set).slice(-300);
    globalThis.localStorage.setItem(LIKED_MOMENT_DROPS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Pure merge helper combining Firestore Moment Drops with local cache/offline drops.
 * Deduplicates by id, honors blocked user IDs, resolves ownership, and orders deterministically.
 */
export function mergeCloudAndLocalMomentDrops(params: {
  cloudDrops: MomentDrop[];
  localDrops: MomentDrop[];
  myUid?: string | null;
  blockedUserIds?: string[];
  likedDropIds?: Set<string>;
}): MomentDrop[] {
  const blockedSet = new Set(params.blockedUserIds || []);
  const likedSet = params.likedDropIds ?? getLikedMomentDropIds();
  const byId = new Map<string, MomentDrop>();

  for (const local of params.localDrops || []) {
    if (!local || !local.id) continue;
    byId.set(local.id, local);
  }

  for (const cloud of params.cloudDrops || []) {
    if (!cloud || !cloud.id) continue;
    const local = byId.get(cloud.id);
    const merged: MomentDrop = {
      ...cloud,
      likesCount: Math.max(0, Number.isFinite(cloud.likesCount) ? Math.floor(cloud.likesCount) : 0),
      likedByMe: likedSet.has(cloud.id) || Boolean(local?.likedByMe),
      isMine: Boolean(
        local?.isMine ||
          cloud.isMine ||
          cloud.authorId === 'me' ||
          (params.myUid && cloud.authorId === params.myUid)
      ),
    };
    byId.set(cloud.id, merged);
  }

  const normalized: MomentDrop[] = [];
  for (const item of byId.values()) {
    if (blockedSet.has(item.authorId)) continue;
    normalized.push({
      ...item,
      likedByMe: likedSet.has(item.id) || Boolean(item.likedByMe),
      isMine: Boolean(
        item.isMine || item.authorId === 'me' || (params.myUid && item.authorId === params.myUid)
      ),
    });
  }

  return normalized
    .sort((a, b) => a.second - b.second || b.createdAt - a.createdAt)
    .slice(0, MAX_DROPS_PER_TRACK);
}

/**
 * Subscribes to cloud Moment Drops for the current canonical track.
 * Falls back silently to [] when signed out, offline, or if rules are not yet deployed.
 */
export function subscribeCloudMomentDropsForTrack(params: {
  trackKey: string;
  myUid?: string | null;
  onUpdate: (drops: MomentDrop[]) => void;
}): () => void {
  const cleanKey = params.trackKey.trim().slice(0, 160);
  if (!cleanKey || !params.myUid) {
    return () => {};
  }

  try {
    const q = query(
      collection(db, 'momentDrops'),
      where('trackKey', '==', cleanKey),
      limit(MAX_DROPS_PER_TRACK)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const likedSet = getLikedMomentDropIds();
        const drops: MomentDrop[] = [];
        snapshot.forEach((snap) => {
          const d = snap.data();
          if (!d) return;
          const authorId = String(d.authorId || '');
          const rawMood = String(d.moodTag || 'gece') as MomentMoodTag;
          const moodTag: MomentMoodTag = VALID_MOODS.has(rawMood) ? rawMood : 'gece';
          const text = typeof d.text === 'string' ? d.text.trim() : '';
          if (!text) return;

          drops.push({
            id: snap.id,
            trackKey: String(d.trackKey || cleanKey),
            songId: String(d.songId || ''),
            trackTitle: String(d.trackTitle || ''),
            trackArtist: String(d.trackArtist || ''),
            second: Math.max(0, Math.floor(Number(d.second) || 0)),
            text: text.slice(0, 180),
            moodTag,
            authorId,
            authorName: clampStr(String(d.authorName || ''), 60, 'Dinleyici'),
            authorInitials: clampStr(String(d.authorInitials || ''), 4, 'DN').toUpperCase(),
            authorAvatarUrl: typeof d.authorAvatarUrl === 'string' ? d.authorAvatarUrl : undefined,
            authorGradient: clampStr(
              String(d.authorGradient || ''),
              120,
              'from-[#D8EE78] to-[#98B84E]'
            ),
            likesCount: Math.max(0, Math.floor(Number(d.likesCount) || 0)),
            likedByMe: likedSet.has(snap.id),
            isMine: Boolean(params.myUid && authorId === params.myUid),
            createdAt: tsToMs(d.createdAt),
          });
        });
        params.onUpdate(drops);
      },
      () => {
        // Silent fallback to local Moment Drops if permission-denied or offline
        params.onUpdate([]);
      }
    );
  } catch {
    return () => {};
  }
}

export async function publishCloudMomentDrop(
  drop: MomentDrop,
  myUid?: string | null
): Promise<boolean> {
  if (!myUid) return false;
  const cleanId = sanitizeDocId(drop.id);
  const cleanAuthorId = sanitizeDocId(myUid);
  if (!cleanId || !cleanAuthorId) return false;

  const trackKey = clampStr(drop.trackKey, 160);
  const songId = clampStr(drop.songId, 128, 'track');
  const trackTitle = clampStr(drop.trackTitle, 140, 'Şarkı');
  const trackArtist = clampStr(drop.trackArtist, 140, 'Sanatçı');
  const text = clampStr(drop.text, 180);
  if (!trackKey || !text) return false;

  const moodTag: MomentMoodTag = VALID_MOODS.has(drop.moodTag) ? drop.moodTag : 'gece';
  const second = Math.min(7200, Math.max(0, Math.floor(Number(drop.second) || 0)));
  const authorAvatarUrl = clampHttpUrl(drop.authorAvatarUrl, 500);

  const payload: Record<string, unknown> = {
    trackKey,
    songId,
    trackTitle,
    trackArtist,
    second,
    text,
    moodTag,
    authorId: cleanAuthorId,
    authorName: clampStr(drop.authorName, 60, 'Dinleyici'),
    authorInitials: clampStr(drop.authorInitials, 4, 'DN').toUpperCase(),
    authorGradient: clampStr(drop.authorGradient, 120, 'from-[#D8EE78] to-[#98B84E]'),
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (authorAvatarUrl) {
    payload.authorAvatarUrl = authorAvatarUrl;
  }

  try {
    await setDoc(doc(db, 'momentDrops', cleanId), payload);
    return true;
  } catch {
    return false;
  }
}

export async function toggleCloudMomentDropLike(
  dropId: string,
  nextLiked: boolean,
  myUid?: string | null
): Promise<void> {
  setMomentDropLikedLocally(dropId, nextLiked);
  if (!myUid) return;
  const cleanId = sanitizeDocId(dropId);
  if (!cleanId) return;

  try {
    await updateDoc(doc(db, 'momentDrops', cleanId), {
      likesCount: increment(nextLiked ? 1 : -1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silent fallback when rules aren't deployed or client is offline
  }
}

export async function removeCloudMomentDrop(
  dropId: string,
  myUid?: string | null
): Promise<void> {
  if (!myUid) return;
  const cleanId = sanitizeDocId(dropId);
  if (!cleanId) return;

  try {
    await deleteDoc(doc(db, 'momentDrops', cleanId));
  } catch {
    // Silent fallback when rules aren't deployed or client is offline
  }
}

export async function deleteAllUserCloudMomentDrops(myUid: string): Promise<void> {
  const cleanUid = sanitizeDocId(myUid);
  if (!cleanUid) return;
  try {
    const snap = await getDocs(
      query(collection(db, 'momentDrops'), where('authorId', '==', cleanUid), limit(100))
    );
    await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Non-fatal if rules aren't deployed or client is offline
  }
}

// =========================================================================
// "BUGÜNÜN SANİYESİ" — Cloud Daily Moment Drops Sync & Community Feed
// =========================================================================

export interface CloudDailyDrop extends DailyMomentDrop {
  id: string;
  uid: string;
  authorName: string;
  authorInitials: string;
  authorAvatarUrl?: string;
  authorGradient: string;
  isMine: boolean;
}

const MAX_DAILY_DROPS_FEED = 24;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pure merge helper combining today's cloud Daily Drops with the current user's local Daily Drop.
 * Deduplicates same-day entries for the signed-in user, filters blocked accounts, and orders own drop first.
 */
export function mergeTodayDailyDrops(params: {
  cloudDrops: CloudDailyDrop[];
  localDrop: DailyMomentDrop | null;
  myUid?: string | null;
  myName?: string;
  myInitials?: string;
  myAvatarUrl?: string;
  myGradient?: string;
  blockedUserIds?: string[];
  dateKey?: string;
}): CloudDailyDrop[] {
  const activeDateKey = params.dateKey || getLocalDateKey();
  const blockedSet = new Set(params.blockedUserIds || []);
  const byOwnerKey = new Map<string, CloudDailyDrop>();

  for (const drop of params.cloudDrops || []) {
    if (!drop || !drop.uid || drop.dateKey !== activeDateKey) continue;
    if (!drop.note || !drop.note.trim()) continue;
    if (blockedSet.has(drop.uid)) continue;
    const isMine = Boolean(params.myUid && drop.uid === params.myUid);
    const ownerKey = isMine ? '__me__' : drop.uid;
    const prev = byOwnerKey.get(ownerKey);
    if (!prev || drop.createdAt >= prev.createdAt) {
      byOwnerKey.set(ownerKey, {
        ...drop,
        isMine,
      });
    }
  }

  if (
    params.localDrop &&
    params.localDrop.dateKey === activeDateKey &&
    params.localDrop.note.trim()
  ) {
    const localUid = params.myUid ? sanitizeDocId(params.myUid) : 'me';
    const localEntry: CloudDailyDrop = {
      ...params.localDrop,
      id: `${activeDateKey}_${localUid}`,
      uid: localUid,
      authorName: clampStr(params.myName, 60, 'Sen'),
      authorInitials: clampStr(params.myInitials, 4, 'SN').toUpperCase(),
      authorAvatarUrl: params.myAvatarUrl,
      authorGradient: clampStr(params.myGradient, 120, 'from-[#D8EE78] to-[#98B84E]'),
      isMine: true,
    };
    const existingMine = byOwnerKey.get('__me__');
    if (!existingMine || localEntry.createdAt >= existingMine.createdAt) {
      byOwnerKey.set('__me__', localEntry);
    }
  }

  return Array.from(byOwnerKey.values())
    .sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      return b.createdAt - a.createdAt;
    })
    .slice(0, MAX_DAILY_DROPS_FEED);
}

/**
 * Publishes (or updates) today's Daily Drop in Firestore (/dailyDrops/{dateKey}_{uid}).
 * Silently returns false if signed out, offline, or rules are not yet deployed.
 */
export async function publishCloudDailyDrop(
  drop: DailyMomentDrop,
  author: {
    uid?: string | null;
    name: string;
    initials: string;
    avatarUrl?: string;
    gradient?: string;
  }
): Promise<boolean> {
  if (!author.uid) return false;
  const cleanUid = sanitizeDocId(author.uid);
  if (!cleanUid || !DATE_KEY_PATTERN.test(drop.dateKey)) return false;

  const docId = sanitizeDocId(`${drop.dateKey}_${cleanUid}`);
  const trackKey = clampStr(drop.trackKey, 160);
  const songId = clampStr(drop.songId, 128, 'track');
  const title = clampStr(drop.title, 140, 'Şarkı');
  const artist = clampStr(drop.artist, 140, 'Sanatçı');
  const note = clampStr(drop.note, 140);
  if (!docId || !trackKey || !note) return false;

  const moodTag: MomentMoodTag = VALID_MOODS.has(drop.moodTag) ? drop.moodTag : 'gece';
  const durationSeconds = Math.min(7200, Math.max(1, Math.floor(Number(drop.durationSeconds) || 240)));
  const second = Math.min(durationSeconds, Math.max(0, Math.floor(Number(drop.second) || 0)));
  const authorAvatarUrl = clampHttpUrl(author.avatarUrl, 500);
  const coverUrl = clampCoverUrl(drop.coverUrl, 500);
  const album = clampStr(drop.album, 140);

  const sharedFields: Record<string, unknown> = {
    dateKey: drop.dateKey,
    uid: cleanUid,
    authorName: clampStr(author.name, 60, 'Dinleyici'),
    authorInitials: clampStr(author.initials, 4, 'DN').toUpperCase(),
    authorGradient: clampStr(author.gradient, 120, 'from-[#D8EE78] to-[#98B84E]'),
    trackKey,
    songId,
    title,
    artist,
    coverGradient: clampStr(drop.coverGradient, 120, 'from-zinc-700 to-zinc-900'),
    durationSeconds,
    second,
    note,
    moodTag,
    updatedAt: serverTimestamp(),
  };

  if (authorAvatarUrl) sharedFields.authorAvatarUrl = authorAvatarUrl;
  if (album) sharedFields.album = album;
  if (coverUrl) sharedFields.coverUrl = coverUrl;

  try {
    const ref = doc(db, 'dailyDrops', docId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, sharedFields as UpdateData<DocumentData>);
    } else {
      await setDoc(ref, {
        ...sharedFields,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Subscribes to today's community Daily Drops in Firestore.
 * Falls back silently to [] when signed out, offline, or if rules are not yet deployed.
 */
export function subscribeTodayCloudDailyDrops(params: {
  dateKey?: string;
  myUid?: string | null;
  onUpdate: (drops: CloudDailyDrop[]) => void;
}): () => void {
  const activeDateKey = params.dateKey || getLocalDateKey();
  if (!params.myUid || !DATE_KEY_PATTERN.test(activeDateKey)) {
    return () => {};
  }

  try {
    const q = query(
      collection(db, 'dailyDrops'),
      where('dateKey', '==', activeDateKey),
      limit(MAX_DAILY_DROPS_FEED)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const list: CloudDailyDrop[] = [];
        snapshot.forEach((snap) => {
          const d = snap.data();
          if (!d) return;
          const uid = String(d.uid || '');
          const note = typeof d.note === 'string' ? d.note.trim() : '';
          if (!uid || !note) return;
          const rawMood = String(d.moodTag || 'gece') as MomentMoodTag;
          const moodTag: MomentMoodTag = VALID_MOODS.has(rawMood) ? rawMood : 'gece';

          list.push({
            id: snap.id,
            uid,
            dateKey: String(d.dateKey || activeDateKey),
            songId: String(d.songId || ''),
            trackKey: String(d.trackKey || ''),
            title: clampStr(String(d.title || ''), 140, 'Şarkı'),
            artist: clampStr(String(d.artist || ''), 140, 'Sanatçı'),
            album: typeof d.album === 'string' ? d.album : undefined,
            coverUrl: typeof d.coverUrl === 'string' ? d.coverUrl : undefined,
            coverGradient: clampStr(String(d.coverGradient || ''), 120, 'from-zinc-700 to-zinc-900'),
            durationSeconds: Math.max(1, Math.floor(Number(d.durationSeconds) || 240)),
            second: Math.max(0, Math.floor(Number(d.second) || 0)),
            note: note.slice(0, 140),
            moodTag,
            authorName: clampStr(String(d.authorName || ''), 60, 'Dinleyici'),
            authorInitials: clampStr(String(d.authorInitials || ''), 4, 'DN').toUpperCase(),
            authorAvatarUrl: typeof d.authorAvatarUrl === 'string' ? d.authorAvatarUrl : undefined,
            authorGradient: clampStr(
              String(d.authorGradient || ''),
              120,
              'from-[#D8EE78] to-[#98B84E]'
            ),
            isMine: Boolean(params.myUid && uid === params.myUid),
            createdAt: tsToMs(d.updatedAt || d.createdAt),
          });
        });
        params.onUpdate(list);
      },
      () => {
        params.onUpdate([]);
      }
    );
  } catch {
    return () => {};
  }
}

export async function deleteAllUserCloudDailyDrops(myUid: string): Promise<void> {
  const cleanUid = sanitizeDocId(myUid);
  if (!cleanUid) return;
  try {
    const snap = await getDocs(
      query(collection(db, 'dailyDrops'), where('uid', '==', cleanUid), limit(100))
    );
    await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Non-fatal if rules aren't deployed or client is offline
  }
}

/**
 * Persists a user safety/moderation report to Firestore (/safetyReports/{reportId}, write-only).
 * Silently returns false if signed out, offline, or rules are not yet deployed.
 */
export async function submitCloudSafetyReport(params: {
  reporterUid?: string | null;
  targetUserId: string;
  targetUserName: string;
  category: string;
  contextSongId?: string;
}): Promise<boolean> {
  if (!params.reporterUid) return false;
  const cleanReporter = sanitizeDocId(params.reporterUid);
  const cleanTarget = clampStr(params.targetUserId, 128);
  const cleanCategory = clampStr(params.category, 80);
  if (!cleanReporter || !cleanTarget || !cleanCategory) return false;

  const reportId = sanitizeDocId(`rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  if (!reportId) return false;

  const payload: Record<string, unknown> = {
    reporterUid: cleanReporter,
    targetUserId: cleanTarget,
    targetUserName: clampStr(params.targetUserName, 60, 'Kullanıcı'),
    category: cleanCategory,
    createdAt: serverTimestamp(),
  };
  const cleanSongId = clampStr(params.contextSongId, 128);
  if (cleanSongId) payload.contextSongId = cleanSongId;

  try {
    await setDoc(doc(db, 'safetyReports', reportId), payload);
    return true;
  } catch {
    return false;
  }
}
