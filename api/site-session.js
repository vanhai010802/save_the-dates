import { HttpError, sendJson, handleError } from './_lib.js';
import { secureSiteRequest } from './_site-access.js';
import { checkSitePassword, issueSiteSession, siteCookie, verifySiteSession, siteCredentials } from '../server/site-session.js';
import { siteLoginLimit } from '../server/site-rate-limit.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const secure = secureSiteRequest(req);
    if (req.method === 'GET') {
      const authenticated = await verifySiteSession(req.headers?.cookie, secure);
      return sendJson(res, authenticated ? 200 : 401, {authenticated});
    }
    if (!['POST','DELETE'].includes(req.method)) throw new HttpError(405, 'Method not allowed');
    const host = req.headers.host, origin = req.headers.origin;
    if (!host || origin !== `${secure ? 'https' : 'http'}://${host}` || req.headers['sec-fetch-site'] === 'cross-site') {
      throw new HttpError(403, 'Yêu cầu không hợp lệ. Hãy mở lại trang đăng nhập.');
    }
    if (req.method === 'DELETE') {
      res.setHeader('Set-Cookie', siteCookie('', secure, true));
      return sendJson(res, 200, {ok:true});
    }
    siteCredentials();
    // Vercel overwrites this header with the connecting client's IP.
    const ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] : req.socket?.remoteAddress;
    const limit = await siteLoginLimit(String(ip || 'unknown').split(',')[0].trim());
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      throw new HttpError(429, 'Bạn đã thử nhiều lần. Vui lòng chờ một lúc rồi nhập lại.');
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Yêu cầu không hợp lệ.');
    let body = req.body;
    if (!body || typeof body !== 'object') {
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) throw new HttpError(413, 'Yêu cầu quá dài.');
        chunks.push(chunk);
      }
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { throw new HttpError(400, 'Yêu cầu không hợp lệ.'); }
    }
    if (!(await checkSitePassword(body.password))) throw new HttpError(401, 'Mật khẩu chưa đúng. Bạn thử lại nhé.');
    res.setHeader('Set-Cookie', siteCookie(await issueSiteSession(), secure));
    sendJson(res, 200, {ok:true});
  } catch (error) {
    if (error.message === 'SITE_ACCESS_NOT_CONFIGURED') return sendJson(res, 503, {error:'Trang đang được thiết lập quyền truy cập.'});
    handleError(res, error);
  }
}
