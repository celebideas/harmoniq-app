export interface ExtractedPalette {
  hex: string;
  rgb: [number, number, number];
  rgbString: string;
  onAccent: '#161B06' | '#ffffff';
  muted: string;
  glow: string;
  border: string;
  subtleBg: string;
  isExtracted?: boolean;
  tonalPrimary: string;
  tonalPrimaryRgb: string;
  onTonalPrimary: '#161B06';
  tonalSecondary: string;
  tonalSecondaryRgb: string;
  tonalContainer: string;
  onTonalContainer: string;
  tonalSurfaceTint: string;
}

// Mature Kinetic M3E signature palette (#D8EE78 Citrus-Gold on #121210 Warm Espresso)
export const DEFAULT_PALETTE: ExtractedPalette = {
  hex: '#D8EE78',
  rgb: [216, 238, 120],
  rgbString: '216, 238, 120',
  onAccent: '#161B06',
  muted: 'rgba(216, 238, 120, 0.14)',
  glow: 'rgba(216, 238, 120, 0.24)',
  border: 'rgba(216, 238, 120, 0.30)',
  subtleBg: 'rgba(216, 238, 120, 0.07)',
  isExtracted: false,
  tonalPrimary: '#D8EE78',
  tonalPrimaryRgb: '216, 238, 120',
  onTonalPrimary: '#161B06',
  tonalSecondary: '#A8C278',
  tonalSecondaryRgb: '168, 194, 120',
  tonalContainer: 'rgba(216, 238, 120, 0.14)',
  onTonalContainer: '#ECF7C8',
  tonalSurfaceTint: 'rgba(216, 238, 120, 0.08)',
};

// Curated non-purple M3E studio acoustic fallback tones used when an active track's artwork is missing or CORS-tainted
export const STUDIO_FALLBACK_SEEDS: ReadonlyArray<[number, number, number]> = [
  [216, 238, 120], // Signature Citrus-Gold (#D8EE78)
  [136, 212, 171], // Acoustic Sage Mint (#88D4AB)
  [136, 192, 208], // Horizon Sky Slate (#88C0D0)
  [238, 168, 146], // Warm Terracotta Peach (#EEA892)
  [235, 203, 139], // Warm Studio Amber (#EBCB8B)
];

// In-Memory LRU Cache for dynamic canvas color extraction (capped at 60 items)
const MAX_CACHE_SIZE = 60;
const paletteCache = new Map<string, ExtractedPalette>();

function setCachedPalette(key: string, palette: ExtractedPalette) {
  if (paletteCache.has(key)) {
    paletteCache.delete(key);
  } else if (paletteCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = paletteCache.keys().next().value;
    if (oldestKey) paletteCache.delete(oldestKey);
  }
  paletteCache.set(key, palette);
}

