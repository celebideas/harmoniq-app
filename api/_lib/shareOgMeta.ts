export interface ShareOgParams {
  origin: string;
  track: string;
  artist?: string;
  songId?: string;
  second?: number;
  note?: string;
  imageUrl?: string;
}

export function escapeHtmlAttr(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatShareTimestamp(second: number): string {
  const safe = Number.isFinite(second) ? Math.min(7200, Math.max(0, Math.floor(second))) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function buildShareOgHtml(params: ShareOgParams): string {
  const cleanOrigin = (params.origin || 'https://harmoniq-app-fawn.vercel.app').replace(/\/+$/, '');
  const track = (params.track || 'Lisphere').trim().slice(0, 140);
  const artist = (params.artist || '').trim().slice(0, 140);
  const note = (params.note || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const safeSec = Number.isFinite(params.second)
    ? Math.min(7200, Math.max(0, Math.floor(params.second as number)))
    : 0;
  const timeStr = formatShareTimestamp(safeSec);

  const heading = artist ? `${artist} — ${track}` : track;
  const ogTitle = `${heading} · ${timeStr}`;
  const ogDescription = note
    ? `“${note}” — Lisphere'de tam ${timeStr} anından dinle.`
    : `${heading} parçasının ${timeStr} anına davet edildin · Lisphere`;

  const query = new URLSearchParams();
  if (params.track) query.set('track', track);
  if (artist) query.set('artist', artist);
  if (params.songId) query.set('song', params.songId.trim().slice(0, 128));
  query.set('t', String(safeSec));
  if (note) query.set('note', note);

  const canonicalUrl = `${cleanOrigin}/?${query.toString()}`;
  const safeImage =
    params.imageUrl && /^https?:\/\//i.test(params.imageUrl.trim())
      ? params.imageUrl.trim().slice(0, 500)
      : `${cleanOrigin}/icon-512.png`;

  const eTitle = escapeHtmlAttr(ogTitle);
  const eHeading = escapeHtmlAttr(heading);
  const eDesc = escapeHtmlAttr(ogDescription);
  const eImage = escapeHtmlAttr(safeImage);
  const eUrl = escapeHtmlAttr(canonicalUrl);
  const eNote = escapeHtmlAttr(note);
  const eTime = escapeHtmlAttr(timeStr);

  return `<!doctype html>
<html lang="tr" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#121210" />
    <title>${eTitle} · Lisphere</title>
    <meta name="description" content="${eDesc}" />
    <meta property="og:site_name" content="Lisphere" />
    <meta property="og:type" content="music.song" />
    <meta property="og:title" content="${eTitle}" />
    <meta property="og:description" content="${eDesc}" />
    <meta property="og:image" content="${eImage}" />
    <meta property="og:url" content="${eUrl}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${eTitle}" />
    <meta name="twitter:description" content="${eDesc}" />
    <meta name="twitter:image" content="${eImage}" />
    <link rel="canonical" href="${eUrl}" />
    <style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#121210;color:#F6F5F1;font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;}
      .card{max-width:420px;width:100%;background:#1C1B18;border:1px solid rgba(255,255,255,0.1);border-radius:28px;padding:24px;text-align:center;box-shadow:0 24px 64px rgba(0,0,0,0.6);}
      img{width:168px;height:168px;border-radius:22px;object-fit:cover;margin:0 auto 16px;display:block;border:1px solid rgba(255,255,255,0.14);}
      .pill{display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(216,238,120,0.14);color:#D8EE78;font-size:12px;font-weight:700;margin-bottom:10px;}
      h1{font-size:20px;margin:0 0 8px;line-height:1.25;}
      p{font-size:13.5px;color:#ABA79E;margin:0 0 18px;line-height:1.5;}
      .cta{display:inline-block;padding:12px 22px;border-radius:999px;background:#D8EE78;color:#161B06;font-weight:700;font-size:13.5px;text-decoration:none;}
    </style>
  </head>
  <body>
    <main class="card">
      <img src="${eImage}" alt="${eHeading}" />
      <div class="pill">Lisphere · @${eTime}</div>
      <h1>${eHeading}</h1>
      <p>${eNote ? `“${eNote}”` : `Paylaşılan ${eTime} anından dinlemeye başla.`}</p>
      <a class="cta" href="${eUrl}">${eTime}'den Dinle</a>
    </main>
  </body>
</html>`;
}
