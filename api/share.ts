import { getQueryParam } from './_lib/youtubeServerResolver.js';
import { buildShareOgHtml } from './_lib/shareOgMeta.js';

async function resolveItunesArtwork(artist: string, track: string): Promise<string | undefined> {
  const term = `${artist} ${track}`.trim();
  if (!term) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=3&country=TR`,
      { signal: controller.signal }
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      results?: Array<{ artworkUrl100?: string }>;
    };
    const rawUrl = data?.results?.find((r) => r.artworkUrl100)?.artworkUrl100;
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return undefined;
    return rawUrl.replace(/100x100bb/i, '600x600bb').replace(/^http:\/\//i, 'https://');
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: any, res: any) {
  const track = (getQueryParam(req, 'track') || getQueryParam(req, 'title') || '').trim();
  const artist = (getQueryParam(req, 'artist') || '').trim();
  const songId = (getQueryParam(req, 'song') || '').trim();
  const note = (getQueryParam(req, 'note') || '').trim();
  const tRaw = Number(getQueryParam(req, 't'));
  const second = Number.isFinite(tRaw) ? Math.min(7200, Math.max(0, Math.floor(tRaw))) : 0;

  const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'harmoniq-app-fawn.vercel.app')
    .split(',')[0]
    .trim();
  const origin = `${proto}://${host}`;

  const imageUrl = track ? await resolveItunesArtwork(artist, track) : undefined;
  const html = buildShareOgHtml({
    origin,
    track: track || 'Lisphere',
    artist,
    songId,
    second,
    note,
    imageUrl,
  });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end(html);
}
