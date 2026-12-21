import { timingSafeEqual } from 'node:crypto';
import { handleError, HttpError, readData, readJsonBody, sendJson } from './_lib.js';
import { requireSiteSession } from './_site-access.js';

export function createJourneyHandler(loadStory = readData, getPassword = () => process.env.JOURNEY_PASSWORD) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      const expected = getPassword();
      if (!expected) throw new HttpError(503, 'Phim hành trình chưa được đặt mật khẩu.');
      const body = await readJsonBody(req);
      const password = Buffer.from(typeof body?.password === 'string' ? body.password : '');
      const secret = Buffer.from(expected);
      if (password.length !== secret.length || !timingSafeEqual(password, secret)) {
        throw new HttpError(401, 'Mật khẩu chưa đúng.');
      }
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
