import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSafeYouTubeChannelUrls,
  extractPlaylistId,
  getQueryParam,
  parseTrackFromYouTubeItem,
} from '../api/_lib/youtubeServerResolver';
import {
  getPlaybackTime,
  resetPlaybackTime,
  setPlaybackTime,
  subscribePlaybackTime,
} from '../src/services/playbackTimeStore';
import {
  STORAGE_KEYS,
  compactChannel,
  compactPlaylist,
  compactSong,
  migrateLegacyStorageKeys,
  safeLocalStorageGet,
  safeLocalStorageSet,
} from '../src/services/storageService';
import {
  DEFAULT_PALETTE,
  STUDIO_FALLBACK_SEEDS,
  getHarmonicPaletteFromSeed,
  rgbToHsl,
} from '../src/services/colorExtractor';
import {
  extractYouTubeVideoId,
  generateRadioForSong,
  getSimilarArtistsFor,
  isTurkishRockContext,
} from '../src/services/musicResolver';
import { externalStateToSong } from '../src/services/externalSyncService';
import { Song, UserPlaylist } from '../src/types';

function createSampleSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 'song-1',
    title: 'Kırmış Kalbini',
    artist: 'Duman',
    album: 'Darmaduman',
    genre: 'Türkçe Rock',
    rawMediaTitle: 'Duman - Kırmış Kalbini (Official Audio)',
    coverGradient: 'from-zinc-800 to-black',
    durationSeconds: 245,
    bpm: 118,
    keyNote: 'Am',
    catalogNumber: 'DMN-01',
    releaseYear: 2013,
    soundType: 'rock',
    timelineMarkers: [
      { second: 15, label: 'Giriş', emoji: '⚡' },
      { second: 60, label: 'Nakarat', emoji: '🔥' },
    ],
    ...overrides,
  };
}

test('extractPlaylistId parses URLs and raw playlist IDs while rejecting invalid inputs', () => {
  assert.equal(
    extractPlaylistId('https://music.youtube.com/playlist?list=PL1234567890abcdef'),
    'PL1234567890abcdef'
  );
  assert.equal(
    extractPlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_1234567890'),
    'OLAK5uy_1234567890'
  );
  assert.equal(extractPlaylistId('PL_valid_raw_playlist_id_123'), 'PL_valid_raw_playlist_id_123');
  assert.equal(extractPlaylistId('short'), null);
  assert.equal(extractPlaylistId(''), null);
});

test('buildSafeYouTubeChannelUrls normalizes legitimate handles/URLs and blocks SSRF targets', () => {
  const fromHandle = buildSafeYouTubeChannelUrls('@dumanofficial');
  assert.equal(fromHandle.cleanHandle, 'dumanofficial');
  assert.deepEqual(fromHandle.urls, [
    'https://www.youtube.com/@dumanofficial/playlists',
    'https://www.youtube.com/@dumanofficial',
  ]);

  const fromMusicUrl = buildSafeYouTubeChannelUrls(
    'https://music.youtube.com/@morveotesi/playlists'
  );
  assert.deepEqual(fromMusicUrl.urls, [
    'https://www.youtube.com/@morveotesi/playlists',
    'https://www.youtube.com/@morveotesi',
  ]);

  const fromChannelId = buildSafeYouTubeChannelUrls('UC1234567890abcdefghijkl');
  assert.deepEqual(fromChannelId.urls, [
    'https://www.youtube.com/channel/UC1234567890abcdefghijkl/playlists',
    'https://www.youtube.com/channel/UC1234567890abcdefghijkl',
  ]);

  // SSRF attack vectors must all throw
  const ssrfPayloads = [
    'http://169.254.169.254/latest/meta-data/',
    'http://127.0.0.1:3000/api/youtube-search',
    'http://localhost:8080/internal',
    'https://evil.example.com/@youtube',
    'https://admin:secret@www.youtube.com/@duman',
    'https://www.youtube.com:8443/@duman',
    'https://www.youtube.com/',
    '../../etc/passwd',
  ];

  for (const payload of ssrfPayloads) {
    assert.throws(
      () => buildSafeYouTubeChannelUrls(payload),
      /Geçersiz|Yalnızca resmi YouTube|Geçerli bir YouTube/
    );
  }
});

test('parseTrackFromYouTubeItem extracts clean metadata and filters deleted/private videos', () => {
  const validRenderer = {
    playlistVideoRenderer: {
      videoId: 'dQw4w9WgXcQ',
      title: {
        runs: [{ text: 'Mor ve Ötesi - Bir Derdim Var (Official Video) [4K]' }],
      },
      shortBylineText: {
        runs: [{ text: 'Mor ve Ötesi - Topic' }],
      },
      lengthSeconds: '214',
      thumbnail: {
        thumbnails: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }],
      },
    },
  };

  const track = parseTrackFromYouTubeItem(
    validRenderer,
    'PL12345',
    0,
    'Rock Klasikleri',
    'https://example.com/default.jpg'
  );
  assert.ok(track);
  assert.equal(track.artist, 'Mor ve Ötesi');
  assert.equal(track.title, 'Bir Derdim Var');
  assert.equal(track.durationSeconds, 214);
  assert.equal(track.youtubeVideoId, 'dQw4w9WgXcQ');

  const deletedRenderer = {
    playlistVideoRenderer: {
      videoId: 'dQw4w9WgXcQ',
      title: { simpleText: '[Deleted video]' },
    },
  };
  assert.equal(
    parseTrackFromYouTubeItem(deletedRenderer, 'PL12345', 1, 'List', 'https://example.com/c.jpg'),
    null
  );
});

