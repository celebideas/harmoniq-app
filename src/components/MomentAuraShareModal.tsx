import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  Share2,
  Check,
  Sparkles,
  Headphones,
  Loader2,
  Music,
} from 'lucide-react';
import { Song } from '../types';
import { triggerHaptic } from '../services/themeService';
import { localizeGenreLabel } from '../services/listeningHistoryService';
import { LisphereLogo } from './LisphereLogo';

export interface MomentShareData {
  song: Song;
  second: number;
  quote?: string;
  moodLabel?: string;
  isDailyDrop?: boolean;
  authorName: string;
  authorHandle?: string;
}

export interface AuraShareData {
  userName: string;
  userHandle?: string;
  auraTitle: string;
  auraDesc: string;
  topGenres: string[];
  topArtists: string[];
  weeklyMinutes: number;
  momentsCount: number;
}

interface Props {
  isOpen: boolean;
  mode: 'moment' | 'aura';
  momentData?: MomentShareData;
  auraData?: AuraShareData;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

const formatTimeShort = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

function readActiveTonalColors(): { primaryRgb: string; secondaryRgb: string } {
  if (typeof window === 'undefined') {
    return {
      primaryRgb: '210, 210, 224',
      secondaryRgb: '150, 150, 170',
    };
  }
  const style = getComputedStyle(document.documentElement);
  const primaryRgb = style.getPropertyValue('--m3-tonal-primary-rgb').trim() || '210, 210, 224';
  const secondaryRgb = style.getPropertyValue('--m3-tonal-secondary-rgb').trim() || '150, 150, 170';
  return { primaryRgb, secondaryRgb };
}

function generateWaveformHeights(seedText: string, count: number): number[] {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const heights: number[] = [];
  for (let i = 0; i < count; i += 1) {
    seed ^= i * 2654435761;
    seed = Math.imul(seed, 1597334677);
    const norm = ((seed >>> 0) % 1000) / 1000;
    const envelope = Math.sin((i / (count - 1)) * Math.PI) * 0.45 + 0.55;
    heights.push(Math.max(0.22, Math.min(1, (0.28 + norm * 0.72) * envelope)));
  }
  return heights;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }
  return lines;
}

