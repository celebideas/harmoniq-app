import React, { useState, useEffect, useRef } from 'react';
import { X, Zap } from 'lucide-react';
import { LoungeUser, Song } from '../types';
import { calculateSongCompatibilityWithUser } from '../services/tasteSyncService';
import { triggerHaptic } from '../services/themeService';

export interface HighCompatibilityMatch {
  user: LoungeUser;
  score: number;
  reason: string;
  songTitle: string;
  songArtist: string;
}

interface HighCompatibilityToastBannerProps {
  currentSong: Song | null;
  loungeUsers: LoungeUser[];
  isSuppressedByOverlay: boolean;
  onSelectUser: (user: LoungeUser) => void;
  onSendFrequency: (user: LoungeUser) => void;
}

export function HighCompatibilityToastBanner({
  currentSong,
  loungeUsers,
  isSuppressedByOverlay,
  onSelectUser,
  onSendFrequency,
}: HighCompatibilityToastBannerProps) {
  const [match, setMatch] = useState<HighCompatibilityMatch | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);

  const notifiedMatchKeysRef = useRef<Set<string>>(new Set());
  const appBootTimestampRef = useRef<number>(Date.now());
  const lastToastTimestampRef = useRef<number>(0);
  const sessionToastCountRef = useRef<number>(0);
  const toastHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastHideTimerRef.current) {
        clearTimeout(toastHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!currentSong || loungeUsers.length === 0) return;

    const now = Date.now();
    // 1) Never within first 20s after boot, 2) Min 3 min between toasts, 3) Max 2 per session
    if (now - appBootTimestampRef.current < 20000) return;
    if (lastToastTimestampRef.current > 0 && now - lastToastTimestampRef.current < 180000) return;
    if (sessionToastCountRef.current >= 2) return;

    const songKey = `${currentSong.id || currentSong.title}`;
    const highMatches = loungeUsers
      .map((u) => {
        const comp = calculateSongCompatibilityWithUser(currentSong, u);
        return {
          user: u,
          score: comp.score,
          reason: comp.reason,
          songTitle: currentSong.title,
          songArtist: currentSong.artist,
        };
      })
      .filter((m) => m.score >= 85 && !notifiedMatchKeysRef.current.has(`${songKey}-${m.user.id}`));

    if (highMatches.length === 0) return;

    highMatches.sort((a, b) => b.score - a.score);
    const topMatch = highMatches[0];

    const timer = setTimeout(() => {
      const showTime = Date.now();
      if (
        showTime - appBootTimestampRef.current < 20000 ||
        (lastToastTimestampRef.current > 0 && showTime - lastToastTimestampRef.current < 180000) ||
        sessionToastCountRef.current >= 2
      ) {
        return;
      }

      notifiedMatchKeysRef.current.add(`${songKey}-${topMatch.user.id}`);
      lastToastTimestampRef.current = showTime;
      sessionToastCountRef.current += 1;
      setMatch(topMatch);
      triggerHaptic(25);

      if (toastHideTimerRef.current) {
        clearTimeout(toastHideTimerRef.current);
      }
      toastHideTimerRef.current = setTimeout(() => {
        setMatch((prev) => (prev?.user.id === topMatch.user.id ? null : prev));
        toastHideTimerRef.current = null;
      }, 5000);
    }, 2000);

    return () => clearTimeout(timer);
  }, [currentSong?.id, currentSong?.title, currentSong?.artist, loungeUsers]);

  const dismissBanner = () => {
    lastToastTimestampRef.current = Date.now();
    if (toastHideTimerRef.current) {
      clearTimeout(toastHideTimerRef.current);
      toastHideTimerRef.current = null;
    }
    setMatch(null);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current !== null) {
      const deltaY = e.touches[0].clientY - touchStartYRef.current;
      if (deltaY < 0) {
        setDragOffsetY(deltaY);
      }
    }
  };

  const handleTouchEnd = () => {
    if (dragOffsetY < -25) {
      triggerHaptic(15);
      dismissBanner();
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  if (!match || isSuppressedByOverlay) {
    return null;
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: dragOffsetY ? `translateY(${dragOffsetY}px)` : undefined,
        transition: dragOffsetY ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)',
      }}
      className="fixed top-[64px] left-3 right-3 lg:top-auto lg:bottom-[100px] lg:left-auto lg:right-6 z-[130] max-w-md lg:w-[390px] mx-auto lg:mx-0 pointer-events-auto animate-in fade-in slide-in-from-top-3 lg:slide-in-from-bottom-3 duration-300"
    >
      <div className="relative rounded-2xl bg-white dark:bg-[#141418] text-[#111113] dark:text-[#F5F5F7] border border-[#E6E4DF] dark:border-white/10 shadow-2xl backdrop-blur-md p-3 sm:p-3.5 flex items-center justify-between gap-3 overflow-hidden">
        <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#16A34A]/15 dark:bg-[#22C55E]/15 overflow-hidden">
          <div
            className="h-full bg-[#16A34A] dark:bg-[#22C55E] origin-left"
            style={{
              animation: 'toastProgress 5s linear forwards',
            }}
          />
        </div>

        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            onClick={() => {
              triggerHaptic(15);
              onSelectUser(match.user);
              dismissBanner();
            }}
            className="relative cursor-pointer shrink-0 group/av"
            title="Profili Gör"
          >
            <div className="w-11 h-11 rounded-full overflow-hidden ring-[1.5px] ring-emerald-500/80 ring-offset-2 ring-offset-white dark:ring-offset-[#141418]">
              {match.user.avatarUrl ? (
                <img
                  src={match.user.avatarUrl}
                  alt={match.user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`avatar-circle w-full h-full bg-gradient-to-tr ${match.user.avatarGradient} flex items-center justify-center text-white font-bold text-xs`}
                >
                  {match.user.avatarSeed}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-[#111113] dark:text-[#F5F5F7] truncate">
                {match.user.name}
              </span>
              <span className="m3-aura-metric text-xs font-semibold px-2 py-0.5 rounded-full bg-[#16A34A]/12 dark:bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] border border-[#16A34A]/25 dark:border-[#22C55E]/30 flex items-center gap-1 shrink-0">
                <Zap className="w-2.5 h-2.5 fill-current" />
                <span>%{match.score} Uyum</span>
              </span>
            </div>
            <p className="text-xs text-[#63636B] dark:text-[#8E8E98] truncate mt-0.5">
              {match.reason}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(20);
              onSendFrequency(match.user);
              dismissBanner();
            }}
            className="studio-btn-primary px-2.5 py-1.5 rounded-xl bg-[#111113] dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-[#0B0B0D] font-bold text-xs transition active:scale-95 cursor-pointer shadow-sm flex items-center gap-1"
            title="Frekans Gönder / Sohbet Başlat"
          >
            <Zap className="w-3 h-3 fill-current" />
            <span className="hidden xs:inline">Frekans</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(15);
              onSelectUser(match.user);
              dismissBanner();
            }}
            className="px-2.5 py-1.5 rounded-xl bg-[#F1EFEA] hover:bg-[#E6E4DF] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#111113] dark:text-[#F5F5F7] font-medium text-xs transition active:scale-95 cursor-pointer border border-[#E2DFD9] dark:border-white/10"
          >
            Profil
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              dismissBanner();
            }}
            className="p-1 rounded-lg text-[#63636B] dark:text-[#8E8E98] hover:text-[#111113] dark:hover:text-white hover:bg-[#F1EFEA] dark:hover:bg-white/[0.06] transition cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
