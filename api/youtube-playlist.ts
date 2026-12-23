import {
  extractPlaylistId,
  getQueryParam,
  resolveYouTubePlaylist,
  sendJsonResponse,
} from './_lib/youtubeServerResolver.js';

export default async function handler(req: any, res: any) {
  try {
    const rawInput = getQueryParam(req, 'list') || getQueryParam(req, 'url');
    if (!rawInput) {
      return sendJsonResponse(res, 400, { error: 'Missing playlist URL or list ID' });
    }

    const playlistId = extractPlaylistId(rawInput);
    if (!playlistId) {
      return sendJsonResponse(res, 400, { error: 'Geçersiz YouTube Music çalma listesi formatı.' });
    }

    const playlist = await resolveYouTubePlaylist(playlistId);
    return sendJsonResponse(res, 200, { playlist });
  } catch (err: unknown) {
    console.warn('Playlist resolver notice:', err);
    return sendJsonResponse(res, 500, { error: 'Çalma listesi çözümlenemedi.' });
  }
}
