import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { LoungeUser, Song } from '../types';
import { getSongCanonicalKey } from './canonicalTrackService';

export interface PresencePayload {
  userId: string;
  name: string;
  avatarUrl?: string;
  avatarGradient: string;
  avatarSeed: string;
  city: string;
  currentSongId: string;
  currentSongTitle: string;
  currentSecond: number;
  trustScore: number;
  statusBubble?: string;
  statusNote?: string;
  lastSeen: number;
  isRealUser: true;
}

export type CoListenEventType = 'play' | 'pause' | 'seek' | 'songChange' | 'leave';

export interface CoListenSyncEvent {
  type: CoListenEventType;
  sessionId: string;
  senderTabId: string;
  senderId: string;
  partnerId: string;
  song?: Song;
  second?: number;
  isPlaying?: boolean;
  timestamp: number;
}

export type ReactionEmoji = '🔥' | '🎸' | '❤️' | '💔' | '⚡';

export interface ReactionBroadcastEvent {
  id: string;
  songId: string;
  trackKey?: string;
  emoji: ReactionEmoji;
  second: number;
  senderName: string;
  senderTabId: string;
  timestamp: number;
}

const PRESENCE_TTL_MS = 45000; // 45 seconds timeout
const CHANNEL_NAME = 'lisphere_live_presence';
const VALID_REACTION_EMOJIS = new Set<ReactionEmoji>(['🔥', '🎸', '❤️', '💔', '⚡']);
const VALID_COLISTEN_TYPES = new Set<CoListenEventType>([
  'play',
  'pause',
  'seek',
  'songChange',
  'leave',
]);

function sanitizeCloudId(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned || cleaned.length > 128) return '';
  if (!/^[a-zA-Z0-9_-]+$/.test(cleaned)) return '';
  if (
    cleaned.startsWith('guest_') ||
    cleaned.startsWith('tab_') ||
    cleaned.startsWith('ls_') ||
    cleaned === 'me'
  ) {
    return '';
  }
  return cleaned;
}

/**
 * Deterministic, sorted Firestore pairId for two authenticated users.
 * Returns null if either ID is missing, local-only (guest/tab), or identical.
 */
export function buildCoListenPairId(uid1?: string | null, uid2?: string | null): string | null {
  const a = sanitizeCloudId(uid1);
  const b = sanitizeCloudId(uid2);
  if (!a || !b || a === b) return null;
  const [first, second] = a < b ? [a, b] : [b, a];
  const pairId = `${first}_${second}`;
  return pairId.length <= 128 ? pairId : null;
}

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

