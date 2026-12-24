import { createHmac, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_SECONDS = 8 * 60 * 60;
const issuer = 'save-the-dates', audience = 'story-viewer';

export function siteCredentials(env = process.env) {
  const login = env.LOGIN_KEY || '', secret = env.SITE_SESSION_SECRET || '';
  if (!login.trim() || Buffer.byteLength(login) > 1024 || Buffer.byteLength(secret) < 32) {
    throw new Error('SITE_ACCESS_NOT_CONFIGURED');
  }
  // Bind sessions to the current login without exposing a password digest in the JWT.
  const version = createHmac('sha256', secret).update(login).digest('hex');
  return { key: new TextEncoder().encode(secret), version };
}

export async function checkSitePassword(password, env = process.env) {
  siteCredentials(env);
  if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024) return false;
  const actual = Buffer.from(password), expected = Buffer.from(env.LOGIN_KEY);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function issueSiteSession(env = process.env, now = Date.now()) {
  const {key, version} = siteCredentials(env), seconds = Math.floor(now / 1000);
  return new SignJWT({ credentialVersion: version }).setProtectedHeader({alg:'HS256', typ:'JWT'})
    .setIssuer(issuer).setAudience(audience).setIssuedAt(seconds).setExpirationTime(seconds + SESSION_SECONDS)
    .sign(key);
}

export const siteCookieName = (secure = true) => secure ? '__Host-story_session' : 'story_session';

export async function verifySiteSession(cookieHeader, secure = true, env = process.env, now = Date.now()) {
  const {key, version} = siteCredentials(env);
  const name = siteCookieName(secure);
  const matches = String(cookieHeader || '').split(';').map(item => item.trim()).filter(item => item.startsWith(name + '='));
  if (matches.length !== 1) return false;
  const token = matches[0].slice(name.length + 1);
  if (!token || token.length > 2048) return false;
  try {
    const {payload} = await jwtVerify(token, key, {
      algorithms:['HS256'], issuer, audience, maxTokenAge: SESSION_SECONDS,
      currentDate: new Date(now), requiredClaims:['iat','exp','credentialVersion'],
    });
    return payload.credentialVersion === version;
  } catch { return false; }
}

export function siteCookie(token, secure = true, clear = false) {
  // A browser-session cookie; the signed session also expires after eight hours.
  return `${siteCookieName(secure)}=${clear ? '' : token}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${clear ? '; Max-Age=0' : ''}`;
}

export function safeReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/';
  try {
    const parsed = new URL(value, 'https://story.invalid');
    if (parsed.origin !== 'https://story.invalid' || /^\/(?:login(?:\.html)?|api)(?:\/|$)/.test(parsed.pathname)) return '/';
    return parsed.pathname + parsed.search + parsed.hash;
  } catch { return '/'; }
}