async function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function renderStoryCardToBlob(params: {
  mode: 'moment' | 'aura';
  momentData?: MomentShareData;
  auraData?: AuraShareData;
  captionOverride: string;
}): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const { primaryRgb, secondaryRgb } = readActiveTonalColors();

  // 1. Deep Obsidian Base
  ctx.fillStyle = '#08080A';
  ctx.fillRect(0, 0, 1080, 1920);

  // 2. Dynamic Album Cover Atmospheric Pools
  const gradA = ctx.createRadialGradient(340, 420, 40, 340, 420, 820);
  gradA.addColorStop(0, `rgba(${primaryRgb}, 0.30)`);
  gradA.addColorStop(0.5, `rgba(${primaryRgb}, 0.10)`);
  gradA.addColorStop(1, 'rgba(8, 8, 10, 0)');
  ctx.fillStyle = gradA;
  ctx.fillRect(0, 0, 1080, 1920);

  const gradB = ctx.createRadialGradient(800, 1380, 40, 800, 1380, 760);
  gradB.addColorStop(0, `rgba(${secondaryRgb}, 0.22)`);
  gradB.addColorStop(0.55, `rgba(${secondaryRgb}, 0.05)`);
  gradB.addColorStop(1, 'rgba(8, 8, 10, 0)');
  ctx.fillStyle = gradB;
  ctx.fillRect(0, 0, 1080, 1920);

  // 3. Outer Obsidian Framing Card
  drawRoundedRect(ctx, 72, 112, 936, 1696, 68);
  ctx.fillStyle = 'rgba(17, 17, 21, 0.78)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.stroke();

  // 4. Top Brand Header
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('LISPHERE', 136, 206);

  ctx.fillStyle = '#9898A3';
  ctx.font = '500 26px "JetBrains Mono", ui-monospace, monospace';
  const badgeLabel =
    params.mode === 'moment'
      ? params.momentData?.isDailyDrop
        ? 'BUGÜNÜN SANİYESİ'
        : 'SANİYE İZİ'
      : 'HAFTALIK MÜZİKAL AURA';
  ctx.fillText(badgeLabel, 136, 250);

  if (params.mode === 'moment' && params.momentData) {
    const { song, second, moodLabel, authorName } = params.momentData;
    const duration = Math.max(1, song.durationSeconds || 210);
    const ratio = Math.min(1, Math.max(0, second / duration));

    // Cover Art Frame (580x580)
    const coverX = 250;
    const coverY = 320;
    const coverSize = 580;
    const img = await loadImageSafe(song.coverUrl);

    ctx.save();
    drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 56);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, coverX, coverY, coverSize, coverSize);
    } else {
      const cGrad = ctx.createLinearGradient(coverX, coverY, coverX + coverSize, coverY + coverSize);
      cGrad.addColorStop(0, `rgba(${primaryRgb}, 0.42)`);
      cGrad.addColorStop(1, '#111115');
      ctx.fillStyle = cGrad;
      ctx.fillRect(coverX, coverY, coverSize, coverSize);
    }
    ctx.restore();

    drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 56);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Track Title & Artist
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px "Plus Jakarta Sans", system-ui, sans-serif';
    const titleLines = wrapCanvasText(ctx, song.title, 800, 2);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, 136, 1004 + i * 68);
    });

    const artistY = 1004 + titleLines.length * 68 + 8;
    ctx.fillStyle = '#9898A3';
    ctx.font = '500 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(song.artist, 136, artistY);

    // Obsidian Studio 36-Bar Waveform Scrubber with Pinned Moment Marker
    const waveY = artistY + 92;
    const waveStartX = 136;
    const waveWidth = 808;
    const barCount = 36;
    const gap = 10;
    const barWidth = (waveWidth - gap * (barCount - 1)) / barCount;
    const maxBarHeight = 64;
    const bars = generateWaveformHeights(`${song.id}-${song.title}`, barCount);

    bars.forEach((hNorm, i) => {
      const bx = waveStartX + i * (barWidth + gap);
      const bh = Math.max(12, Math.round(hNorm * maxBarHeight));
      const by = waveY - bh / 2;
      const barRatio = (i + 0.5) / barCount;
      drawRoundedRect(ctx, bx, by, barWidth, bh, barWidth / 2);
      ctx.fillStyle = barRatio <= ratio ? '#FFFFFF' : 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
    });

    // Crisp Vertical Playhead Marker
    const activeEndX = waveStartX + waveWidth * ratio;
    drawRoundedRect(ctx, activeEndX - 4, waveY - 38, 8, 76, 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Timestamp Pill (Monochrome White + JetBrains Mono) + Mood Tag
    const pillY = waveY + 52;
    drawRoundedRect(ctx, 136, pillY, 174, 56, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.fillStyle = '#08080A';
    ctx.font = '700 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(formatTimeShort(second), 178, pillY + 39);

    if (moodLabel) {
      drawRoundedRect(ctx, 326, pillY, 176, 56, 28);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(moodLabel, 368, pillY + 38);
    }

    // Moment Quote Card
    const quoteText = params.captionOverride.trim() || 'Bu saniye her şeyin durduğu yer.';
    const quoteBoxY = pillY + 88;
    drawRoundedRect(ctx, 136, quoteBoxY, 808, 250, 36);
    ctx.fillStyle = 'rgba(8, 8, 10, 0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 500 38px "Plus Jakarta Sans", system-ui, sans-serif';
    const quoteLines = wrapCanvasText(ctx, `“${quoteText}”`, 728, 3);
    quoteLines.forEach((line, i) => {
      ctx.fillText(line, 176, quoteBoxY + 84 + i * 54);
    });

    ctx.fillStyle = '#9898A3';
    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`— ${authorName}`, 176, quoteBoxY + 216);
  } else if (params.auraData) {
    const aura = params.auraData;

    // Aura Headline
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(aura.userName, 136, 390);
    if (aura.userHandle) {
      ctx.fillStyle = '#9898A3';
      ctx.font = '500 26px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(aura.userHandle, 136, 434);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 74px "Plus Jakarta Sans", system-ui, sans-serif';
    const titleLines = wrapCanvasText(ctx, aura.auraTitle, 808, 3);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, 136, 580 + i * 86);
    });

    const descStart = 580 + titleLines.length * 86 + 24;
    ctx.fillStyle = '#D4D4DC';
    ctx.font = '400 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const descLines = wrapCanvasText(ctx, aura.auraDesc, 808, 3);
    descLines.forEach((line, i) => {
      ctx.fillText(line, 136, descStart + i * 48);
    });

    // Stats Grid
    const statsY = 1020;
    const stats = [
      { label: 'Haftalık Dinleme', value: `${aura.weeklyMinutes} dk` },
      { label: 'Bırakılan İzler', value: `${aura.momentsCount} anı` },
    ];
    stats.forEach((st, idx) => {
      const bx = 136 + idx * 416;
      drawRoundedRect(ctx, bx, statsY, 392, 180, 36);
      ctx.fillStyle = 'rgba(8, 8, 10, 0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#9898A3';
      ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(st.label, bx + 36, statsY + 62);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 52px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(st.value, bx + 36, statsY + 136);
    });

    // Top Artists / Genres Box
    const listY = 1244;
    drawRoundedRect(ctx, 136, listY, 808, 360, 40);
    ctx.fillStyle = 'rgba(8, 8, 10, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#9898A3';
    ctx.font = '600 24px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('ÖNE ÇIKAN FREKANSLAR', 176, listY + 64);

    const highlights = (
      aura.topArtists.length > 0
        ? aura.topArtists
        : aura.topGenres.map((g) => localizeGenreLabel(g) || g)
    ).slice(0, 4);
    (highlights.length > 0 ? highlights : ['Alternatif', 'Türkçe Rock', 'Gece Akışı']).forEach(
      (item, idx) => {
        ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.45)';
        ctx.font = '600 32px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(`0${idx + 1}`, 176, listY + 132 + idx * 60);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item, 244, listY + 132 + idx * 60);
      }
    );
  }

  // 5. Footer Watermark
  ctx.fillStyle = '#9898A3';
  ctx.font = '500 26px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('lisphere.app · Şarkıların saniyelerinde buluş', 136, 1742);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
    } catch {
      resolve(null);
    }
  });
}