test('getQueryParam extracts parameters from Express query object or raw URL', () => {
  assert.equal(getQueryParam({ query: { q: '  Duman  ' } }, 'q'), 'Duman');
  assert.equal(getQueryParam({ url: '/api/youtube-search?q=Jakuzi' }, 'q'), 'Jakuzi');
  assert.equal(getQueryParam({}, 'q'), '');
});

test('playbackTimeStore throttles sub-0.25s jitter and clamps bounds cleanly', () => {
  resetPlaybackTime(0, 200);
  assert.deepEqual(getPlaybackTime(), { currentTime: 0, duration: 200 });

  let notifications = 0;
  const unsubscribe = subscribePlaybackTime(() => {
    notifications += 1;
  });

  try {
    // Sub-threshold jitter (< 0.25s) should not trigger subscriber re-renders
    setPlaybackTime(0.1);
    assert.equal(notifications, 0);
    assert.equal(getPlaybackTime().currentTime, 0);

    // >= 0.25s jump notifies subscribers
    setPlaybackTime(1.5);
    assert.equal(notifications, 1);
    assert.equal(getPlaybackTime().currentTime, 1.5);

    // Clamps to track duration
    setPlaybackTime(999, 180);
    assert.equal(getPlaybackTime().currentTime, 180);
    assert.equal(getPlaybackTime().duration, 180);

    // Negative / NaN values fall back safely
    setPlaybackTime(Number.NaN);
    assert.equal(getPlaybackTime().currentTime, 180);
  } finally {
    unsubscribe();
  }
});

test('storageService compacts oversized schemas and recovers from QuotaExceededError', () => {
  const oversizedSong = createSampleSong({
    title: 'A'.repeat(250),
    artist: 'B'.repeat(200),
    timelineMarkers: Array.from({ length: 20 }, (_, i) => ({
      second: i * 10,
      label: `M${i}`,
      emoji: '🔥',
    })),
    lyrics: Array.from({ length: 250 }, (_, i) => ({ second: i, text: `Line ${i}` })),
  });

  const compacted = compactSong(oversizedSong);
  assert.equal(compacted.title.length, 100);
  assert.equal(compacted.artist.length, 80);
  assert.equal(compacted.timelineMarkers.length, 6);
  assert.equal(compacted.lyrics?.length, 100);

  const oversizedPlaylist: UserPlaylist = {
    id: 'pl-big',
    title: 'P'.repeat(160),
    description: 'Desc',
    coverUrl: 'https://example.com/c.jpg',
    trackCount: 150,
    duration: '90 dk',
    genre: 'Rock',
    source: 'youtube_music',
    tracks: Array.from({ length: 150 }, (_, i) => createSampleSong({ id: `s-${i}` })),
  };
  const compactedPl = compactPlaylist(oversizedPlaylist);
  assert.equal(compactedPl.title.length, 100);
  assert.equal(compactedPl.tracks.length, 100);

  const compactedCh = compactChannel({
    channelId: 'ch-1',
    name: 'C'.repeat(140),
    rawTitle: 'R'.repeat(140),
    isMusicArtist: true,
    reason: 'Reason'.repeat(20),
  });
  assert.equal(compactedCh.name.length, 80);
  assert.equal(compactedCh.reason.length, 60);

  // Mock window.localStorage with simulated QuotaExceededError on first write
  const backing = new Map<string, string>();
  let failNextSet = true;
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failNextSet) {
        failNextSet = false;
        const quotaErr = new Error('QuotaExceededError');
        quotaErr.name = 'QuotaExceededError';
        throw quotaErr;
      }
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };

  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = { localStorage: mockStorage };
  (globalThis as any).localStorage = mockStorage;
  try {
    const songs = Array.from({ length: 80 }, (_, i) => createSampleSong({ id: `q-${i}` }));
    const ok = safeLocalStorageSet(STORAGE_KEYS.FAVORITE_SONGS, songs);
    assert.equal(ok, true);
    const restored = safeLocalStorageGet<Song[]>(STORAGE_KEYS.FAVORITE_SONGS, []);
    assert.equal(restored.length, 50);
  } finally {
    (globalThis as any).window = prevWindow;
    delete (globalThis as any).localStorage;
  }
});