function getCachedPalette(key: string): ExtractedPalette | undefined {
  if (!paletteCache.has(key)) return undefined;
  const val = paletteCache.get(key)!;
  paletteCache.delete(key);
  paletteCache.set(key, val);
  return val;
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b))
    .toString(16)
    .slice(1)}`;
}

function calcRelativeLuminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

/**
 * Guard against harsh violet/purple-on-dark defaults by gently shifting saturated
 * hues in 268°..308° toward refined slate-blue or warm rose.
 */
function guardNonPurpleHue(h: number, s: number): [number, number] {
  if (h >= 268 && h <= 308 && s > 0.25) {
    const shiftedHue = h < 288 ? 222 : 344;
    return [shiftedHue, Math.min(s, 0.42)];
  }
  return [h, s];
}

/**
 * Softens raw extracted RGB into a refined, low-glare studio tone (never harsh neon).
 */
function softenToStudioTone(r: number, g: number, b: number): [number, number, number] {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const blend = 0.24;
  const sr = Math.round(r * (1 - blend) + lum * blend);
  const sg = Math.round(g * (1 - blend) + lum * blend);
  const sb = Math.round(b * (1 - blend) + lum * blend);
  return [
    Math.max(0, Math.min(255, sr)),
    Math.max(0, Math.min(255, sg)),
    Math.max(0, Math.min(255, sb)),
  ];
}

function buildTonalRoles(r: number, g: number, b: number): {
  tonalPrimary: string;
  tonalPrimaryRgb: string;
  onTonalPrimary: '#161B06';
  tonalSecondary: string;
  tonalSecondaryRgb: string;
  tonalContainer: string;
  onTonalContainer: string;
  tonalSurfaceTint: string;
} {
  const [rawH, rawS, rawL] = rgbToHsl(r, g, b);
  const [h, guardedS] = guardNonPurpleHue(rawH, rawS);
  // Olgun Kinetik M3E: luminous yet mature editorial chroma (never harsh neon)
  const primaryS = Math.max(0.32, Math.min(0.56, guardedS * 0.88));
  let primaryL = Math.max(0.71, Math.min(0.84, rawL < 0.71 ? 0.77 : rawL));
  let [pr, pg, pb] = hslToRgb(h, primaryS, primaryL);

  // Guarantee crisp WCAG AAA legibility for deep espresso-olive ink (#161B06) on tonalPrimary
  let guard = 0;
  while (calcRelativeLuminance(pr, pg, pb) < 0.54 && guard < 16) {
    primaryL = Math.min(0.89, primaryL + 0.025);
    [pr, pg, pb] = hslToRgb(h, primaryS, primaryL);
    guard += 1;
  }

  // Harmonious adjacent deeper companion hue for the 2.0s atmospheric ambient wash
  const rawCompanionH = (h + 26) % 360;
  const [compH, compS] = guardNonPurpleHue(rawCompanionH, Math.max(0.28, Math.min(0.46, primaryS * 0.85)));
  const [secR, secG, secB] = hslToRgb(compH, compS, 0.56);

  const [cr, cg, cb] = hslToRgb(h, Math.max(0.24, primaryS * 0.65), 0.93);

  return {
    tonalPrimary: rgbToHex(pr, pg, pb),
    tonalPrimaryRgb: `${pr}, ${pg}, ${pb}`,
    onTonalPrimary: '#161B06',
    tonalSecondary: rgbToHex(secR, secG, secB),
    tonalSecondaryRgb: `${secR}, ${secG}, ${secB}`,
    tonalContainer: `rgba(${pr}, ${pg}, ${pb}, 0.16)`,
    onTonalContainer: rgbToHex(cr, cg, cb),
    tonalSurfaceTint: `rgba(${pr}, ${pg}, ${pb}, 0.085)`,
  };
}

function buildPalette(r: number, g: number, b: number, isExtracted = true): ExtractedPalette {
  const [rawH, rawS, rawL] = rgbToHsl(r, g, b);
  const [safeH, safeS] = guardNonPurpleHue(rawH, rawS);
  const baseRgb = isExtracted ? hslToRgb(safeH, safeS, rawL) : [r, g, b];
  const [sr, sg, sb] = isExtracted
    ? softenToStudioTone(baseRgb[0], baseRgb[1], baseRgb[2])
    : [r, g, b];
  const hex = rgbToHex(sr, sg, sb);
  const rgbString = `${sr}, ${sg}, ${sb}`;
  const luminance = 0.299 * sr + 0.587 * sg + 0.114 * sb;
  const onAccent = luminance > 155 ? '#161B06' : '#ffffff';
  const tonal = isExtracted
    ? buildTonalRoles(sr, sg, sb)
    : {
        tonalPrimary: '#D8EE78',
        tonalPrimaryRgb: '216, 238, 120',
        onTonalPrimary: '#161B06' as const,
        tonalSecondary: '#A8C278',
        tonalSecondaryRgb: '168, 194, 120',
        tonalContainer: 'rgba(216, 238, 120, 0.15)',
        onTonalContainer: '#F2F8D8',
        tonalSurfaceTint: 'rgba(216, 238, 120, 0.08)',
      };

  return {
    hex,
    rgb: [sr, sg, sb],
    rgbString,
    onAccent,
    muted: `rgba(${rgbString}, 0.15)`,
    glow: `rgba(${rgbString}, 0.24)`,
    border: `rgba(${rgbString}, 0.32)`,
    subtleBg: `rgba(${rgbString}, 0.06)`,
    isExtracted,
    ...tonal,
  };
}

/**
 * Deterministically picks one of 5 curated non-purple studio acoustic tones for a seed.
 * Returns pure monochrome DEFAULT_PALETTE when seed is empty.
 */
export function getHarmonicPaletteFromSeed(seed: string): ExtractedPalette {
  const normalized = (seed || '').trim();
  if (!normalized) return DEFAULT_PALETTE;
  const idx = hashSeed(normalized) % STUDIO_FALLBACK_SEEDS.length;
  const [r, g, b] = STUDIO_FALLBACK_SEEDS[idx];
  return buildPalette(r, g, b, true);
}

/**
 * Extracts a calm, WCAG-safe studio tonal palette from an album cover image URL.
 * Uses center-weighted sampling (skipping top/bottom 14% letterbox bars).
 * If extraction fails (missing cover, timeout, CORS taint), returns a curated
 * non-purple studio acoustic fallback derived from `fallbackSeed`, or DEFAULT_PALETTE when empty.
 */
export async function extractPaletteFromImage(
  imageUrl?: string | null,
  fallbackSeed: string = ''
): Promise<ExtractedPalette> {
  const fallback = getHarmonicPaletteFromSeed(fallbackSeed);
  const cleanUrl = imageUrl?.trim();
  if (!cleanUrl) {
    return fallback;
  }

  const cacheKey = `${cleanUrl}::${fallbackSeed.trim()}`;
  const cached = getCachedPalette(cacheKey);
  if (cached) {
    return cached;
  }

  return new Promise<ExtractedPalette>((resolve) => {
    const timer = setTimeout(() => {
      setCachedPalette(cacheKey, fallback);
      resolve(fallback);
    }, 1200);

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setCachedPalette(cacheKey, fallback);
          resolve(fallback);
          return;
        }

        const width = 48;
        const height = 48;
        canvas.width = width;
        canvas.height = height;

        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height).data;

        // Skip top & bottom 14% rows to avoid YouTube 16:9 letterbox bars
        const minRow = Math.floor(height * 0.14);
        const maxRow = Math.ceil(height * 0.86);

        let bestScore = -1;
        let bestR = 245;
        let bestG = 245;
        let bestB = 247;

        for (let row = minRow; row < maxRow; row++) {
          for (let col = 0; col < width; col += 2) {
            const i = (row * width + col) * 4;
            const r = imageData[i];
            const g = imageData[i + 1];
            const b = imageData[i + 2];
            const a = imageData[i + 3];

            if (a < 128) continue;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const delta = max - min;
            const lightness = (max + min) / 2;

            if (lightness < 32 || lightness > 232) continue;

            const saturation = delta === 0 ? 0 : delta / (255 - Math.abs(2 * lightness - 255));
            if (saturation < 0.22) continue;

            const centerWeight =
              row >= height * 0.28 && row <= height * 0.72 && col >= width * 0.2 && col <= width * 0.8
                ? 1.15
                : 0.95;

            const score =
              (Math.min(saturation, 0.78) * 1.4 + (lightness > 64 && lightness < 192 ? 1 : 0.45)) *
              centerWeight;

            if (score > bestScore) {
              bestScore = score;
              bestR = r;
              bestG = g;
              bestB = b;
            }
          }
        }

        if (bestScore < 0) {
          setCachedPalette(cacheKey, fallback);
          resolve(fallback);
          return;
        }

        const palette = buildPalette(bestR, bestG, bestB, true);
        setCachedPalette(cacheKey, palette);
        resolve(palette);
      } catch {
        setCachedPalette(cacheKey, fallback);
        resolve(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      setCachedPalette(cacheKey, fallback);
      resolve(fallback);
    };

    img.src = cleanUrl;
  });
}

/**
 * Ensures the album-art progress color always meets legibility contrast on Obsidian Ink (#0B0B0D):
 * If relative luminance < 0.42, gently lift brightness until >= 0.52.
 */
export function getContrastSafeTrackColor(
  rgb: [number, number, number],
  _themeMode?: 'dark' | 'light'
): string {
  let [r, g, b] = rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))) as [
    number,
    number,
    number,
  ];
  let lum = calcRelativeLuminance(r, g, b);

  if (lum < 0.42) {
    let guard = 0;
    while (lum < 0.52 && guard < 24) {
      r = Math.round(r + (245 - r) * 0.2);
      g = Math.round(g + (245 - g) * 0.2);
      b = Math.round(b + (247 - b) * 0.2);
      lum = calcRelativeLuminance(r, g, b);
      guard += 1;
    }
  }

  return rgbToHex(r, g, b);
}

/**
 * Injects dynamic color theme CSS variables (including M3 Expressive tonal roles) into document root.
 */
export function applyThemeToDocument(
  palette: ExtractedPalette,
  _themeMode?: 'dark' | 'light'
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const dynamicTrackColor =
    palette.isExtracted === false
      ? '#D8EE78'
      : palette.tonalPrimary || getContrastSafeTrackColor(palette.rgb, 'dark');

  root.style.setProperty('--theme-accent', palette.hex);
  root.style.setProperty('--theme-accent-rgb', palette.rgbString);
  root.style.setProperty('--theme-accent-on', palette.onAccent);
  root.style.setProperty('--theme-accent-muted', palette.muted);
  root.style.setProperty('--theme-accent-glow', palette.glow);
  root.style.setProperty('--theme-accent-border', palette.border);
  root.style.setProperty('--theme-accent-subtle', palette.subtleBg);
  root.style.setProperty('--dynamic-track-color', dynamicTrackColor);
  root.style.setProperty(
    '--m3-tonal-primary',
    palette.isExtracted === false ? '#D8EE78' : palette.tonalPrimary
  );
  root.style.setProperty('--m3-tonal-primary-rgb', palette.tonalPrimaryRgb);
  root.style.setProperty('--m3-on-tonal-primary', palette.onTonalPrimary);
  root.style.setProperty('--m3-tonal-secondary', palette.tonalSecondary);
  root.style.setProperty('--m3-tonal-secondary-rgb', palette.tonalSecondaryRgb);
  root.style.setProperty('--m3-tonal-container', palette.tonalContainer);
  root.style.setProperty('--m3-on-tonal-container', palette.onTonalContainer);
  root.style.setProperty('--m3-tonal-surface-tint', palette.tonalSurfaceTint);
}
