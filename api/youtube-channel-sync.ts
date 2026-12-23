import {
  getQueryParam,
  resolveYouTubeChannelPlaylists,
  sendJsonResponse,
} from './_lib/youtubeServerResolver.js';

export default async function handler(req: any, res: any) {
  try {
    const rawHandle = getQueryParam(req, 'handle') || getQueryParam(req, 'q');
    if (!rawHandle) {
      return sendJsonResponse(res, 400, { error: 'Kullanıcı adı veya kanal bağlantısı gerekli.' });
    }

    let result: { channelTitle: string; playlistIds: string[] };
    try {
      result = await resolveYouTubeChannelPlaylists(rawHandle);
    } catch (validationErr: unknown) {
      const msg =
        validationErr instanceof Error
          ? validationErr.message
          : 'Geçersiz YouTube kanal bağlantısı.';
      return sendJsonResponse(res, 400, { error: msg, playlistIds: [] });
    }

    return sendJsonResponse(res, 200, result);
  } catch {
    return sendJsonResponse(res, 500, { error: 'Kanal taranamadı.', playlistIds: [] });
  }
}
