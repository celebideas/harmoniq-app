import {
  getQueryParam,
  resolveYouTubeSearchVideoId,
  sendJsonResponse,
} from './_lib/youtubeServerResolver.js';

export default async function handler(req: any, res: any) {
  try {
    const q = getQueryParam(req, 'q');
    if (!q) {
      return sendJsonResponse(res, 400, { error: 'Missing query parameter q' });
    }

    const videoId = await resolveYouTubeSearchVideoId(q);
    return sendJsonResponse(res, 200, { videoId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : undefined;
    return sendJsonResponse(res, 200, { videoId: null, fallbackNotice: message });
  }
}
