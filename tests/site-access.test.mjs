import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
import middleware from '../middleware.js';
import login from '../api/site-session.js';
import data from '../api/data.js';
import adminAuth from '../api/auth.js';
import unlock from '../api/unlock.js';
import config from '../api/config.js';
import milestones from '../api/milestones.js';
import media from '../api/media.js';
import journey from '../api/journey.js';
import upload from '../api/blob-upload.js';
import { hashSitePassword, checkSitePassword, issueSiteSession, verifySiteSession, siteCookie, safeReturnPath, SESSION_SECONDS } from '../server/site-session.js';
import { siteLoginLimit } from '../server/site-rate-limit.js';

const password = 'test-only-viewer-password';
const envKeys = ['SITE_PASSWORD_HASH','SITE_SESSION_SECRET','VERCEL','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN'];
const saved = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
let token;
before(async () => {
  envKeys.forEach(key => delete process.env[key]);
  process.env.SITE_PASSWORD_HASH = await hashSitePassword(password);
  process.env.SITE_SESSION_SECRET = 'test-only-signing-secret-at-least-32-bytes';
  token = await issueSiteSession();
});
after(() => {
  for (const key of envKeys) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
});
const response = () => ({
  headers:{}, statusCode:200,
  setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
  status(code) { this.statusCode = code; return this; },
  end(body) { this.data = JSON.parse(body); },
});
const loginRequest = (method = 'POST', body = {password}) => ({
  method, body, url:'/api/site-session', socket:{remoteAddress:'login-test'},
  headers:{host:'localhost', origin:'http://localhost', 'content-type':'application/json'},
});

test('password is verified by server hash; signed sessions expire and rotate with credentials', async () => {
  assert.equal(await checkSitePassword(password), true);
  assert.equal(await checkSitePassword('wrong'), false);
  assert.equal(await verifySiteSession(`__Host-story_session=${token}`), true);
  assert.equal(await verifySiteSession(`story_session=${token}`), false, 'production ignores insecure cookie name');
  assert.equal(await verifySiteSession(`__Host-story_session=${token}; __Host-story_session=duplicate`), false);
  assert.equal(await verifySiteSession(`__Host-story_session=${token}`, true, process.env, Date.now() + (SESSION_SECONDS + 1) * 1000), false);
  const changed = {...process.env, SITE_PASSWORD_HASH:await hashSitePassword('changed')};
  assert.equal(await verifySiteSession(`__Host-story_session=${token}`, true, changed), false, 'password rotation revokes old sessions');
  const wrongAudience = await new SignJWT({credentialVersion:'test'}).setProtectedHeader({alg:'HS256'})
    .setIssuer('save-the-dates').setAudience('other-app').setIssuedAt().setExpirationTime('1h')
    .sign(new TextEncoder().encode(process.env.SITE_SESSION_SECRET));
  assert.equal(await verifySiteSession(`__Host-story_session=${wrongAudience}`), false);
  assert.match(siteCookie(token), /; HttpOnly; SameSite=Lax; Secure$/);
  assert.doesNotMatch(siteCookie(token), /Max-Age/, 'cookie is a browser-session cookie');
});

