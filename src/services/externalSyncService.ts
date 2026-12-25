import { Song } from '../types';
import { soundEngine } from './soundEngine';

export type ExternalPlaybackSource =
  | 'spotify_api'
  | 'chrome_extension'
  | 'mobile_native'
  | 'android_bridge';

export type ExternalSyncSource = ExternalPlaybackSource;

export type AudioOutputMode = 'external' | 'lisphere';

export type ExternalControlAction = 'play' | 'pause' | 'seek' | 'mute' | 'unmute';

export interface ExternalPlaybackState {
  source: ExternalPlaybackSource;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  videoId?: string;
  durationSec: number;
  currentSecond: number;
  isPlaying: boolean;
  updatedAt: number;
}

export interface ExternalSyncChannelStatus {
  spotifyConnected: boolean;
  spotifyDisplayName?: string;
  spotifyLastSyncAt: number | null;
  chromeExtensionConnected: boolean;
  chromeExtensionLastPingAt: number | null;
  mobileBridgeAvailable: boolean;
  mobileBridgeLive: boolean;
  mobileBridgeLastSyncAt: number | null;
  // Backward-compatible aliases
  androidBridgeAvailable: boolean;
  androidBridgeLive: boolean;
  androidBridgeLastSyncAt: number | null;
  activeSource: ExternalPlaybackSource | null;
  externalPlaybackActive: boolean;
  audioOutputMode: AudioOutputMode;
}

export interface ExternalPlaybackSnapshot {
  active: boolean;
  state: ExternalPlaybackState | null;
  audioOutputMode: AudioOutputMode;
  channels: ExternalSyncChannelStatus;
}

interface NativeBridgeApi {
  onPlaybackUpdate: (state: Partial<ExternalPlaybackState>) => void;
  setExternalMuted?: (muted: boolean) => void;
  controlPlayback?: (action: 'play' | 'pause' | 'seek', time?: number) => void;
}

interface AndroidBridgeApi {
  controlPlayback?: (action: string, timeSec: number) => void;
  setExternalMuted?: (muted: boolean) => void;
  hasMediaAccess?: () => boolean;
  openMediaAccessSettings?: () => void;
}

