import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

/**
 * Lisphere Brand Icon Generator (Yön 1 — Obsidian & Champagne Orbital Sound Sphere)
 * Zero-dependency 4x4 supersampled anti-aliased RGBA PNG + SVG generator for Web, PWA, iOS & Android.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = data.length;
  const chunk = Buffer.alloc(8 + len + 4);
  chunk.writeUInt32BE(len, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + len)), 8 + len);
  return chunk;
}

function encodePNG(width, height, rawData) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rawData, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Signed distance to a rounded vertical capsule centered at (cx, cy) with half-height hh and radius r
function sdVerticalCapsule(px, py, cx, cy, hh, r) {
  const dx = px - cx;
  const dy = Math.max(0, Math.abs(py - cy) - hh);
  return Math.hypot(dx, dy) - r;
}

// Signed distance to a circular arc of radius R, thickness halfW, excluding angular gap [gapStart, gapEnd]
function sdOpenRing(px, py, R, halfW, gapCenterRad, gapHalfAngleRad) {
  const dist = Math.hypot(px, py);
  const angle = Math.atan2(py, px);
  let delta = angle - gapCenterRad;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;

  if (Math.abs(delta) >= gapHalfAngleRad) {
    return Math.abs(dist - R) - halfW;
  }
  // Distance to the two rounded arc endcaps
  const a1 = gapCenterRad - gapHalfAngleRad;
  const a2 = gapCenterRad + gapHalfAngleRad;
  const d1 = Math.hypot(px - Math.cos(a1) * R, py - Math.sin(a1) * R) - halfW;
  const d2 = Math.hypot(px - Math.cos(a2) * R, py - Math.sin(a2) * R) - halfW;
  return Math.min(d1, d2);
}

function blendOver(dst, r, g, b, a) {
  const alpha = clamp01(a);
  const inv = 1 - alpha;
  dst[0] = r * alpha + dst[0] * inv;
  dst[1] = g * alpha + dst[1] * inv;
  dst[2] = b * alpha + dst[2] * inv;
}

/**
 * Sample Lisphere icon color in normalized coordinates [-1, 1] x [-1, 1].
 * `scale` shrinks the mark safely for maskable icons.
 */
function sampleIcon(nx, ny, scale = 1.0) {
  // Base warm obsidian canvas (#09090B)
  const col = [9, 9, 11];

  // Warm champagne studio spotlight from upper-right
  const lightDist = Math.hypot(nx - 0.18, ny + 0.24);
  const glow = Math.pow(clamp01(1 - lightDist / 1.45), 2.2);
  blendOver(col, 48, 41, 31, glow * 0.58);

  // Subtle bottom vignette for rich vinyl depth
  const edgeDist = Math.hypot(nx, ny);
  const vignette = smoothstep(0.65, 1.38, edgeDist);
  blendOver(col, 4, 4, 6, vignette * 0.6);

  // Transform into scaled mark space
  const x = nx / scale;
  const y = ny / scale;
  const r = Math.hypot(x, y);

  // Smoked obsidian vinyl disc body
  const discMask = 1 - smoothstep(0.755, 0.775, r);
  if (discMask > 0) {
    // Subtle dark slate-bronze gradient inside the sphere
    const innerGrad = clamp01(0.5 - y * 0.38 + x * 0.22);
    const dr = 14 + innerGrad * 14;
    const dg = 14 + innerGrad * 12;
    const db = 17 + innerGrad * 10;
    blendOver(col, dr, dg, db, discMask * 0.92);

    // Whisper-fine concentric vinyl grooves
    if (r > 0.24 && r < 0.72) {
      const grooveWave = Math.sin(r * 92.0);
      const grooveAlpha = smoothstep(0.72, 0.98, grooveWave) * 0.055 * discMask;
      blendOver(col, 243, 226, 196, grooveAlpha);
    }
  }

  // Outer fine champagne halo ring (subtle glass rim)
  const rimDist = Math.abs(r - 0.765) - 0.008;
  const rimAlpha = (1 - smoothstep(-0.006, 0.012, rimDist)) * 0.26;
  blendOver(col, 243, 226, 196, rimAlpha);

  // Soft warm ambient halo behind the acoustic bars
  const coreGlow = Math.pow(clamp01(1 - r / 0.55), 2.4);
  blendOver(col, 243, 226, 196, coreGlow * 0.14);

  // Primary Lisphere Open Orbital Sphere Ring (gap in upper-right at -45 deg for the resonance spark)
  const gapCenter = -Math.PI / 4;
  const orbitDist = sdOpenRing(x, y, 0.535, 0.036, gapCenter, 0.36);
  const orbitMask = 1 - smoothstep(-0.003, 0.003, orbitDist);

  // Orbital resonance spark dot in the upper-right opening
  const sparkX = Math.cos(gapCenter) * 0.535;
  const sparkY = Math.sin(gapCenter) * 0.535;
  const sparkDist = Math.hypot(x - sparkX, y - sparkY) - 0.056;
  const sparkMask = 1 - smoothstep(-0.003, 0.003, sparkDist);

  // Three sculpted acoustic waveform bars centered inside the sphere
  const barRadius = 0.044;
  const bar1 = sdVerticalCapsule(x, y, -0.205, 0, 0.105, barRadius);
  const bar2 = sdVerticalCapsule(x, y, 0.0, 0, 0.235, barRadius);
  const bar3 = sdVerticalCapsule(x, y, 0.205, 0, 0.08, barRadius);
  const barsDist = Math.min(bar1, bar2, bar3);
  const barsMask = 1 - smoothstep(-0.003, 0.003, barsDist);

  // Metallic champagne ivory → warm brushed gold gradient across the emblem
  const gradT = clamp01((x + y + 1.2) / 2.4);
  const goldR = 250 - gradT * 28; // #FAF0DC → #DEB985
  const goldG = 238 - gradT * 46;
  const goldB = 212 - gradT * 74;

  const emblemAlpha = Math.max(orbitMask, sparkMask, barsMask);
  if (emblemAlpha > 0) {
    blendOver(col, goldR, goldG, goldB, emblemAlpha);
  }

  return col;
}

