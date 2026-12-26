import { handleError, HttpError, readData, sendJson } from './_lib.js';
import { requireSiteSession } from './_site-access.js';

export function createJourneyHandler(loadStory = readData) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      const { config, milestones } = await loadStory();
      sendJson(res, 200, { config: { anniversary_montage: config?.anniversary_montage }, milestones });
    } catch (error) {
      handleError(res, error);
    }
  };
}

const journeyHandler = createJourneyHandler();
export default async function handler(req, res) {
  try { await requireSiteSession(req); }
  catch (error) { handleError(res, error); return; }
  return journeyHandler(req, res);
}