test('extractYouTubeVideoId and externalStateToSong handle edge cases deterministically', () => {
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ');
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share'),
    'dQw4w9WgXcQ'
  );
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('not-a-valid-video-id'), null);

  const existing = createSampleSong({
    id: 'catalog-duman',
    title: 'Kırmış Kalbini',
    artist: 'Duman',
    audioUrl: 'https://example.com/preview.m4a',
  });
  const matched = externalStateToSong(
    {
      source: 'android_bridge',
      title: 'Kırmış Kalbini',
      artist: 'Duman',
      durationSec: 245,
      currentSecond: 32,
      isPlaying: true,
      updatedAt: Date.now(),
    },
    existing
  );
  assert.equal(matched.id, 'catalog-duman');
  assert.equal(matched.audioUrl, 'https://example.com/preview.m4a');

  const fresh = externalStateToSong({
    source: 'spotify_api',
    title: 'Yalnızlık Senfonisi',
    artist: 'Sezen Aksu',
    durationSec: 260,
    currentSecond: 10,
    isPlaying: true,
    updatedAt: Date.now(),
  });
  assert.equal(fresh.id, 'ext-spotify_api-sezen-aksu-yalnizlik-senfonisi');
});

test('storageService uses lisphere_* keys and migrates legacy listenhub_* and harmoniq_* keys without overwriting', () => {
  assert.equal(STORAGE_KEYS.FAVORITE_SONGS, 'lisphere_user_favorite_songs');
  const defaultSong = compactSong(createSampleSong({ catalogNumber: '' }));
  assert.equal(defaultSong.catalogNumber, 'LSP-001');

  const backing = new Map<string, string>([
    ['harmoniq_user_city', '"İzmir"'],
    ['harmoniq_user_bio', '"en eski bio"'],
    ['listenhub_user_bio', '"orta bio"'],
    ['listenhub_user_avatar', '"https://example.com/a.jpg"'],
    ['lisphere_user_bio', '"yeni bio"'],
  ]);
  const mockStorage = {
    get length() {
      return backing.size;
    },
    key: (i: number) => Array.from(backing.keys())[i] ?? null,
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };

  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = { localStorage: mockStorage };
  (globalThis as any).localStorage = mockStorage;
  try {
    const migrated = migrateLegacyStorageKeys();
    assert.equal(migrated, 2);
    assert.equal(backing.get('lisphere_user_city'), '"İzmir"');
    assert.equal(backing.get('lisphere_user_avatar'), '"https://example.com/a.jpg"');
    assert.equal(backing.get('lisphere_user_bio'), '"yeni bio"');
    assert.equal(backing.has('harmoniq_user_city'), false);
    assert.equal(backing.has('harmoniq_user_bio'), false);
    assert.equal(backing.has('listenhub_user_bio'), false);
    assert.equal(backing.has('listenhub_user_avatar'), false);
  } finally {
    (globalThis as any).window = prevWindow;
    delete (globalThis as any).localStorage;
  }
});

test('colorExtractor returns WCAG-safe non-purple studio tonal palettes for active seeds', () => {
  assert.equal(getHarmonicPaletteFromSeed(''), DEFAULT_PALETTE);
  assert.equal(DEFAULT_PALETTE.tonalPrimary, '#D8EE78');
  assert.equal(DEFAULT_PALETTE.onTonalPrimary, '#161B06');

  // Verify every fallback seed avoids harsh violet/purple (268..308 deg)
  for (const [r, g, b] of STUDIO_FALLBACK_SEEDS) {
    const [h] = rgbToHsl(r, g, b);
    assert.equal(h >= 268 && h <= 308, false, `Unexpected purple fallback hue ${h}`);
  }

  for (const seed of ['Duman', 'Mor ve Ötesi', 'Jakuzi', 'She Past Away', 'Sezen Aksu']) {
    const p = getHarmonicPaletteFromSeed(seed);
    assert.equal(p.onTonalPrimary, '#161B06');
    assert.match(p.tonalPrimary, /^#[0-9a-f]{6}$/i);
    const pr = parseInt(p.tonalPrimary.slice(1, 3), 16);
    const pg = parseInt(p.tonalPrimary.slice(3, 5), 16);
    const pb = parseInt(p.tonalPrimary.slice(5, 7), 16);
    const lum = (0.299 * pr + 0.587 * pg + 0.114 * pb) / 255;
    assert.ok(lum >= 0.52, `Expected tonalPrimary ${p.tonalPrimary} luminance >= 0.52, got ${lum}`);
    const [ph] = rgbToHsl(pr, pg, pb);
    assert.equal(ph >= 268 && ph <= 308, false, `Expected non-purple tonalPrimary hue, got ${ph}`);
  }
});

test('themeService dynamic tone preference defaults to true and persists across toggles', async () => {
  const { DYNAMIC_TONE_STORAGE_KEY, getDynamicToneEnabled, setDynamicToneEnabled } = await import(
    '../src/services/themeService'
  );
  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };
  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = { localStorage: mockStorage };
  (globalThis as any).localStorage = mockStorage;
  try {
    assert.equal(getDynamicToneEnabled(), true);
    setDynamicToneEnabled(false);
    assert.equal(backing.get(DYNAMIC_TONE_STORAGE_KEY), 'false');
    assert.equal(getDynamicToneEnabled(), false);
    setDynamicToneEnabled(true);
    assert.equal(backing.get(DYNAMIC_TONE_STORAGE_KEY), 'true');
    assert.equal(getDynamicToneEnabled(), true);
  } finally {
    (globalThis as any).window = prevWindow;
    delete (globalThis as any).localStorage;
  }
});