function clampCoverOrAudioUrl(value: string | undefined | null, maxLen: number): string {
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

/**
 * Dual-transport real-time channel:
 * 1) BroadcastChannel for instant local multi-tab / guest responsiveness.
 * 2) Cloud Firestore (/coListenSessions & /trackReactions) for real cross-device sync
 *    between signed-in users, with silent offline/permission fallback (0 console errors).
 */
class RealtimePresenceService {
  private tabId: string = `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  private broadcastChannel: BroadcastChannel | null = null;
  private listeners: Map<string, PresencePayload> = new Map();
  private subscribers: Set<(realUsers: LoungeUser[]) => void> = new Set();
  private coListenSubscribers: Set<(event: CoListenSyncEvent) => void> = new Set();
  private reactionSubscribers: Set<(event: ReactionBroadcastEvent) => void> = new Set();
  private broadcastIntervalId: ReturnType<typeof setInterval> | null = null;
  private pruneIntervalId: ReturnType<typeof setInterval> | null = null;
  private currentPayload: PresencePayload | null = null;
  private currentSongFilter: string = '';
  private currentUserId: string = '';

  // Cross-device Firestore sync state
  private cloudUid: string | null = null;
  private activeCloudCoListenPairId: string | null = null;
  private cloudCoListenUnsub: (() => void) | null = null;
  private lastCloudCoListenSig: string = '';

  private activeCloudReactionTrackKey: string | null = null;
  private cloudReactionsUnsub: (() => void) | null = null;
  private seenCloudReactionIds: Set<string> = new Set();
  private cloudReactionsSubscribedAtMs: number = 0;

  constructor() {
    this.initBroadcastChannel();
    this.startPruneCycle();
  }

  private initBroadcastChannel() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
        this.broadcastChannel.onmessage = (event) => {
          if (!event.data) return;
          if (event.data.type === 'presence_heartbeat') {
            this.handleIncomingPresence(event.data.payload);
          } else if (event.data.type === 'co_listen_event' && event.data.payload) {
            const syncEvent = event.data.payload as CoListenSyncEvent;
            if (syncEvent.senderTabId === this.tabId) return;
            this.dispatchCoListenEvent(syncEvent);
          } else if (event.data.type === 'reaction_event' && event.data.payload) {
            const rxEvent = event.data.payload as ReactionBroadcastEvent;
            if (rxEvent.senderTabId === this.tabId) return;
            this.dispatchReactionEvent(rxEvent);
          }
        };
      } catch (e) {
        console.warn('BroadcastChannel not supported or blocked:', e);
      }
    }
  }

  private dispatchCoListenEvent(syncEvent: CoListenSyncEvent) {
    this.coListenSubscribers.forEach((cb) => {
      try {
        cb(syncEvent);
      } catch {
        // ignore subscriber errors
      }
    });
  }

  private dispatchReactionEvent(rxEvent: ReactionBroadcastEvent) {
    this.reactionSubscribers.forEach((cb) => {
      try {
        cb(rxEvent);
      } catch {
        // ignore subscriber errors
      }
    });
  }

  public setCloudContext(uid: string | null) {
    const nextUid = sanitizeCloudId(uid) || null;
    if (nextUid === this.cloudUid) return;
    this.cloudUid = nextUid;
    if (!nextUid) {
      this.disconnectCloudCoListen();
      this.disconnectCloudTrackReactions();
    }
  }

  private disconnectCloudCoListen() {
    if (this.cloudCoListenUnsub) {
      try {
        this.cloudCoListenUnsub();
      } catch {
        // ignore
      }
      this.cloudCoListenUnsub = null;
    }
    this.activeCloudCoListenPairId = null;
    this.lastCloudCoListenSig = '';
  }

  private disconnectCloudTrackReactions() {
    if (this.cloudReactionsUnsub) {
      try {
        this.cloudReactionsUnsub();
      } catch {
        // ignore
      }
      this.cloudReactionsUnsub = null;
    }
    this.activeCloudReactionTrackKey = null;
    this.seenCloudReactionIds.clear();
  }

  /**
   * Connects cross-device Firestore listener for an active Co-Listen partner session.
   * Silently no-ops if signed out, offline, or rules are not yet deployed.
   */
  public connectCloudCoListen(partnerUid: string | null) {
    const pairId = buildCoListenPairId(this.cloudUid, partnerUid);
    if (!pairId) {
      this.disconnectCloudCoListen();
      return;
    }
    if (pairId === this.activeCloudCoListenPairId && this.cloudCoListenUnsub) {
      return;
    }

    this.disconnectCloudCoListen();
    this.activeCloudCoListenPairId = pairId;
    const subscribedAtMs = Date.now();

    try {
      const ref = doc(db, 'coListenSessions', pairId);
      this.cloudCoListenUnsub = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          if (!d) return;
          const senderTabId = String(d.senderTabId || '');
          if (!senderTabId || senderTabId === this.tabId) return;

          const eventType = String(d.eventType || '') as CoListenEventType;
          if (!VALID_COLISTEN_TYPES.has(eventType)) return;

          const updatedMs = tsToMs(d.updatedAt);
          // Skip stale leftover session states older than 20s prior to joining
          if (updatedMs < subscribedAtMs - 20000) return;

          const sig = `${updatedMs}:${eventType}:${senderTabId}:${Math.floor(Number(d.second) || 0)}`;
          if (sig === this.lastCloudCoListenSig) return;
          this.lastCloudCoListenSig = sig;

          let reconstructedSong: Song | undefined;
          if (typeof d.songTitle === 'string' && d.songTitle.trim()) {
            const title = d.songTitle.trim();
            const artist = typeof d.songArtist === 'string' ? d.songArtist.trim() : 'Sanatçı';
            reconstructedSong = {
              id: typeof d.songId === 'string' && d.songId ? d.songId : `colisten-${updatedMs}`,
              title,
              artist,
              album: '',
              genre: 'Alternatif',
              rawMediaTitle: `${artist} - ${title}`,
              coverUrl: typeof d.songCoverUrl === 'string' ? d.songCoverUrl : undefined,
              coverGradient:
                typeof d.songCoverGradient === 'string' && d.songCoverGradient
                  ? d.songCoverGradient
                  : 'from-zinc-800 to-zinc-950',
              durationSeconds: Math.max(1, Math.floor(Number(d.songDuration) || 220)),
              audioUrl: typeof d.songAudioUrl === 'string' ? d.songAudioUrl : undefined,
              youtubeVideoId: typeof d.songYoutubeId === 'string' ? d.songYoutubeId : undefined,
              bpm: 118,
              keyNote: 'Am',
              catalogNumber: 'COLISTEN',
              releaseYear: 2026,
              soundType: 'indie',
              timelineMarkers: [],
              lyrics: [],
            };
          }

          this.dispatchCoListenEvent({
            type: eventType,
            sessionId: `colisten_${pairId}`,
            senderTabId,
            senderId: String(d.senderUid || ''),
            partnerId: partnerUid || '',
            song: reconstructedSong,
            second: Math.max(0, Math.floor(Number(d.second) || 0)),
            isPlaying: Boolean(d.isPlaying),
            timestamp: updatedMs,
          });
        },
        () => {
          // Silent fallback to BroadcastChannel on offline/permission-denied
        }
      );
    } catch {
      // ignore
    }
  }

  /**
   * Connects cross-device Firestore listener for live reactions on the current canonical track.
   */
  public connectCloudTrackReactions(
    song: Pick<Song, 'id' | 'artist' | 'title'> | null | undefined
  ) {
    if (!this.cloudUid || !song) {
      this.disconnectCloudTrackReactions();
      return;
    }
    const trackKey = getSongCanonicalKey(song);
    if (!trackKey || trackKey === 'track::unknown') {
      this.disconnectCloudTrackReactions();
      return;
    }
    if (trackKey === this.activeCloudReactionTrackKey && this.cloudReactionsUnsub) {
      return;
    }

    this.disconnectCloudTrackReactions();
    this.activeCloudReactionTrackKey = trackKey;
    this.cloudReactionsSubscribedAtMs = Date.now();
    let isFirstSnapshot = true;

    try {
      const q = query(
        collection(db, 'trackReactions'),
        where('trackKey', '==', trackKey),
        limit(25)
      );
      this.cloudReactionsUnsub = onSnapshot(
        q,
        (snapshot) => {
          snapshot.forEach((snap) => {
            if (this.seenCloudReactionIds.has(snap.id)) return;
            this.seenCloudReactionIds.add(snap.id);
            if (isFirstSnapshot) return;

            const d = snap.data();
            if (!d) return;
            const senderTabId = String(d.senderTabId || '');
            if (senderTabId === this.tabId) return;

            const emoji = String(d.emoji || '') as ReactionEmoji;
            if (!VALID_REACTION_EMOJIS.has(emoji)) return;

            const createdMs = tsToMs(d.createdAt);
            if (createdMs < this.cloudReactionsSubscribedAtMs - 10000) return;

            this.dispatchReactionEvent({
              id: snap.id,
              songId: String(d.songId || song.id),
              trackKey,
              emoji,
              second: Math.max(0, Math.floor(Number(d.second) || 0)),
              senderName: clampStr(String(d.senderName || ''), 60, 'Dinleyici'),
              senderTabId,
              timestamp: createdMs,
            });
          });
          isFirstSnapshot = false;
        },
        () => {
          // Silent fallback to BroadcastChannel on offline/permission-denied
        }
      );
    } catch {
      // ignore
    }
  }

  private handleIncomingPresence(payload: PresencePayload) {
    if (!payload || !payload.userId || payload.userId === this.currentUserId) return;
    this.listeners.set(payload.userId, {
      ...payload,
      lastSeen: payload.lastSeen || Date.now(),
      isRealUser: true,
    });
    this.notifySubscribers();
  }

  private startPruneCycle() {
    if (typeof window === 'undefined') return;
    this.pruneIntervalId = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, user] of this.listeners.entries()) {
        if (now - user.lastSeen > PRESENCE_TTL_MS) {
          this.listeners.delete(id);
          changed = true;
        }
      }
      if (changed) {
        this.notifySubscribers();
      }
    }, 5000);
  }

  public updateLocalUserPresence(payload: {
    userId: string;
    name: string;
    avatarUrl?: string;
    avatarGradient: string;
    avatarSeed: string;
    city: string;
    currentSong: Song;
    currentSecond: number;
    trustScore: number;
    statusBubble?: string;
    statusNote?: string;
  }) {
    this.currentUserId = payload.userId;
    this.currentSongFilter = payload.currentSong.id;

    this.currentPayload = {
      userId: payload.userId,
      name: payload.name,
      avatarUrl: payload.avatarUrl,
      avatarGradient: payload.avatarGradient,
      avatarSeed: payload.avatarSeed,
      city: payload.city,
      currentSongId: payload.currentSong.id,
      currentSongTitle: payload.currentSong.title,
      currentSecond: payload.currentSecond,
      trustScore: payload.trustScore || 99,
      statusBubble: payload.statusBubble || payload.statusNote,
      statusNote: payload.statusNote || payload.statusBubble,
      lastSeen: Date.now(),
      isRealUser: true,
    };

    this.broadcastPulse();
  }

  public broadcastPulse() {
    if (!this.currentPayload) return;
    this.currentPayload.lastSeen = Date.now();

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'presence_heartbeat',
          payload: this.currentPayload,
        });
      } catch {
        // ignore channel closed errors
      }
    }
  }

  public startHeartbeatCycle() {
    if (this.broadcastIntervalId) return;
    this.broadcastIntervalId = setInterval(() => {
      this.broadcastPulse();
    }, 10000);
  }

  public stopHeartbeatCycle() {
    if (this.broadcastIntervalId) {
      clearInterval(this.broadcastIntervalId);
      this.broadcastIntervalId = null;
    }
  }

  public subscribeToRealListeners(
    songId: string,
    callback: (realUsers: LoungeUser[]) => void
  ): () => void {
    this.currentSongFilter = songId;
    this.subscribers.add(callback);
    callback(this.getActiveRealUsers(songId));

    return () => {
      this.subscribers.delete(callback);
    };
  }

  public getActiveRealUsers(songId?: string): LoungeUser[] {
    const filterId = songId || this.currentSongFilter;
    const now = Date.now();
    const result: LoungeUser[] = [];

    for (const user of this.listeners.values()) {
      if (user.userId === this.currentUserId) continue;
      if (now - user.lastSeen > PRESENCE_TTL_MS) continue;

      if (filterId && user.currentSongId && user.currentSongId !== filterId) {
        continue;
      }

      result.push({
        id: `tab_${user.userId}`,
        name: user.name,
        age: 23,
        city: user.city || 'İstanbul, Kadıköy',
        avatarSeed: user.avatarSeed || user.name.slice(0, 2).toUpperCase(),
        avatarGradient: user.avatarGradient || 'from-emerald-500 to-teal-700',
        avatarUrl: user.avatarUrl,
        platform: 'youtube_music',
        currentSecond: user.currentSecond,
        statusBubble: user.statusBubble || 'Canlı frekansta dinliyor',
        topArtists: [user.currentSongTitle],
        bio: 'Gerçek zamanlı Lisphere dinleyicisi.',
        trustScore: Math.max(90, user.trustScore || 99),
        lastHeartbeatAgoSeconds: Math.floor((now - user.lastSeen) / 1000),
        isOnline: true,
        distanceKm: 0.8,
        friendStatus: 'none',
        compatibilityScore: 98,
        isRealUser: true,
      });
    }

    return result;
  }

  public broadcastCoListenEvent(
    event: Omit<CoListenSyncEvent, 'senderTabId' | 'timestamp'>
  ) {
    const payload: CoListenSyncEvent = {
      ...event,
      senderTabId: this.tabId,
      timestamp: Date.now(),
    };

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'co_listen_event',
          payload,
        });
      } catch {
        // ignore channel closed errors
      }
    }

    // Cross-device Firestore sync for authenticated participants
    const pairId = buildCoListenPairId(this.cloudUid, event.partnerId);
    if (pairId && this.cloudUid) {
      const [uidA, uidB] = pairId.split('_');
      const cloudDoc: Record<string, unknown> = {
        uidA,
        uidB,
        eventType: event.type,
        senderUid: this.cloudUid,
        senderTabId: this.tabId.slice(0, 80),
        second: Math.min(7200, Math.max(0, Math.floor(Number(event.second) || 0))),
        isPlaying: Boolean(event.isPlaying),
        updatedAt: serverTimestamp(),
      };
      if (event.song) {
        cloudDoc.songId = clampStr(event.song.id, 128, 'track');
        cloudDoc.songTitle = clampStr(event.song.title, 140, 'Şarkı');
        cloudDoc.songArtist = clampStr(event.song.artist, 140, 'Sanatçı');
        cloudDoc.songCoverGradient = clampStr(
          event.song.coverGradient,
          120,
          'from-zinc-800 to-zinc-950'
        );
        cloudDoc.songDuration = Math.min(
          7200,
          Math.max(0, Math.floor(Number(event.song.durationSeconds) || 220))
        );
        const coverUrl = clampCoverOrAudioUrl(event.song.coverUrl, 500);
        if (coverUrl) cloudDoc.songCoverUrl = coverUrl;
        const audioUrl = clampCoverOrAudioUrl(event.song.audioUrl, 500);
        if (audioUrl) cloudDoc.songAudioUrl = audioUrl;
        const ytId = clampStr(event.song.youtubeVideoId, 32);
        if (ytId) cloudDoc.songYoutubeId = ytId;
      }

      void setDoc(doc(db, 'coListenSessions', pairId), cloudDoc).catch(() => {
        // Silent fallback when rules aren't deployed or offline
      });
    }
  }

  public subscribeToCoListenEvents(
    callback: (event: CoListenSyncEvent) => void
  ): () => void {
    this.coListenSubscribers.add(callback);
    return () => {
      this.coListenSubscribers.delete(callback);
    };
  }

  public broadcastReaction(
    event: Omit<ReactionBroadcastEvent, 'id' | 'senderTabId' | 'timestamp'>
  ) {
    const id = `rx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const payload: ReactionBroadcastEvent = {
      ...event,
      id,
      senderTabId: this.tabId,
      timestamp: Date.now(),
    };

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'reaction_event',
          payload,
        });
      } catch {
        // ignore channel closed errors
      }
    }

    // Cross-device Firestore track reaction broadcast for authenticated users
    const trackKey = clampStr(event.trackKey || this.activeCloudReactionTrackKey, 160);
    if (this.cloudUid && trackKey && VALID_REACTION_EMOJIS.has(event.emoji)) {
      this.seenCloudReactionIds.add(id);
      void setDoc(doc(db, 'trackReactions', id), {
        trackKey,
        songId: clampStr(event.songId, 128, 'track'),
        emoji: event.emoji,
        second: Math.min(7200, Math.max(0, Math.floor(Number(event.second) || 0))),
        senderUid: this.cloudUid,
        senderName: clampStr(event.senderName, 60, 'Dinleyici'),
        senderTabId: this.tabId.slice(0, 80),
        createdAt: serverTimestamp(),
      }).catch(() => {
        // Silent fallback when rules aren't deployed or offline
      });
    }
  }

  public subscribeReactions(
    callback: (event: ReactionBroadcastEvent) => void
  ): () => void {
    this.reactionSubscribers.add(callback);
    return () => {
      this.reactionSubscribers.delete(callback);
    };
  }

  private notifySubscribers() {
    const active = this.getActiveRealUsers(this.currentSongFilter);
    this.subscribers.forEach((cb) => {
      try {
        cb(active);
      } catch {
        // ignore listener callback errors
      }
    });
  }

  public destroy() {
    this.stopHeartbeatCycle();
    this.disconnectCloudCoListen();
    this.disconnectCloudTrackReactions();
    if (this.pruneIntervalId) clearInterval(this.pruneIntervalId);
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // ignore
      }
    }
  }
}

export const realtimePresence = new RealtimePresenceService();