function renderIconPNG(size, { maskable = false } = {}) {
  const rawData = Buffer.alloc((size * 4 + 1) * size);
  const scale = maskable ? 0.8 : 0.96;
  // 3x3 supersampling for fast, razor-smooth anti-aliasing at every resolution
  const ss = size <= 192 ? 4 : 3;
  const invSamples = 1 / (ss * ss);

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    rawData[rowOffset] = 0;

    for (let x = 0; x < size; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;

      for (let sy = 0; sy < ss; sy++) {
        const ny = ((y + (sy + 0.5) / ss) / size) * 2 - 1;
        for (let sx = 0; sx < ss; sx++) {
          const nx = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const c = sampleIcon(nx, ny, scale);
          sr += c[0];
          sg += c[1];
          sb += c[2];
        }
      }

      const pxOffset = rowOffset + 1 + x * 4;
      rawData[pxOffset] = Math.round(sr * invSamples);
      rawData[pxOffset + 1] = Math.round(sg * invSamples);
      rawData[pxOffset + 2] = Math.round(sb * invSamples);
      rawData[pxOffset + 3] = 255;
    }
  }

  return encodePNG(size, size, rawData);
}

const SVG_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="lsBg" cx="58%" cy="38%" r="72%">
      <stop offset="0%" stop-color="#221D16"/>
      <stop offset="55%" stop-color="#111013"/>
      <stop offset="100%" stop-color="#09090B"/>
    </radialGradient>
    <radialGradient id="lsCoreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#F3E2C4" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#F3E2C4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lsChampagne" x1="18%" y1="14%" x2="84%" y2="86%">
      <stop offset="0%" stop-color="#FAF0DC"/>
      <stop offset="55%" stop-color="#F3E2C4"/>
      <stop offset="100%" stop-color="#D7B786"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#lsBg)"/>
  <circle cx="256" cy="256" r="190" fill="#111114" stroke="#F3E2C4" stroke-opacity="0.24" stroke-width="4"/>
  <circle cx="256" cy="256" r="168" fill="none" stroke="#F3E2C4" stroke-opacity="0.06" stroke-width="2"/>
  <circle cx="256" cy="256" r="148" fill="none" stroke="#F3E2C4" stroke-opacity="0.05" stroke-width="2"/>
  <circle cx="256" cy="256" r="126" fill="url(#lsCoreGlow)"/>
  <!-- Open Orbital Sphere Ring -->
  <path
    d="M377.4 203.2 A132 132 0 1 1 308.8 134.6"
    fill="none"
    stroke="url(#lsChampagne)"
    stroke-width="18"
    stroke-linecap="round"
  />
  <!-- Orbital Resonance Spark -->
  <circle cx="349.3" cy="162.7" r="14" fill="url(#lsChampagne)"/>
  <!-- Sculpted Acoustic Frequency Bars -->
  <path
    d="M206 230 V282 M256 196 V316 M306 236 V276"
    fill="none"
    stroke="url(#lsChampagne)"
    stroke-width="22"
    stroke-linecap="round"
  />
</svg>
`;

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });

// Web & PWA icons
fs.writeFileSync(path.join(publicDir, 'icon.svg'), SVG_ICON);
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderIconPNG(180));
fs.writeFileSync(path.join(publicDir, 'icon-192.png'), renderIconPNG(192));
fs.writeFileSync(path.join(publicDir, 'icon-512.png'), renderIconPNG(512));
fs.writeFileSync(path.join(publicDir, 'icon-maskable-512.png'), renderIconPNG(512, { maskable: true }));

// Android mipmap launcher icons (Play Store & all Android screen densities)
const androidResDir = path.resolve('android/app/src/main/res');
const mipmaps = [
  { dir: 'mipmap-mdpi', size: 48 },
  { dir: 'mipmap-hdpi', size: 72 },
  { dir: 'mipmap-xhdpi', size: 96 },
  { dir: 'mipmap-xxhdpi', size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 },
];

for (const { dir, size } of mipmaps) {
  const targetDir = path.join(androidResDir, dir);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'ic_launcher.png'), renderIconPNG(size, { maskable: true }));
}

console.log('Lisphere icons generated successfully in public/ and android/app/src/main/res/.');
