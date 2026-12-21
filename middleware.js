import { next, rewrite } from '@vercel/functions';
import { verifySiteSession, safeReturnPath } from './server/site-session.js';

export const config = {runtime:'nodejs', matcher:'/:path*'};
const publicPaths = new Set(['/login','/login.html','/assets/login.js','/assets/login.css','/assets/password-peek.js','/api/site-session']);

export default async function middleware(request) {
  const url = new URL(request.url);
  const headers = {'Cache-Control':'private, no-store', 'Vary':'Cookie', 'X-Content-Type-Options':'nosniff'};
  if (url.pathname === '/login') return rewrite(new URL('/login.html', url), {headers});
  if (publicPaths.has(url.pathname)) return next({headers});
  // Blob's signed server callback has no browser cookie. The SDK authenticates
  // callbacks; issuing upload tokens additionally checks the viewer session.
  if (url.pathname === '/api/blob-upload' && request.method === 'POST') return next({headers});
  let valid;
  try { valid = await verifySiteSession(request.headers.get('cookie'), url.protocol === 'https:'); }
  catch { return new Response('Trang đang được thiết lập quyền truy cập.', {status:503, headers}); }
  if (valid) return next({headers});
  if (request.method === 'GET' && (request.headers.get('sec-fetch-dest') === 'document' || ['/', '/our-story', '/index.html', '/anniversary.html', '/admin', '/admin.html'].includes(url.pathname))) {
    const target = new URL('/login', url);
    target.searchParams.set('next', safeReturnPath(url.pathname + url.search));
    return new Response(null, {status:303, headers:{...headers, Location:target.href}});
  }
  return Response.json({error:'Vui lòng nhập mật khẩu để xem trang.', code:'SITE_LOGIN_REQUIRED'}, {status:401, headers});
}
