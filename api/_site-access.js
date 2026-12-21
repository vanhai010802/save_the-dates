import { HttpError } from './_lib.js';
import { verifySiteSession } from '../server/site-session.js';

export function secureSiteRequest(req) {
  return !!process.env.VERCEL || req.headers?.['x-forwarded-proto'] === 'https' || /^https:/.test(req.url || '');
}

export async function requireSiteSession(req) {
  let valid;
  try { valid = await verifySiteSession(req.headers?.cookie, secureSiteRequest(req)); }
  catch { throw new HttpError(503, 'Trang đang được thiết lập quyền truy cập.', 'SITE_ACCESS_NOT_CONFIGURED'); }
  if (!valid) throw new HttpError(401, 'Vui lòng nhập mật khẩu để xem trang.', 'SITE_LOGIN_REQUIRED');
}
