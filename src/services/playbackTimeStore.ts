import { useSyncExternalStore } from 'react';

export interface PlaybackTimeSnapshot {
  currentTime: number;
  duration: number;
}

type Listener = () => void;

const listeners = new Set<Listener>();

let snapshot: PlaybackTimeSnapshot = {
  currentTime: 0,
  duration: 210,
};

function normalizeNumber(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function emitChange(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Listener errors should never break other subscribers
    }
  });
}

/**
 * Updates the shared playback clock.
 * Only notifies subscribers when currentTime shifts by at least 0.25s
 * (or resets to 0), or when duration changes.
 */
export function setPlaybackTime(time: number, duration?: number): void {
  const nextTime = normalizeNumber(time, snapshot.currentTime);
  const nextDuration =
    duration !== undefined && Number.isFinite(duration) && duration > 0
      ? duration
      : snapshot.duration;

  const clampedTime =
    nextDuration > 0 ? Math.min(nextTime, nextDuration) : nextTime;

  const timeChanged =
    Math.abs(clampedTime - snapshot.currentTime) >= 0.25 ||
    (clampedTime === 0 && snapshot.currentTime !== 0);
  const durationChanged = Math.abs(nextDuration - snapshot.duration) >= 0.5;

  if (!timeChanged && !durationChanged) {
    return;
  }

  snapshot = {
    currentTime: clampedTime,
    duration: nextDuration,
  };
  emitChange();
}

/**
 * Forces an immediate exact clock update (used on explicit seeks, track switches,
 * and initial hydration from storage).
 */
export function resetPlaybackTime(time = 0, duration?: number): void {
  const nextDuration =
    duration !== undefined && Number.isFinite(duration) && duration > 0
      ? duration
      : snapshot.duration;
  const rawTime = normalizeNumber(time, 0);
  const clampedTime =
    nextDuration > 0 ? Math.min(rawTime, nextDuration) : rawTime;

  if (
    snapshot.currentTime === clampedTime &&
    snapshot.duration === nextDuration
  ) {
    return;
  }

  snapshot = {
    currentTime: clampedTime,
    duration: nextDuration,
  };
  emitChange();
}

export function getPlaybackTime(): PlaybackTimeSnapshot {
  return snapshot;
}

export function subscribePlaybackTime(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePlaybackTime(): PlaybackTimeSnapshot {
  return useSyncExternalStore(
    subscribePlaybackTime,
    getPlaybackTime,
    getPlaybackTime
  );
}