test('anonymous page, API, raw media, backup JSON and image optimizer requests are all gated', async () => {
  const pages = ['/', '/our-story', '/index.html', '/anniversary.html', '/admin'];
  for (const path of pages) {
    const res = await middleware(new Request('https://story.test' + path));
    assert.equal(res.status, 303, path);
    assert.equal(new URL(res.headers.get('location')).pathname, '/login');
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  const resources = ['/api/data','/api/media?key=avatars/a.jpg','/api/journey','/assets/recovery-story.json','/assets/montage/08-IMG_8438.mp4','/assets/montage/12-IMG_8501.mp4','/assets/montage/manifest.json','/_vercel/image?url=/assets/montage/a.jpg','/version.json'];
  for (const path of resources) {
    const anonymous = await middleware(new Request('https://story.test' + path));
    assert.equal(anonymous.status, 401, path);
    assert.equal((await anonymous.json()).code, 'SITE_LOGIN_REQUIRED');
    const authorized = await middleware(new Request('https://story.test' + path, {headers:{cookie:`__Host-story_session=${token}`}}));
    assert.equal(authorized.headers.get('x-middleware-next'), '1', path);
  }
  for (const path of ['/login.html','/assets/login.js','/assets/login.css','/assets/password-peek.js','/api/site-session']) {
    const res = await middleware(new Request('https://story.test' + path));
    assert.equal(res.headers.get('x-middleware-next'), '1', path);
  }
});

test('missing server configuration fails closed, with no automatic public fallback', async () => {
  const hash = process.env.SITE_PASSWORD_HASH;
  try {
    delete process.env.SITE_PASSWORD_HASH;
    const res = await middleware(new Request('https://story.test/assets/recovery-story.json'));
    assert.equal(res.status, 503);
    const auth = response(); await login(loginRequest(), auth);
    assert.equal(auth.statusCode, 503);
    assert.equal(auth.headers['set-cookie'], undefined);
  } finally { process.env.SITE_PASSWORD_HASH = hash; }
});

test('data, unlock and admin APIs independently require a viewer session before any data/storage operation', async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('must not read any storage before login'); };
  try {
    for (const handler of [data, adminAuth, unlock, config, milestones, media, journey]) {
      const res = response(); await handler({method:'POST',headers:{'x-admin-password':'anything'}}, res);
      assert.equal(res.statusCode, 401);
      assert.equal(res.data.code, 'SITE_LOGIN_REQUIRED');
      assert.equal(res.data.config, undefined);
      assert.equal(res.data.milestones, undefined);
    }
    const result = response();
    await upload({method:'POST',headers:{'x-admin-password':'anything'},body:{action:'prepare'}},result);
    assert.equal(result.statusCode, 401, 'R2 upload authorization requires a viewer session as well as admin');
  } finally { globalThis.fetch = oldFetch; }
});

test('login issues only an HttpOnly cookie, rejects incorrect passwords and cross-site requests, and clears on logout', async () => {
  const wrong = response(); await login(loginRequest('POST', {password:'wrong'}), wrong);
  assert.equal(wrong.statusCode, 401); assert.equal(wrong.headers['set-cookie'], undefined);
  const cross = loginRequest(); cross.headers.origin = 'https://other.test';
  const rejected = response(); await login(cross, rejected);
  assert.equal(rejected.statusCode, 403);
  const res = response(); await login(loginRequest(), res);
  assert.equal(res.statusCode, 200); assert.deepEqual(res.data, {ok:true});
  assert.match(res.headers['set-cookie'], /^story_session=/);
  assert.match(res.headers['set-cookie'], /HttpOnly/);
  assert.equal(await verifySiteSession(res.headers['set-cookie'].split(';')[0], false), true);
  assert.equal(JSON.stringify(res.data).includes(password), false);
  const session = loginRequest('GET'); session.headers.cookie = res.headers['set-cookie'].split(';')[0];
  const status = response(); await login(session, status);
  assert.deepEqual(status.data, {authenticated:true});
  const logout = response(); await login(loginRequest('DELETE'), logout);
  assert.match(logout.headers['set-cookie'], /Max-Age=0/);
});

test('login rate limits are bounded and expire; return links stay within the site', async () => {
  const now = Date.now();
  for (let i=0;i<10;i++) assert.equal((await siteLoginLimit('rate-test', now)).allowed, true);
  assert.equal((await siteLoginLimit('rate-test', now)).allowed, false);
  assert.equal((await siteLoginLimit('rate-test', now + 600001)).allowed, true);
  for (const value of ['//other.test','/\\other.test','https://other.test','/login','/api/data','/\nother']) assert.equal(safeReturnPath(value), '/');
  assert.equal(safeReturnPath('/our-story?a=1#anniversaries'), '/our-story?a=1#anniversaries');
});