declare global {
  interface Window {
    LisphereNative?: NativeBridgeApi;
    webkit?: {
      messageHandlers?: {
        lisphere?: {
          postMessage: (message: unknown) => void;
        };
      };
    };
    LisphereAndroid?: AndroidBridgeApi;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

const EXTENSION_ACTIVE_TTL_MS = 180_000; // 3 minutes freshness after ping/playback
const MOBILE_ACTIVE_TTL_MS = 180_000;
const LOCAL_CONTROL_GRACE_MS = 500;
const SEEK_THROTTLE_MS = 150;

let lastLocalControlAt = 0;

function sanitizeText(val: unknown, maxLen = 180): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeVideoId(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^[a-zA-Z0-9_-]{11}$/.test(trimmed) ? trimmed : undefined;
}

function sanitizeImageUrl(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  try {
    const parsed = new URL(val.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return undefined;
}

function sanitizePositiveNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

function normalizeSource(source: ExternalPlaybackSource): ExternalPlaybackSource {
  return source === 'android_bridge' ? 'mobile_native' : source;
}

function normalizeTrackSignature(source: ExternalPlaybackSource, title: string, artist: string): string {
  return `${normalizeSource(source)}::${title.toLowerCase().trim()}::${artist.toLowerCase().trim()}`;
}

function isSameTrack(a: ExternalPlaybackState, b: ExternalPlaybackState): boolean {
  if (a.videoId && b.videoId) {
    return a.videoId === b.videoId;
  }
  return (
    a.title.toLowerCase().trim() === b.title.toLowerCase().trim() &&
    a.artist.toLowerCase().trim() === b.artist.toLowerCase().trim()
  );
}

function slugifyId(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function getExternalSourceLabel(source: ExternalPlaybackSource | null): string {
  switch (source) {
    case 'spotify_api':
      return "Spotify'dan Canlı Senkron";
    case 'chrome_extension':
      return "YouTube'dan Canlı Senkron (Eklenti)";
    case 'mobile_native':
    case 'android_bridge':
      return 'Cihazdan Canlı Senkron';
    default:
      return '';
  }
}

export function getExternalSourceShortName(source: ExternalPlaybackSource | null): string {
  switch (source) {
    case 'spotify_api':
      return 'Spotify';
    case 'chrome_extension':
      return 'YouTube Music';
    case 'mobile_native':
    case 'android_bridge':
      return 'Cihaz';
    default:
      return 'Dış Oynatıcı';
  }
}

export function externalStateToSong(
  state: ExternalPlaybackState,
  existingSong?: Song | null
): Song {
  const normalizedSrc = normalizeSource(state.source);
  const cleanTitle = state.title || 'Bilinmeyen Parça';
  const cleanArtist = state.artist || 'Bilinmeyen Sanatçı';
  const sameAsExisting =
    existingSong &&
    existingSong.title.toLowerCase().trim() === cleanTitle.toLowerCase().trim() &&
    existingSong.artist.toLowerCase().trim() === cleanArtist.toLowerCase().trim();

  const stableSlug = slugifyId(`${cleanArtist}-${cleanTitle}`) || 'external-track';
  const durationSeconds =
    state.durationSec > 5
      ? state.durationSec
      : sameAsExisting && existingSong?.durationSeconds
      ? existingSong.durationSeconds
      : 210;

  const sourceGradient =
    normalizedSrc === 'spotify_api'
      ? 'from-emerald-900 to-neutral-950'
      : normalizedSrc === 'chrome_extension'
      ? 'from-rose-900 to-neutral-950'
      : 'from-indigo-900 to-neutral-950';

  const sourceGenre =
    normalizedSrc === 'spotify_api'
      ? 'Spotify Canlı Senkron'
      : normalizedSrc === 'chrome_extension'
      ? 'YouTube Canlı Senkron'
      : 'Cihazdan Canlı Senkron';

  return {
    id: sameAsExisting && existingSong ? existingSong.id : `ext-${normalizedSrc}-${stableSlug}`,
    title: cleanTitle,
    artist: cleanArtist,
    album: state.album || (sameAsExisting ? existingSong?.album : undefined) || 'Canlı Senkron',
    genre: sameAsExisting && existingSong?.genre ? existingSong.genre : sourceGenre,
    rawMediaTitle: `${cleanArtist} - ${cleanTitle}`,
    coverGradient: sameAsExisting && existingSong?.coverGradient ? existingSong.coverGradient : sourceGradient,
    coverUrl: state.coverUrl || (sameAsExisting ? existingSong?.coverUrl : undefined),
    durationSeconds,
    bpm: sameAsExisting && existingSong?.bpm ? existingSong.bpm : 116,
    keyNote: sameAsExisting && existingSong?.keyNote ? existingSong.keyNote : 'A',
    catalogNumber: `EXT-${normalizedSrc.toUpperCase()}`,
    releaseYear: new Date().getFullYear(),
    soundType: sameAsExisting && existingSong?.soundType ? existingSong.soundType : 'rock',
    audioUrl: sameAsExisting ? existingSong?.audioUrl : undefined,
    youtubeVideoId: state.videoId || (sameAsExisting ? existingSong?.youtubeVideoId : undefined),
    timelineMarkers:
      sameAsExisting && existingSong?.timelineMarkers?.length
        ? existingSong.timelineMarkers
        : [
            { second: Math.min(15, Math.floor(durationSeconds * 0.1)), label: 'Giriş', emoji: '⚡' },
            { second: Math.min(60, Math.floor(durationSeconds * 0.35)), label: 'Nakarat', emoji: '🔥' },
            { second: Math.min(120, Math.floor(durationSeconds * 0.65)), label: 'Vokal', emoji: '✨' },
          ],
  };
}

class ExternalSyncService {
  private externalPlaybackActive = false;
  private audioOutputMode: AudioOutputMode = 'external';
  private currentState: ExternalPlaybackState | null = null;
  private suppressedTrackSignature: string | null = null;

  private spotifyConnected = false;
  private spotifyDisplayName: string | undefined = undefined;
  private spotifyLastSyncAt: number | null = null;

  private chromeExtensionConnected = false;
  private chromeExtensionLastPingAt: number | null = null;

  private mobileBridgeLive = false;
  private mobileBridgeLastSyncAt: number | null = null;

  private lastSeekDispatchedAt = 0;
  private pendingSeekTime: number | null = null;
  private pendingSeekTimer: ReturnType<typeof setTimeout> | null = null;

  private stateSubscribers = new Set<(snapshot: ExternalPlaybackSnapshot) => void>();
  private initialized = false;
  private lastNotifiedSignature = '';

  constructor() {
    this.initBridges();
  }

  private detectMobileNativeEnvironment(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const cap = window.Capacitor;
      if (cap?.isNativePlatform?.()) {
        return true;
      }
      if (window.LisphereAndroid) {
        return true;
      }
      if (window.webkit?.messageHandlers?.lisphere) {
        return true;
      }
      const ua = navigator.userAgent || '';
      if (/; wv\)/i.test(ua) && /Android/i.test(ua)) {
        return true;
      }
    } catch {
      // ignore detection error
    }
    return false;
  }

  private postToNativeBridges(message: { type: string; action: 'mute' | 'unmute'; muted: boolean }): void {
    if (typeof window === 'undefined') return;
    // Android (Kotlin / Capacitor) bridge
    try {
      window.LisphereNative?.setExternalMuted?.(message.muted);
    } catch {
      // ignore native bridge errors
    }
    try {
      window.LisphereAndroid?.setExternalMuted?.(message.muted);
    } catch {
      // ignore Android JavascriptInterface errors
    }
    // iOS (Swift WKWebView) bridge
    try {
      window.webkit?.messageHandlers?.lisphere?.postMessage(message);
    } catch {
      // ignore WKWebView errors
    }
  }

  private sendExternalMuteCommand(muted: boolean): void {
    if (typeof window === 'undefined') return;
    const action: 'mute' | 'unmute' = muted ? 'mute' : 'unmute';
    try {
      window.postMessage(
        {
          type: 'LISPHERE_CONTROL_EXTERNAL',
          action,
        },
        window.location.origin
      );
    } catch {
      // ignore postMessage errors
    }

    this.postToNativeBridges({
      type: 'LISPHERE_CONTROL_EXTERNAL',
      action,
      muted,
    });
  }

  private dispatchPlaybackControl(action: 'play' | 'pause' | 'seek', time?: number): void {
    if (typeof window === 'undefined') return;
    const targetOrigin = window.location.origin;

    const extMsg: { type: 'LISPHERE_CONTROL_EXTERNAL'; action: 'play' | 'pause' | 'seek'; time?: number } =
      action === 'seek'
        ? { type: 'LISPHERE_CONTROL_EXTERNAL', action: 'seek', time }
        : { type: 'LISPHERE_CONTROL_EXTERNAL', action };

    try {
      window.postMessage(extMsg, targetOrigin);
    } catch {
      // ignore postMessage errors
    }

    try {
      if (action === 'seek') {
        window.LisphereNative?.controlPlayback?.('seek', time);
      } else {
        window.LisphereNative?.controlPlayback?.(action);
      }
    } catch {
      // ignore Android/Capacitor bridge errors
    }

    try {
      window.LisphereAndroid?.controlPlayback?.(action, time ?? 0);
    } catch {
      // ignore Android JavascriptInterface errors
    }

    try {
      const iosPayload =
        action === 'seek'
          ? { type: 'control', action: 'seek', time }
          : { type: 'control', action };
      window.webkit?.messageHandlers?.lisphere?.postMessage(iosPayload);
    } catch {
      // ignore iOS WKWebView errors
    }
  }

  public sendExternalPlay(): void {
    lastLocalControlAt = Date.now();
    if (this.currentState) {
      this.currentState = {
        ...this.currentState,
        isPlaying: true,
        updatedAt: lastLocalControlAt,
      };
    }
    this.dispatchPlaybackControl('play');
  }

  public sendExternalPause(): void {
    lastLocalControlAt = Date.now();
    if (this.currentState) {
      this.currentState = {
        ...this.currentState,
        isPlaying: false,
        updatedAt: lastLocalControlAt,
      };
    }
    this.dispatchPlaybackControl('pause');
  }

  public sendExternalSeek(seconds: number): void {
    const safeTime = Math.max(0, Number(seconds) || 0);
    const now = Date.now();
    lastLocalControlAt = now;

    if (this.currentState) {
      const clampedSec = Math.min(
        Math.max(1, this.currentState.durationSec || Math.ceil(safeTime) || 210),
        Math.floor(safeTime)
      );
      this.currentState = {
        ...this.currentState,
        currentSecond: clampedSec,
        updatedAt: now,
      };
    }

    const elapsed = now - this.lastSeekDispatchedAt;
    if (elapsed >= SEEK_THROTTLE_MS) {
      if (this.pendingSeekTimer) {
        clearTimeout(this.pendingSeekTimer);
        this.pendingSeekTimer = null;
      }
      this.pendingSeekTime = null;
      this.lastSeekDispatchedAt = now;
      this.dispatchPlaybackControl('seek', safeTime);
      return;
    }

    // Throttle while guaranteeing the final target second is always sent
    this.pendingSeekTime = safeTime;
    if (!this.pendingSeekTimer) {
      const waitMs = Math.max(10, SEEK_THROTTLE_MS - elapsed);
      this.pendingSeekTimer = setTimeout(() => {
        this.pendingSeekTimer = null;
        if (this.pendingSeekTime !== null) {
          const finalTime = this.pendingSeekTime;
          this.pendingSeekTime = null;
          this.lastSeekDispatchedAt = Date.now();
          lastLocalControlAt = this.lastSeekDispatchedAt;
          this.dispatchPlaybackControl('seek', finalTime);
        }
      }, waitMs);
    }
  }

  private initBridges() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    // 1. Register Global Cross-Platform Mobile Native Bridge (iOS Swift WKWebView + Android Kotlin/Capacitor)
    const existingSetExternalMuted = window.LisphereNative?.setExternalMuted;
    const existingControlPlayback = window.LisphereNative?.controlPlayback;
    window.LisphereNative = {
      ...(window.LisphereNative || {}),
      setExternalMuted:
        existingSetExternalMuted ||
        ((muted: boolean) => {
          try {
            window.webkit?.messageHandlers?.lisphere?.postMessage({
              type: 'LISPHERE_CONTROL_EXTERNAL',
              action: muted ? 'mute' : 'unmute',
              muted: Boolean(muted),
            });
          } catch {
            // ignore WKWebView errors
          }
        }),
      controlPlayback:
        existingControlPlayback ||
        ((action: 'play' | 'pause' | 'seek', time?: number) => {
          try {
            window.webkit?.messageHandlers?.lisphere?.postMessage(
              action === 'seek'
                ? { type: 'control', action: 'seek', time }
                : { type: 'control', action }
            );
          } catch {
            // ignore WKWebView errors
          }
        }),
      onPlaybackUpdate: (rawState: Partial<ExternalPlaybackState>) => {
        if (!rawState || typeof rawState !== 'object') return;
        const title = sanitizeText(rawState.title);
        if (!title) return;
        const artist = sanitizeText(rawState.artist) || 'Bilinmeyen Sanatçı';
        this.pushExternalState({
          source: 'mobile_native',
          title,
          artist,
          album: sanitizeText(rawState.album) || undefined,
          coverUrl: sanitizeImageUrl(rawState.coverUrl),
          videoId: sanitizeVideoId(rawState.videoId),
          durationSec: sanitizePositiveNumber(rawState.durationSec, 210),
          currentSecond: sanitizePositiveNumber(rawState.currentSecond, 0),
          isPlaying: Boolean(rawState.isPlaying),
          updatedAt: sanitizePositiveNumber(rawState.updatedAt, Date.now()) || Date.now(),
        });
      },
    };

    // Announce readiness to iOS WKWebView host if present
    try {
      window.webkit?.messageHandlers?.lisphere?.postMessage({
        type: 'LISPHERE_WEB_BRIDGE_READY',
        version: '1.1.0',
      });
    } catch {
      // ignore outside iOS WKWebView
    }

    // 2. Listen for Chrome Extension window.postMessage broadcasts
    window.addEventListener('message', (event: MessageEvent) => {
      // Extension content scripts execute in the same window context
      if (event.source !== window) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'LISPHERE_EXT_PING' || data.type === 'LISTENHUB_EXT_PING') {
        this.markChromeExtensionConnected();
        return;
      }

      if (
        data.type === 'LISPHERE_EXT_PLAYBACK' ||
        data.type === 'LISTENHUB_EXT_PLAYBACK' ||
        data.type === 'YT_PLAYBACK_UPDATE'
      ) {
        const payload = (data.payload && typeof data.payload === 'object' ? data.payload : data) as Record<
          string,
          unknown
        >;
        const wasConnected = this.chromeExtensionConnected;
        this.markChromeExtensionConnected(false);

        const title = sanitizeText(payload.title);
        if (!title) {
          if (!wasConnected) {
            this.notify();
          }
          return;
        }
        const artist = sanitizeText(payload.artist) || 'YouTube Music';
        this.pushExternalState({
          source: 'chrome_extension',
          title,
          artist,
          album: sanitizeText(payload.album) || undefined,
          coverUrl: sanitizeImageUrl(payload.coverUrl),
          videoId: sanitizeVideoId(payload.videoId),
          durationSec: sanitizePositiveNumber(payload.durationSec, 210),
          currentSecond: sanitizePositiveNumber(payload.currentSecond, 0),
          isPlaying: Boolean(payload.isPlaying),
          updatedAt: sanitizePositiveNumber(payload.updatedAt, Date.now()) || Date.now(),
        });
      }
    });
  }

  public markChromeExtensionConnected(shouldNotify = true): void {
    const changed = !this.chromeExtensionConnected;
    this.chromeExtensionConnected = true;
    this.chromeExtensionLastPingAt = Date.now();
    if (shouldNotify && changed) {
      this.notify();
    }
  }

  public setSpotifyConnectionStatus(connected: boolean, displayName?: string): void {
    this.spotifyConnected = connected;
    this.spotifyDisplayName = connected ? displayName : undefined;
    if (!connected && this.currentState?.source === 'spotify_api') {
      this.externalPlaybackActive = false;
      this.audioOutputMode = 'external';
      this.currentState = null;
      this.suppressedTrackSignature = null;
    }
    this.notify();
  }

  /**
   * Central ingestion point for Spotify API, Chrome Extension, and iOS/Android Mobile Native Bridge.
   * Default mode is 'external' (internal soundEngine paused).
   * When user switches to 'lisphere' mode ("Buradan Dinle"), Lisphere plays the track while the external player stays muted & synced.
   */
  public pushExternalState(rawState: ExternalPlaybackState): void {
    const title = sanitizeText(rawState.title);
    if (!title) return;
    const normalizedSrc = normalizeSource(rawState.source);
    const artist = sanitizeText(rawState.artist) || 'Bilinmeyen Sanatçı';
    const durationSec = sanitizePositiveNumber(rawState.durationSec, 210) || 210;
    const currentSecond = Math.min(durationSec, sanitizePositiveNumber(rawState.currentSecond, 0));
    const now = Date.now();

    const sanitized: ExternalPlaybackState = {
      source: normalizedSrc,
      title,
      artist,
      album: sanitizeText(rawState.album) || undefined,
      coverUrl: sanitizeImageUrl(rawState.coverUrl),
      videoId: sanitizeVideoId(rawState.videoId),
      durationSec,
      currentSecond,
      isPlaying: Boolean(rawState.isPlaying),
      updatedAt: sanitizePositiveNumber(rawState.updatedAt, now) || now,
    };

    // Update source connectivity timestamps
    let connectivityFlipped = false;
    if (sanitized.source === 'spotify_api') {
      connectivityFlipped = !this.spotifyConnected;
      this.spotifyConnected = true;
      this.spotifyLastSyncAt = now;
    } else if (sanitized.source === 'chrome_extension') {
      connectivityFlipped = !this.chromeExtensionConnected;
      this.chromeExtensionConnected = true;
      this.chromeExtensionLastPingAt = now;
    } else if (sanitized.source === 'mobile_native') {
      connectivityFlipped = !this.mobileBridgeLive;
      this.mobileBridgeLive = true;
      this.mobileBridgeLastSyncAt = now;
    }

    // Lisphere-side Echo Protection:
    // Within 500ms after a local Play/Pause/Seek command, ignore stale polling packets for the SAME song.
    // If the external player switched to a DIFFERENT song, accept it immediately!
    if (
      this.currentState &&
      now - lastLocalControlAt < LOCAL_CONTROL_GRACE_MS &&
      isSameTrack(this.currentState, sanitized)
    ) {
      return;
    }

    const incomingSig = normalizeTrackSignature(sanitized.source, sanitized.title, sanitized.artist);

    // If user manually took over Lisphere with an unrelated song, don't hijack on repeated polls of the same external song
    if (this.suppressedTrackSignature) {
      if (this.suppressedTrackSignature === incomingSig) {
        if (connectivityFlipped) this.notify();
        return;
      }
      if (!sanitized.isPlaying) {
        if (connectivityFlipped) this.notify();
        return;
      }
      this.suppressedTrackSignature = null;
    }

    // Ignore idle/paused initial poll if we weren't already tracking this source
    if (!this.externalPlaybackActive && !sanitized.isPlaying) {
      if (connectivityFlipped) this.notify();
      return;
    }

    const prevSig = this.currentState
      ? normalizeTrackSignature(this.currentState.source, this.currentState.title, this.currentState.artist)
      : null;

    if (!this.externalPlaybackActive) {
      // Fresh external session starts in 'external' output mode by default
      this.audioOutputMode = 'external';
    }

    if (this.audioOutputMode === 'external') {
      // DOUBLE-AUDIO CONFLICT LOCK: keep Lisphere internal engine paused in external mode
      if (soundEngine.getIsPlaying()) {
        soundEngine.pause();
      }
    } else if (this.audioOutputMode === 'lisphere' && prevSig && prevSig !== incomingSig) {
      // Keep external player silently muted when it advances to the next track
      this.sendExternalMuteCommand(true);
    }

    this.externalPlaybackActive = true;
    this.currentState = sanitized;
    this.notify();
  }

  /**
   * Spotify Connect style: Pull audio output into Lisphere's own soundEngine while muting the external player.
   */
  public pullAudioToLisphere(): ExternalPlaybackState | null {
    if (!this.externalPlaybackActive || !this.currentState) return null;
    this.audioOutputMode = 'lisphere';
    this.sendExternalMuteCommand(true);
    this.notify();
    return this.currentState;
  }

  /**
   * Spotify Connect style: Hand audio output back to the external player (pauses Lisphere + unmutes external player).
   */
  public releaseAudioToExternal(): void {
    if (soundEngine.getIsPlaying()) {
      soundEngine.pause();
    }
    this.audioOutputMode = 'external';
    this.sendExternalMuteCommand(false);
    this.notify();
  }

  /**
   * Called when external source reports nothing is playing (e.g., Spotify 204 No Content).
   */
  public notifyExternalIdle(source: ExternalPlaybackSource): void {
    const normalizedSrc = normalizeSource(source);
    if (normalizedSrc === 'spotify_api') {
      this.spotifyLastSyncAt = Date.now();
    }
    if (this.currentState && normalizeSource(this.currentState.source) === normalizedSrc && this.externalPlaybackActive) {
      this.currentState = {
        ...this.currentState,
        isPlaying: false,
        updatedAt: Date.now(),
      };
      this.notify();
    }
  }

  /**
   * Cleanly detaches external follow mode when the user manually chooses another song inside Lisphere.
   */
  public releaseExternalControl(): void {
    if (!this.externalPlaybackActive && !this.currentState) return;
    if (this.currentState) {
      this.suppressedTrackSignature = normalizeTrackSignature(
        this.currentState.source,
        this.currentState.title,
        this.currentState.artist
      );
    }
    this.externalPlaybackActive = false;
    this.audioOutputMode = 'external';
    this.currentState = null;
    this.notify();
  }

  public isExternalPlaybackActive(): boolean {
    return this.externalPlaybackActive;
  }

  public getAudioOutputMode(): AudioOutputMode {
    return this.audioOutputMode;
  }

  public getCurrentExternalState(): ExternalPlaybackState | null {
    return this.currentState;
  }

  public getChannelStatus(): ExternalSyncChannelStatus {
    const now = Date.now();
    const extFresh =
      this.chromeExtensionConnected &&
      this.chromeExtensionLastPingAt !== null &&
      now - this.chromeExtensionLastPingAt < EXTENSION_ACTIVE_TTL_MS;

    const mobileFresh =
      this.mobileBridgeLive &&
      this.mobileBridgeLastSyncAt !== null &&
      now - this.mobileBridgeLastSyncAt < MOBILE_ACTIVE_TTL_MS;

    const mobileAvailable = this.detectMobileNativeEnvironment() || mobileFresh;

    return {
      spotifyConnected: this.spotifyConnected,
      spotifyDisplayName: this.spotifyDisplayName,
      spotifyLastSyncAt: this.spotifyLastSyncAt,
      chromeExtensionConnected: extFresh || this.chromeExtensionConnected,
      chromeExtensionLastPingAt: this.chromeExtensionLastPingAt,
      mobileBridgeAvailable: mobileAvailable,
      mobileBridgeLive: mobileFresh,
      mobileBridgeLastSyncAt: this.mobileBridgeLastSyncAt,
      androidBridgeAvailable: mobileAvailable,
      androidBridgeLive: mobileFresh,
      androidBridgeLastSyncAt: this.mobileBridgeLastSyncAt,
      activeSource: this.externalPlaybackActive && this.currentState ? this.currentState.source : null,
      externalPlaybackActive: this.externalPlaybackActive,
      audioOutputMode: this.audioOutputMode,
    };
  }

  public getSnapshot(): ExternalPlaybackSnapshot {
    return {
      active: this.externalPlaybackActive,
      state: this.currentState,
      audioOutputMode: this.audioOutputMode,
      channels: this.getChannelStatus(),
    };
  }

  public subscribe(listener: (snapshot: ExternalPlaybackSnapshot) => void): () => void {
    this.stateSubscribers.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.stateSubscribers.delete(listener);
    };
  }

  private computeNotificationSignature(): string {
    const s = this.currentState;
    return [
      this.externalPlaybackActive ? '1' : '0',
      this.audioOutputMode,
      this.chromeExtensionConnected ? '1' : '0',
      this.spotifyConnected ? '1' : '0',
      this.spotifyDisplayName || '',
      this.mobileBridgeLive ? '1' : '0',
      s?.source || '',
      s?.title || '',
      s?.artist || '',
      s?.videoId || '',
      s?.coverUrl || '',
      s?.isPlaying ? '1' : '0',
      s ? String(Math.floor(s.currentSecond)) : '-1',
      s ? String(Math.floor(s.durationSec)) : '-1',
    ].join('|');
  }

  private notify(): void {
    const nextSignature = this.computeNotificationSignature();
    if (nextSignature === this.lastNotifiedSignature) {
      return;
    }
    this.lastNotifiedSignature = nextSignature;
    const snapshot = this.getSnapshot();
    this.stateSubscribers.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {
        // ignore subscriber errors
      }
    });
  }
}

export const externalSyncService = new ExternalSyncService();

export function sendExternalPlay(): void {
  externalSyncService.sendExternalPlay();
}

export function sendExternalPause(): void {
  externalSyncService.sendExternalPause();
}

export function sendExternalSeek(seconds: number): void {
  externalSyncService.sendExternalSeek(seconds);
}
