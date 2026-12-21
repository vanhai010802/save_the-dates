import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { hashSitePassword } from '../server/site-session.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = resolve(root, '.env.local'), passwordPath = resolve(root, '.site-access.local.txt');
let existing = '';
try { existing = await readFile(envPath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (/^SITE_PASSWORD_HASH=.+$/m.test(existing) && /^SITE_SESSION_SECRET=.+$/m.test(existing) && !process.argv.includes('--rotate')) {
  console.log('Site access is already configured in .env.local; existing credentials were preserved.');
} else {
  const password = randomBytes(16).toString('base64url');
  const hash = await hashSitePassword(password), secret = randomBytes(32).toString('base64url');
  const cleaned = existing.replace(/^SITE_(?:PASSWORD_HASH|SESSION_SECRET)=.*(?:\r?\n|$)/gm, '').trimEnd();
  const values = `SITE_PASSWORD_HASH=${hash}\nSITE_SESSION_SECRET=${secret}\n`;
  // No secret is printed. Both files are ignored by Git and Vercel uploads.
  await writeFile(passwordPath, `Mật khẩu vào trang: ${password}\n\nChỉ lưu trên máy của bạn. Không đưa file này lên Git hoặc Vercel.\n`, {mode:0o600});
  await writeFile(envPath, (cleaned ? cleaned + '\n\n' : '') + values, {mode:0o600});
  console.log('Configured server credentials in .env.local. Your generated password is in .site-access.local.txt.');
}