test('getSimilarArtistsFor and isTurkishRockContext isolate genres and avoid Turkish Rock leakage', () => {
  assert.equal(isTurkishRockContext('Duman'), true);
  assert.equal(isTurkishRockContext('Mor ve Ötesi'), true);
  assert.equal(isTurkishRockContext('Logic', 'Hip-Hop/Rap'), false);

  const logicPeers = getSimilarArtistsFor('Logic', 'Hip-Hop/Rap');
  assert.ok(logicPeers.includes('Joyner Lucas'));
  assert.ok(logicPeers.includes('J. Cole'));
  assert.ok(logicPeers.includes('Kendrick Lamar'));
  for (const banned of ['Mor ve Ötesi', 'Duman', 'Adamlar', 'Teoman']) {
    assert.equal(logicPeers.includes(banned), false, `Unexpected template artist ${banned} in Logic peers`);
  }

  const synthPeers = getSimilarArtistsFor('Unknown Synth Artist', 'Electronic', ['Fred again..']);
  assert.equal(synthPeers[0], 'Fred again..');
  for (const banned of ['Mor ve Ötesi', 'Duman', 'Adamlar', 'Teoman']) {
    assert.equal(synthPeers.includes(banned), false, `Unexpected template artist ${banned} in Electronic peers`);
  }

  // Unknown artist with no genre and no collaborators must return empty list instead of Mor ve Ötesi
  assert.deepEqual(getSimilarArtistsFor('Obscure Mystery Artist'), []);
});

