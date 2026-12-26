import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import youtubePlaylistHandler from './api/youtube-playlist';
import youtubeChannelSyncHandler from './api/youtube-channel-sync';
import youtubeSearchHandler from './api/youtube-search';
import shareHandler from './api/share';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Standard security headers & privacy-first Permissions-Policy (geolocation disabled)
app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'geolocation=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Unified API routes shared with serverless deployment (api/*.ts)
app.get('/api/youtube-playlist', (req, res) => {
  void youtubePlaylistHandler(req, res);
});

app.get('/api/youtube-channel-sync', (req, res) => {
  void youtubeChannelSyncHandler(req, res);
});

app.get('/api/youtube-search', (req, res) => {
  void youtubeSearchHandler(req, res);
});

app.get('/api/share', (req, res) => {
  void shareHandler(req, res);
});

// Spotify OAuth 2.0 PKCE popup callback route (static HTML, zero server-side query interpolation)
const SPOTIFY_CALLBACK_HTML = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Lisphere · Spotify Bağlantısı</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #09090b;
        color: #f6f5f1;
        font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", sans-serif;
        text-align: center;
        padding: 24px;
      }
      .card {
        max-width: 340px;
        padding: 22px 26px;
        border-radius: 20px;
        background: rgba(20, 19, 17, 0.92);
        border: 1px solid rgba(243, 226, 196, 0.16);
      }
      strong { color: #f3e2c4; }
      p { margin: 8px 0 0; font-size: 13px; color: rgba(246, 245, 241, 0.62); }
    </style>
  </head>
  <body>
    <div class="card">
      <strong>Spotify bağlantısı tamamlanıyor...</strong>
      <p>Bu pencere otomatik olarak kapanacak.</p>
    </div>
    <script>
      (function () {
        var params = new URLSearchParams(window.location.search);
        var code = params.get('code') || '';
        var state = params.get('state') || '';
        var error = params.get('error') || '';
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(
              { type: 'LISPHERE_SPOTIFY_AUTH_CALLBACK', code: code, state: state, error: error },
              window.location.origin
            );
          } catch (e) {}
          window.close();
        } else if (code && state) {
          var next = new URLSearchParams();
          next.set('spotify_code', code);
          next.set('spotify_state', state);
          window.location.replace('/?' + next.toString());
        } else {
          window.location.replace('/');
        }
      })();
    </script>
  </body>
</html>`;

app.get(['/auth/spotify/callback', '/auth/spotify/callback/'], (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(SPOTIFY_CALLBACK_HTML);
});

const sendLegalPage = (filename: 'privacy.html' | 'terms.html', res: express.Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  const prodPath = path.join(__dirname, 'dist', filename);
  const publicPath = path.join(__dirname, 'public', filename);
  res.sendFile(prodPath, (err) => {
    if (err) {
      res.sendFile(publicPath, (pubErr) => {
        if (pubErr) {
          res.status(404).send('Belge bulunamadı.');
        }
      });
    }
  });
};

app.get(['/privacy', '/privacy/'], (_req, res) => sendLegalPage('privacy.html', res));
app.get(['/terms', '/terms/'], (_req, res) => sendLegalPage('terms.html', res));

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Content-hashed Vite bundles are immutable; sw.js and HTML entrypoints must revalidate
    app.use(
      '/assets',
      express.static(path.join(__dirname, 'dist', 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(path.join(__dirname, 'dist'), {
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      const indexPath = path.join(__dirname, 'dist', 'index.html');
      res.sendFile(indexPath, (err) => {
        if (err) {
          res
            .status(200)
            .send(
              '<!doctype html><html lang="tr"><head><title>Lisphere</title></head><body>Lisphere yükleniyor...</body></html>'
            );
        }
      });
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Lisphere server listening on port ${port}`);
    });
  }
}

void startServer();

export default app;