export const MomentAuraShareModal: React.FC<Props> = ({
  isOpen,
  mode,
  momentData,
  auraData,
  onClose,
  onShowToast,
}) => {
  const [caption, setCaption] = useState(momentData?.quote || '');
  const [isExporting, setIsExporting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setCaption(momentData?.quote || '');
      setCopiedLink(false);
    }
  }, [isOpen, momentData?.quote, momentData?.song?.id, momentData?.second]);

  const progressPct = useMemo(() => {
    if (!momentData) return 45;
    const dur = Math.max(1, momentData.song.durationSeconds || 210);
    return Math.min(96, Math.max(6, (momentData.second / dur) * 100));
  }, [momentData]);

  const previewWaveform = useMemo(() => {
    const seed = momentData
      ? `${momentData.song.id}-${momentData.song.title}`
      : 'lisphere-moment-preview';
    return generateWaveformHeights(seed, 28);
  }, [momentData?.song?.id, momentData?.song?.title]);

  if (!isOpen) return null;

  const handleDownloadPng = async () => {
    triggerHaptic(18);
    setIsExporting(true);
    try {
      const blob = await renderStoryCardToBlob({
        mode,
        momentData,
        auraData,
        captionOverride: caption,
      });
      if (!blob) {
        onShowToast?.('Görsel oluşturulamadı, tekrar deneyin.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = mode === 'moment' ? 'lisphere-saniye-karti.png' : 'lisphere-aura-karti.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      onShowToast?.('9:16 Story kartı PNG olarak indirildi.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareNative = async () => {
    triggerHaptic(16);
    const shareText =
      mode === 'moment' && momentData
        ? `${momentData.song.artist} — ${momentData.song.title} (${formatTimeShort(
            momentData.second
          )}): "${caption.trim() || 'Bu saniyeyi dinle'}" · Lisphere`
        : `${auraData?.auraTitle || 'Müzikal Auram'} · Lisphere`;

    const shareUrl = (() => {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lisphere.app';
      if (mode === 'moment' && momentData) {
        const params = new URLSearchParams();
        params.set('track', momentData.song.title);
        if (momentData.song.artist) params.set('artist', momentData.song.artist);
        if (momentData.song.id) params.set('song', momentData.song.id);
        params.set('t', String(Math.max(0, Math.floor(momentData.second))));
        const cleanCaption = caption.replace(/\s+/g, ' ').trim().slice(0, 140);
        if (cleanCaption) params.set('note', cleanCaption);
        return `${origin}/?${params.toString()}`;
      }
      return origin;
    })();

    setIsExporting(true);
    try {
      const blob = await renderStoryCardToBlob({
        mode,
        momentData,
        auraData,
        captionOverride: caption,
      });
      const file =
        blob && typeof File !== 'undefined'
          ? new File(
              [blob],
              mode === 'moment' ? 'lisphere-saniye.png' : 'lisphere-aura.png',
              { type: 'image/png' }
            )
          : null;

      if (
        typeof navigator !== 'undefined' &&
        navigator.share &&
        file &&
        navigator.canShare?.({ files: [file] })
      ) {
        await navigator.share({
          title: 'Lisphere',
          text: `${shareText}\n${shareUrl}`,
          files: [file],
        });
        onShowToast?.('Kart paylaşıldı.');
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'Lisphere',
          text: shareText,
          url: shareUrl,
        });
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        setCopiedLink(true);
        onShowToast?.('Paylaşım bağlantısı kopyalandı.');
        window.setTimeout(() => setCopiedLink(false), 2400);
      }
    } catch {
      // User dismissed native share sheet
    } finally {
      setIsExporting(false);
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'moment' ? 'Saniye Kartı Paylaş' : 'Müzikal Aura Kartı'}
      onClick={onClose}
      className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl animate-backdrop-enter overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl ls-vinyl-glass rounded-[28px] p-5 sm:p-6 shadow-2xl flex flex-col md:flex-row items-center gap-6 animate-modal-enter max-h-[92dvh] overflow-y-auto no-scrollbar"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#9898A3] hover:text-[#FFFFFF] flex items-center justify-center transition cursor-pointer z-20"
          aria-label="Kapat"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left: Live 9:16 Obsidian Studio Story Card Preview */}
        <div
          className="shrink-0 w-full max-w-[260px] sm:max-w-[285px] aspect-[9/16] rounded-[28px] overflow-hidden relative border border-white/[0.10] p-5 flex flex-col justify-between text-[#FFFFFF] select-none shadow-2xl bg-[#08080A]"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 85% 65% at 32% 20%, rgba(var(--m3-tonal-primary-rgb, 210, 210, 224), 0.26) 0%, transparent 72%), radial-gradient(ellipse 75% 58% at 75% 78%, rgba(var(--m3-tonal-secondary-rgb, 150, 150, 170), 0.18) 0%, transparent 74%)',
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-4 flex items-center justify-center text-[#FFFFFF]">
                <LisphereLogo className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-extrabold tracking-wider text-[#FFFFFF]">
                LISPHERE
              </span>
            </div>
            <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#9898A3]">
              {mode === 'moment'
                ? momentData?.isDailyDrop
                  ? 'Bugünün Saniyesi'
                  : 'Saniye İzi'
                : 'Müzikal Aura'}
            </span>
          </div>

          {mode === 'moment' && momentData ? (
            <div className="space-y-3 my-auto py-2">
              <div className="w-40 h-40 mx-auto rounded-[20px] overflow-hidden ring-1 ring-white/15 shadow-xl bg-[#111115]">
                {momentData.song.coverUrl ? (
                  <img
                    src={momentData.song.coverUrl}
                    alt={momentData.song.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-tr ${momentData.song.coverGradient} flex items-center justify-center`}
                  >
                    <Music className="w-10 h-10 text-white/70" />
                  </div>
                )}
              </div>

              <div className="text-center space-y-0.5">
                <div className="m3-display-title text-base text-[#FFFFFF] line-clamp-1">
                  {momentData.song.title}
                </div>
                <div className="text-xs text-[#9898A3] truncate">{momentData.song.artist}</div>
              </div>

              {/* Mini Studio Waveform Scrubber */}
              <div className="space-y-2 px-1">
                <div className="flex items-center justify-between gap-[2px] h-5">
                  {previewWaveform.map((hNorm, i) => {
                    const barPct = ((i + 0.5) / previewWaveform.length) * 100;
                    const played = barPct <= progressPct;
                    return (
                      <span
                        key={i}
                        className={`flex-1 rounded-full ${
                          played ? 'bg-white' : 'bg-white/20'
                        }`}
                        style={{ height: `${Math.round(hNorm * 100)}%` }}
                      />
                    );
                  })}
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums bg-white text-[#08080A]">
                    {formatTimeShort(momentData.second)}
                  </span>
                  {momentData.moodLabel && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.08] text-[#FFFFFF]">
                      {momentData.moodLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#08080A]/65 border border-white/[0.07] space-y-1">
                <p className="text-xs italic text-[#FFFFFF]/90 leading-relaxed line-clamp-3">
                  “{caption.trim() || 'Bu saniye her şeyin durduğu yer.'}”
                </p>
                <div className="text-[10px] text-[#9898A3] font-medium">
                  — {momentData.authorName}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 my-auto py-2">
              <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/[0.05]">
                <div className="m3-tonal-cta w-9 h-9 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0">
                  {(auraData?.userName || 'LS').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FFFFFF] truncate">
                    {auraData?.userName || 'Dinleyici'}
                  </div>
                  <div className="text-[11px] font-mono text-[#9898A3] truncate">
                    {auraData?.userHandle || '@lisphere'}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.08] text-white/90 text-[10px] font-semibold">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Haftalık Kimlik</span>
                </span>
                <h3 className="m3-display-title text-xl text-[#FFFFFF] leading-snug">
                  {auraData?.auraTitle || 'Gece Frekansı'}
                </h3>
                <p className="text-[11px] text-[#9898A3] leading-relaxed line-clamp-3">
                  {auraData?.auraDesc || 'Şarkıların en vurucu saniyelerinde iz bırakan dinleyici.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-2xl bg-[#08080A]/60 border border-white/[0.07]">
                  <div className="text-[10px] text-[#9898A3]">Dinleme</div>
                  <div className="text-sm font-mono font-bold tabular-nums text-[#FFFFFF]">
                    {auraData?.weeklyMinutes ?? 0} dk
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#08080A]/60 border border-white/[0.07]">
                  <div className="text-[10px] text-[#9898A3]">Saniye İzi</div>
                  <div className="text-sm font-mono font-bold tabular-nums text-[#FFFFFF]">
                    {auraData?.momentsCount ?? 0} anı
                  </div>
                </div>
              </div>

              {auraData && (auraData.topArtists.length > 0 || auraData.topGenres.length > 0) && (
                <div className="p-3 rounded-2xl bg-[#08080A]/55 border border-white/[0.07] space-y-1">
                  <div className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#9898A3]">
                    Öne Çıkanlar
                  </div>
                  {(auraData.topArtists.length > 0 ? auraData.topArtists : auraData.topGenres)
                    .slice(0, 3)
                    .map((item, idx) => (
                      <div key={idx} className="text-xs font-semibold text-[#FFFFFF] truncate">
                        <span className="font-mono text-white/45 mr-1.5 tabular-nums">
                          0{idx + 1}
                        </span>
                        {item}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between text-[10px] font-mono text-[#9898A3] pt-2 border-t border-white/[0.08]">
            <span className="inline-flex items-center gap-1">
              <Headphones className="w-3 h-3 text-white/80" />
              <span>lisphere.app</span>
            </span>
            <span>9:16 Story</span>
          </div>
        </div>

        {/* Right: Controls & Caption Editor */}
        <div className="flex-1 w-full space-y-4">
          <div className="space-y-1">
            <h2 className="m3-display-title text-lg text-[#FFFFFF]">
              {mode === 'moment' ? 'Saniye Kartını Paylaş' : 'Müzikal Aura Kartın'}
            </h2>
            <p className="text-xs text-[#9898A3] leading-relaxed">
              Instagram Hikaye, WhatsApp Durum veya arkadaşlarına tek dokunuşla göndermek için
              şarkının canlı renk tonuyla hazırlanır.
            </p>
          </div>

          {mode === 'moment' && (
            <div className="space-y-1.5">
              <label
                htmlFor="moment-card-caption"
                className="text-xs font-semibold text-[#FFFFFF]"
              >
                Karttaki Notun
              </label>
              <textarea
                id="moment-card-caption"
                rows={3}
                maxLength={140}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Bu saniyede ne hissettin?"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] focus:bg-white/[0.08] border border-transparent focus:border-white/25 text-xs text-[#FFFFFF] placeholder-[#9898A3]/70 focus:outline-none resize-none transition"
              />
              <div className="text-[11px] font-mono text-[#9898A3] text-right tabular-nums">
                {caption.length}/140
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadPng}
              className="m3-tonal-cta w-full min-h-[46px] px-4 py-2.5 rounded-full text-xs font-bold flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] cursor-pointer disabled:opacity-60"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" strokeWidth={2} />
              )}
              <span>PNG İndir (1080×1920 Story)</span>
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={handleShareNative}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#FFFFFF] flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer disabled:opacity-60"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Bağlantı Kopyalandı</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" strokeWidth={1.85} />
                  <span>Paylaş veya Bağlantıyı Kopyala</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