test('generateRadioForSong for Logic never injects Mor ve Ötesi, Duman, or Özel Canlı Kayıt', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('entity=musicArtist')) {
      return new Response(
        JSON.stringify({
          results: [
            {
              wrapperType: 'artist',
              artistId: 30865945,
              artistName: 'Logic',
              primaryGenreName: 'Hip-Hop/Rap',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/lookup?id=30865945')) {
      return new Response(
        JSON.stringify({
          results: [
            {
              wrapperType: 'track',
              trackId: 1001,
              artistName: 'Logic',
              trackName: 'Homicide (feat. Eminem)',
              primaryGenreName: 'Hip-Hop/Rap',
              trackTimeMillis: 245000,
              collectionName: 'Confessions of a Dangerous Mind',
            },
            {
              wrapperType: 'track',
              trackId: 1002,
              artistName: 'Logic',
              trackName: '44 More',
              primaryGenreName: 'Hip-Hop/Rap',
              trackTimeMillis: 188000,
              collectionName: 'Bobby Tarantino II',
            },
            {
              wrapperType: 'track',
              trackId: 1003,
              artistName: 'Logic',
              trackName: '1-800-273-8255 (feat. Alessia Cara & Khalid)',
              primaryGenreName: 'Hip-Hop/Rap',
              trackTimeMillis: 250000,
              collectionName: 'Everybody',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('term=Eminem')) {
      return new Response(
        JSON.stringify({
          results: [
            {
              trackId: 2001,
              artistName: 'Eminem',
              trackName: 'Lucky You (feat. Joyner Lucas)',
              primaryGenreName: 'Hip-Hop/Rap',
              trackTimeMillis: 244000,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ results: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const radio = await generateRadioForSong('Logic');
    assert.ok(radio.tracks.length >= 3, `Expected >= 3 tracks, got ${radio.tracks.length}`);
    assert.ok(radio.tracks.every((t) => t.title !== 'Özel Canlı Kayıt'));
    for (const bannedArtist of ['Mor ve Ötesi', 'Duman', 'Adamlar', 'Teoman', 'Şebnem Ferah']) {
      assert.equal(
        radio.tracks.some((t) => t.artist.toLowerCase().includes(bannedArtist.toLowerCase())),
        false,
        `Found leaked template artist ${bannedArtist} in Logic radio`
      );
    }
    assert.equal(radio.tracks[0].artist, 'Logic');
    assert.equal(radio.tracks[1].artist, 'Logic');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('canonicalizeGenreLabel merges EN/TR variants and allocateRoundedPercentages always sums to 100%', async () => {
  const { canonicalizeGenreLabel, localizeGenreLabel, allocateRoundedPercentages } = await import(
    '../src/services/listeningHistoryService'
  );

  assert.equal(canonicalizeGenreLabel('Turkish Rock'), 'Türkçe Rock');
  assert.equal(canonicalizeGenreLabel('Turkish Pop'), 'Türkçe Pop');
  assert.equal(canonicalizeGenreLabel('Türkçe Rock / Grunge'), 'Türkçe Rock');
  assert.equal(canonicalizeGenreLabel('Alternative'), 'Alternatif & Indie');
  assert.equal(canonicalizeGenreLabel('Indie Rock / Post-Punk'), 'Alternatif & Indie');
  assert.equal(canonicalizeGenreLabel('Hip-Hop/Rap'), 'Hip-Hop & Rap');

  assert.equal(localizeGenreLabel('Turkish Pop'), 'Türkçe Pop');
  assert.equal(localizeGenreLabel('Darkwave / Post-Punk'), 'Karanlık Dalga / Post-Punk');
  assert.equal(localizeGenreLabel('Electronic · French Touch'), 'Elektronik · Fransız Elektronik');
  assert.equal(localizeGenreLabel('Indie Rock'), 'Alternatif Rock');
  assert.equal(localizeGenreLabel('Psychedelic Rock'), 'Psikedelik Rock');

  // Case 1: 7 equal-ish items that previously summed to 99% (43 + 14 + 14 + 14 + 14)
  const seven = allocateRoundedPercentages([
    { genre: 'Türkçe Rock', weight: 3 },
    { genre: 'Rock', weight: 1 },
    { genre: 'Alternatif & Indie', weight: 1 },
    { genre: 'Synthwave & Elektronik', weight: 1 },
    { genre: 'Anadolu Rock', weight: 1 },
  ]);
  assert.equal(
    seven.reduce((sum, x) => sum + x.percentage, 0),
    100
  );

  // Case 2: Dominant bucket + tiny buckets that previously summed to 107% (99 + 4 + 4)
  const skewed = allocateRoundedPercentages([
    { genre: 'Türkçe Rock', weight: 990 },
    { genre: 'Rock', weight: 5 },
    { genre: 'Pop & R&B', weight: 5 },
  ]);
  assert.equal(
    skewed.reduce((sum, x) => sum + x.percentage, 0),
    100
  );
  assert.ok(skewed.every((x) => x.percentage >= 1));
});

test('calculateSongCompatibilityWithUser checks user.topGenres instead of artist names for genre match', async () => {
  const { calculateSongCompatibilityWithUser } = await import('../src/services/tasteSyncService');
  const synthSong = createSampleSong({
    id: 'synth-1',
    title: 'Gece',
    artist: 'Unknown Synth Act',
    genre: 'Synthwave & Elektronik',
  });
  const matchingUser: any = {
    id: 'u-synth',
    name: 'Deniz',
    topArtists: ['Kavinsky'],
    topGenres: ['Synthwave & Elektronik'],
    compatibilityScore: 78,
  };
  const synergy = calculateSongCompatibilityWithUser(synthSong, matchingUser);
  assert.equal(synergy.matchedOn, 'genre_match');
  assert.ok(synergy.score >= 86);
});

test('Vercel ESM API handler api/youtube-search loads cleanly and validates missing q param', async () => {
  const { default: youtubeSearchHandler } = await import('../api/youtube-search');
  let statusCode = 0;
  let body: any = null;
  const mockRes = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
    setHeader() {},
  };
  await youtubeSearchHandler({ query: {}, url: '/api/youtube-search' }, mockRes);
  assert.equal(statusCode, 400);
  assert.equal(body?.error, 'Missing query parameter q');
});

test('canonicalTrackService normalizes cross-platform track titles and builds companion streaming links', async () => {
  const { getCanonicalTrackKey, getCompanionPlatformLinks } = await import(
    '../src/services/canonicalTrackService'
  );

  const ytKey = getCanonicalTrackKey('Duman', 'Kırmış Kalbini (Official Audio) [Remastered]');
  const spKey = getCanonicalTrackKey('duman', 'Kirmis Kalbini');
  assert.equal(ytKey, spKey);
  assert.equal(ytKey, 'duman::kirmis-kalbini');

  const links = getCompanionPlatformLinks({
    artist: 'Duman',
    title: 'Kırmış Kalbini',
    youtubeVideoId: 'J23BBMHcOJQ',
  });
  assert.equal(links.length, 3);
  assert.ok(links.find((l) => l.id === 'spotify')?.url.includes('open.spotify.com'));
  assert.ok(links.find((l) => l.id === 'youtube_music')?.url.includes('J23BBMHcOJQ'));
  assert.ok(links.find((l) => l.id === 'apple_music')?.url.includes('music.apple.com'));
});

test('curatedRoomsService computes deterministic UTC-synced track and keeps all 6 rooms disjoint', async () => {
  const { CURATED_FREQUENCY_ROOMS, getCuratedRoomLiveState } = await import(
    '../src/services/curatedRoomsService'
  );

  assert.equal(CURATED_FREQUENCY_ROOMS.length, 6);

  // Pairwise disjoint track pools across all 6 rooms
  const seenTrackIds = new Set<string>();
  const seenTrackKeys = new Set<string>();
  for (const room of CURATED_FREQUENCY_ROOMS) {
    assert.ok(room.tracks.length >= 4, `Room ${room.id} should have at least 4 tracks`);
    for (const track of room.tracks) {
      assert.equal(seenTrackIds.has(track.id), false, `Duplicate track id ${track.id} across rooms`);
      seenTrackIds.add(track.id);
      const trackKey = `${track.artist.toLowerCase()}::${track.title.toLowerCase()}`;
      assert.equal(seenTrackKeys.has(trackKey), false, `Duplicate track ${trackKey} across rooms`);
      seenTrackKeys.add(trackKey);
    }
  }

  const fixedTimestamp = 1798230000000;
  const room = CURATED_FREQUENCY_ROOMS[0];

  const deviceA = getCuratedRoomLiveState(room, fixedTimestamp);
  const deviceB = getCuratedRoomLiveState(room, fixedTimestamp);
  assert.equal(deviceA.currentSong.id, deviceB.currentSong.id);
  assert.equal(deviceA.currentSecond, deviceB.currentSecond);
  assert.ok(deviceA.currentSecond >= 0 && deviceA.currentSecond < deviceA.durationSeconds);

  const tenSecondsLater = getCuratedRoomLiveState(room, fixedTimestamp + 10_000);
  assert.notEqual(
    `${deviceA.currentSong.id}:${deviceA.currentSecond}`,
    `${tenSecondsLater.currentSong.id}:${tenSecondsLater.currentSecond}`
  );

  // Verify 6 unique active songs simultaneously across multiple sample timestamps
  for (const offsetMs of [0, 60_000, 180_000, 420_000, 900_000]) {
    const activeIds = new Set(
      CURATED_FREQUENCY_ROOMS.map((r) => getCuratedRoomLiveState(r, fixedTimestamp + offsetMs).currentSong.id)
    );
    assert.equal(activeIds.size, 6);
  }
});

test('momentDropsService persists canonical Moment Drops, likes, daily drop streak, and safety reports', async () => {
  const prevStorage = (globalThis as any).localStorage;
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k),
    clear: () => mem.clear(),
  };

  try {
    const {
      createMomentDrop,
      getMomentDropsForSong,
      toggleMomentDropLike,
      deleteMomentDrop,
      saveTodayDailyDrop,
      getTodayDailyDrop,
      getDailyDropStreak,
      submitSafetyReport,
    } = await import('../src/services/momentDropsService');

    const trackYt = createSampleSong({
      id: 'yt-duman-1',
      artist: 'Duman',
      title: 'Kırmış Kalbini (Official Audio)',
      durationSeconds: 252,
    });
    const trackSpotify = createSampleSong({
      id: 'sp-duman-99',
      artist: 'duman',
      title: 'Kirmis Kalbini',
      durationSeconds: 252,
    });

    const created = createMomentDrop({
      song: trackYt,
      second: 142,
      text: 'Gitar solosu girince zaman duruyor.',
      moodTag: 'gece',
      authorId: 'u-1',
      authorName: 'Test Dinleyici',
      authorInitials: 'TD',
    });
    assert.ok(created);

    // Cross-platform lookup finds the exact same Moment Drop via canonical key
    const foundOnSpotify = getMomentDropsForSong(trackSpotify);
    assert.ok(foundOnSpotify.some((d) => d.id === created!.id && d.second === 142));

    const liked = toggleMomentDropLike(created!.trackKey, created!.id);
    assert.equal(liked.find((d) => d.id === created!.id)?.likesCount, 1);

    const afterDelete = deleteMomentDrop(created!.trackKey, created!.id);
    assert.equal(afterDelete.some((d) => d.id === created!.id), false);

    const today = new Date('2026-12-25T15:00:00Z');
    const yesterday = new Date('2026-12-24T15:00:00Z');
    saveTodayDailyDrop({
      song: trackYt,
      second: 85,
      note: 'Dünün saniyesi',
      moodTag: 'nostalji',
      now: yesterday,
    });
    saveTodayDailyDrop({
      song: trackYt,
      second: 142,
      note: 'Bugünün saniyesi',
      moodTag: 'gece',
      now: today,
    });

    assert.equal(getTodayDailyDrop(today)?.second, 142);
    assert.equal(getDailyDropStreak(today), 2);

    const rep = submitSafetyReport({
      targetUserId: 'bad-user-1',
      targetUserName: 'Spam',
      category: 'Spam / Bot',
    });
    assert.equal(rep.category, 'Spam / Bot');
  } finally {
    (globalThis as any).localStorage = prevStorage;
  }
});

test('mergeCloudAndLocalMomentDrops deduplicates, enforces ownership, filters blocked users, and sorts', async () => {
  const { mergeCloudAndLocalMomentDrops } = await import(
    '../src/services/cloudMomentDropsService'
  );

  const base = {
    trackKey: 'duman::kirmis-kalbini',
    songId: 'song-duman',
    trackTitle: 'Kırmış Kalbini',
    trackArtist: 'Duman',
    moodTag: 'gece' as const,
    authorInitials: 'TD',
    authorGradient: 'from-[#D8EE78] to-[#98B84E]',
  };

  const merged = mergeCloudAndLocalMomentDrops({
    myUid: 'uid-me',
    blockedUserIds: ['uid-blocked'],
    likedDropIds: new Set(['drop-shared']),
    localDrops: [
      {
        ...base,
        id: 'drop-shared',
        second: 142,
        text: 'Local copy',
        authorId: 'uid-me',
        authorName: 'Ben',
        likesCount: 0,
        likedByMe: false,
        isMine: true,
        createdAt: 1000,
      },
      {
        ...base,
        id: 'drop-local-only',
        second: 60,
        text: 'Offline drop',
        authorId: 'me',
        authorName: 'Ben',
        likesCount: 0,
        likedByMe: false,
        isMine: true,
        createdAt: 2000,
      },
    ],
    cloudDrops: [
      {
        ...base,
        id: 'drop-shared',
        second: 142,
        text: 'Cloud copy',
        authorId: 'uid-me',
        authorName: 'Ben',
        likesCount: 5,
        likedByMe: false,
        isMine: false,
        createdAt: 1500,
      },
      {
        ...base,
        id: 'drop-blocked',
        second: 20,
        text: 'Should be hidden',
        authorId: 'uid-blocked',
        authorName: 'Blocked',
        likesCount: 99,
        likedByMe: false,
        isMine: false,
        createdAt: 3000,
      },
      {
        ...base,
        id: 'drop-peer',
        second: 142,
        text: 'Peer drop newer',
        authorId: 'uid-other',
        authorName: 'Deniz',
        likesCount: 2,
        likedByMe: false,
        isMine: false,
        createdAt: 2500,
      },
    ],
  });

  assert.equal(merged.length, 3);
  assert.equal(merged.some((d) => d.id === 'drop-blocked'), false);
  // Ordered by second ASC, createdAt DESC
  assert.deepEqual(
    merged.map((d) => d.id),
    ['drop-local-only', 'drop-peer', 'drop-shared']
  );
  const shared = merged.find((d) => d.id === 'drop-shared')!;
  assert.equal(shared.text, 'Cloud copy');
  assert.equal(shared.likesCount, 5);
  assert.equal(shared.likedByMe, true);
  assert.equal(shared.isMine, true);
  assert.equal(merged.find((d) => d.id === 'drop-peer')?.isMine, false);
});

test('mergeTodayDailyDrops deduplicates own drop, filters stale dates & blocked users, and orders mine first', async () => {
  const { mergeTodayDailyDrops } = await import('../src/services/cloudMomentDropsService');
  const today = '2026-12-26';

  const merged = mergeTodayDailyDrops({
    dateKey: today,
    myUid: 'uid-me',
    myName: 'Burak',
    myInitials: 'BK',
    blockedUserIds: ['uid-blocked'],
    localDrop: {
      dateKey: today,
      songId: 'song-duman',
      trackKey: 'duman::kirmis-kalbini',
      title: 'Kırmış Kalbini',
      artist: 'Duman',
      coverGradient: 'from-zinc-700 to-zinc-900',
      durationSeconds: 240,
      second: 88,
      note: 'Tam burada gitar giriyor',
      moodTag: 'gece',
      createdAt: 5000,
    },
    cloudDrops: [
      {
        id: `${today}_uid-me`,
        uid: 'uid-me',
        dateKey: today,
        songId: 'song-duman',
        trackKey: 'duman::kirmis-kalbini',
        title: 'Kırmış Kalbini',
        artist: 'Duman',
        coverGradient: 'from-zinc-700 to-zinc-900',
        durationSeconds: 240,
        second: 40,
        note: 'Eski sürüm',
        moodTag: 'gece',
        authorName: 'Burak',
        authorInitials: 'BK',
        authorGradient: 'from-[#D8EE78] to-[#98B84E]',
        isMine: true,
        createdAt: 2000,
      },
      {
        id: `${today}_uid-peer1`,
        uid: 'uid-peer1',
        dateKey: today,
        songId: 'cur-kalben-saclar',
        trackKey: 'kalben::saclar',
        title: 'Saçlar',
        artist: 'Kalben',
        coverGradient: 'from-amber-900 to-black',
        durationSeconds: 229,
        second: 112,
        note: 'Sabah kahvesiyle harika',
        moodTag: 'nostalji',
        authorName: 'Ece',
        authorInitials: 'EC',
        authorGradient: 'from-amber-600 to-stone-900',
        isMine: false,
        createdAt: 4500,
      },
      {
        id: `${today}_uid-blocked`,
        uid: 'uid-blocked',
        dateKey: today,
        songId: 'song-duman',
        trackKey: 'duman::kirmis-kalbini',
        title: 'Kırmış Kalbini',
        artist: 'Duman',
        coverGradient: 'from-zinc-700 to-zinc-900',
        durationSeconds: 240,
        second: 12,
        note: 'Engelli hesap',
        moodTag: 'yol',
        authorName: 'Engelli',
        authorInitials: 'EN',
        authorGradient: 'from-zinc-600 to-black',
        isMine: false,
        createdAt: 9999,
      },
      {
        id: '2026-12-25_uid-old',
        uid: 'uid-old',
        dateKey: '2026-12-25',
        songId: 'song-teoman',
        trackKey: 'teoman::istanbulda-sonbahar',
        title: 'İstanbulda Sonbahar',
        artist: 'Teoman',
        coverGradient: 'from-zinc-700 to-zinc-900',
        durationSeconds: 230,
        second: 50,
        note: 'Dünden kalan',
        moodTag: 'nostalji',
        authorName: 'Mert',
        authorInitials: 'MT',
        authorGradient: 'from-zinc-700 to-black',
        isMine: false,
        createdAt: 8000,
      },
    ],
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].isMine, true);
  assert.equal(merged[0].note, 'Tam burada gitar giriyor');
  assert.equal(merged[0].second, 88);
  assert.equal(merged[1].uid, 'uid-peer1');
  assert.equal(merged[1].isMine, false);
});

test('parseDeepLinkParams and findCanonicalCatalogMatch resolve modern, legacy, curated, and remote share links', async () => {
  const { parseDeepLinkParams, findCanonicalCatalogMatch } = await import(
    '../src/services/canonicalTrackService'
  );
  const { CURATED_FREQUENCY_ROOMS } = await import('../src/services/curatedRoomsService');
  const { SAMPLE_SONGS } = await import('../src/data/mockData');

  assert.equal(parseDeepLinkParams(''), null);
  assert.equal(parseDeepLinkParams('?foo=bar'), null);

  const modern = parseDeepLinkParams(
    '?track=Kuzu%20Kuzu&artist=Tarkan&t=65&note=Nakarat%20harika'
  );
  assert.deepEqual(modern, {
    track: 'Kuzu Kuzu',
    artist: 'Tarkan',
    songId: '',
    second: 65,
    note: 'Nakarat harika',
  });

  const legacySong = parseDeepLinkParams('?song=cur-kalben-saclar&t=-10');
  assert.deepEqual(legacySong, {
    track: '',
    artist: '',
    songId: 'cur-kalben-saclar',
    second: 0,
  });

  const catalog = [...SAMPLE_SONGS, ...CURATED_FREQUENCY_ROOMS.flatMap((r) => r.tracks)];
  const matchedCuratedById = findCanonicalCatalogMatch(legacySong!, catalog);
  assert.equal(matchedCuratedById?.title, 'Saçlar');
  assert.equal(matchedCuratedById?.artist, 'Kalben');

  const canonicalCurated = parseDeepLinkParams(
    '?track=Sa%C3%A7lar%20(Official%20Video)&artist=KALBEN&t=95'
  );
  const matchedCuratedCanonical = findCanonicalCatalogMatch(canonicalCurated!, catalog);
  assert.equal(matchedCuratedCanonical?.id, 'cur-kalben-saclar');

  // Remote track not in local/curated catalogs returns null so hook resolves via iTunes/musicResolver
  assert.equal(findCanonicalCatalogMatch(modern!, catalog), null);
});

test('buildShareOgHtml formats dynamic Open Graph metadata and escapes XSS payloads safely', async () => {
  const { buildShareOgHtml } = await import('../api/_lib/shareOgMeta');
  const html = buildShareOgHtml({
    origin: 'https://harmoniq-app-fawn.vercel.app',
    track: 'Kuzu Kuzu',
    artist: 'Tarkan',
    second: 65,
    note: 'Nakarat <script>alert(1)</script> "harika"',
    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/cover/600x600bb.jpg',
  });

  assert.ok(html.includes('property="og:title" content="Tarkan — Kuzu Kuzu · 01:05"'));
  assert.ok(
    html.includes(
      'property="og:image" content="https://is1-ssl.mzstatic.com/image/thumb/cover/600x600bb.jpg"'
    )
  );
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('01:05\'den Dinle'));

  // Fallback icon when no remote imageUrl is resolved
  const fallbackHtml = buildShareOgHtml({
    origin: 'https://harmoniq-app-fawn.vercel.app/',
    track: 'Bak',
    artist: 'Pilli Bebek',
    second: -5,
  });
  assert.ok(
    fallbackHtml.includes(
      'property="og:image" content="https://harmoniq-app-fawn.vercel.app/icon-512.png"'
    )
  );
  assert.ok(fallbackHtml.includes('Pilli Bebek — Bak · 00:00'));
});

test('buildCoListenPairId sorts authenticated UIDs deterministically and rejects local/guest IDs', async () => {
  const { buildCoListenPairId } = await import('../src/services/realtimePresenceService');

  assert.equal(buildCoListenPairId('uidB', 'uidA'), 'uidA_uidB');
  assert.equal(buildCoListenPairId('uidA', 'uidB'), 'uidA_uidB');
  assert.equal(buildCoListenPairId('uidA', 'uidA'), null);
  assert.equal(buildCoListenPairId('guest_1234', 'uidB'), null);
  assert.equal(buildCoListenPairId('tab_abc', 'uidB'), null);
  assert.equal(buildCoListenPairId('ls_local', 'uidB'), null);
  assert.equal(buildCoListenPairId('me', 'uidB'), null);
  assert.equal(buildCoListenPairId(null, 'uidB'), null);
});

test('mapFirebaseEmailAuthError translates Firebase Auth codes into Turkish user messages', async () => {
  const { mapFirebaseEmailAuthError } = await import('../src/services/googleAuthService');

  assert.ok(mapFirebaseEmailAuthError('auth/email-already-in-use').includes('zaten var'));
  assert.ok(mapFirebaseEmailAuthError('auth/invalid-credential').includes('hatalı'));
  assert.ok(mapFirebaseEmailAuthError('auth/weak-password').includes('6 karakter'));
  assert.ok(mapFirebaseEmailAuthError('auth/operation-not-allowed').includes('Google ile Devam Et'));
});

test('locationService never requests GPS permission and always reports unsupported geolocation', async () => {
  const { checkGeolocationPermissionState } = await import('../src/services/locationService');
  const state = await checkGeolocationPermissionState();
  assert.equal(state, 'unsupported');
});



