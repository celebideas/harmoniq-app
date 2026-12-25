// Lisphere PWA Service Worker with Safe Production-Only Caching
const APP_VERSION = 'lisphere-v2.6.0';
const CACHE_NAME = `lisphere-cache-${APP_VERSION}`;

const CORE_ASSETS = [
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon.svg',
  '/covers/duman.jpg',
  '/covers/morveotesi.jpg',
  '/covers/arctic.jpg',
  '/covers/jakuzi.jpg',
  '/covers/teoman.jpg',
  '/covers/shepastaway.jpg',
  '/avatars/defne.jpg',
  '/avatars/can.jpg',
  '/avatars/melis.jpg',
  '/avatars/mert.jpg',
  '/avatars/deniz.jpg',
  '/avatars/eren.jpg',
  '/avatars/selin.jpg',
];

// 1. Install Event: Cache static icons/covers and immediately skip waiting
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(CORE_ASSETS).catch((err) => {
        console.warn('[SW] Core assets pre-caching non-fatal warning:', err);
      });
    })
  );
});

// 2. Activate Event: Clean up ALL legacy caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_NAME) {
              return caches.delete(name);
            }
            return Promise.resolve(false);
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

// 3. Message Event: Allow client app to trigger immediate skipWaiting
self.addEventListener('message', (event) => {
  if (event.data && (event.data.type === 'SKIP_WAITING' || event.data === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

// 4. Fetch Event:
// - Bypass Vite dev modules, API routes, cross-origin requests, and content-hashed /assets/ JS/CSS chunks
//   (hashed /assets/ chunks use native HTTP immutable caching without Service Worker IPC overhead or WebView/proxy restrictions).
// - Navigation requests: Network-first with proper async cache fallback chain.
// - Static media/icons/manifest: Stale-While-Revalidate with safe Response fallback.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) {
    return;
  }

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  const pathname = url.pathname;
  if (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/@') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/') ||
    pathname === '/sw.js' ||
    url.searchParams.has('v') ||
    url.searchParams.has('t') ||
    url.searchParams.has('_t') ||
    pathname.endsWith('.ts') ||
    pathname.endsWith('.tsx') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css')
  ) {
    return;
  }

  // HTML / Page Navigation: Network First with Proper Async Cache Fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(event.request, { cache: 'no-cache' });
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/', responseClone))
              .catch(() => {});
          }
          if (networkResponse && networkResponse.status < 400) {
            return networkResponse;
          }
          const fallbackForError =
            (await caches.match(event.request)) ||
            (await caches.match('/')) ||
            (await caches.match('/index.html'));
          return fallbackForError || networkResponse;
        } catch {
          const cachedPage =
            (await caches.match(event.request)) ||
            (await caches.match('/')) ||
            (await caches.match('/index.html'));
          return (
            cachedPage ||
            new Response(
              '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lisphere</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090B;color:#F6F5F1;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;"><div style="max-width:340px;background:#141311;border:1px solid rgba(243,226,196,0.16);border-radius:20px;padding:24px;"><strong style="color:#F3E2C4;display:block;margin-bottom:8px;">Lisphere Çevrimdışı</strong><span style="font-size:14px;color:rgba(246,245,241,0.72);">Bağlantınızı kontrol edip sayfayı yenileyin.</span></div></body></html>',
              {
                status: 503,
                headers: { 'Content-Type': 'text/html; charset=utf-8' },
              }
            )
          );
        }
      })()
    );
    return;
  }

  // Cache static icons, album covers, fonts, and manifest only
  const isCacheableStatic =
    pathname.startsWith('/covers/') ||
    pathname === '/manifest.json' ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(pathname);

  if (!isCacheableStatic) {
    return;
  }

  event.respondWith(
    (async () => {
      const cachedResponse = await caches.match(event.request);
      const networkFetch = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(event.request, clone))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      return cachedResponse || networkFetch;
    })()
  );
});
