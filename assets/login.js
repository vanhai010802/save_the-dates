import { passwordPeek } from './password-peek.js';
const form = document.getElementById('site-login'), input = document.getElementById('site-password');
const button = document.getElementById('login-submit'), error = document.getElementById('login-error');
const mask = passwordPeek(input, document.getElementById('site-password-preview'));
const candidate = new URLSearchParams(location.search).get('next') || '/';
let target = '/';
try {
  const url = new URL(candidate, location.origin);
  if (url.origin === location.origin && candidate.startsWith('/') && !/[\\\u0000-\u0020]/.test(candidate) && !/^\/(?:login(?:\.html)?|api)(?:\/|$)/.test(url.pathname)) target = url.pathname + url.search + url.hash;
} catch {}
form.addEventListener('submit', async event => {
  event.preventDefault(); mask(); error.textContent = ''; button.disabled = true;
  try {
    const response = await fetch('/api/site-session', {
      method:'POST', credentials:'same-origin', cache:'no-store',
      headers:{'content-type':'application/json'}, body:JSON.stringify({password:input.value}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Chưa mở được trang. Bạn thử lại nhé.');
    input.value = ''; mask();
    location.replace(target);
  } catch (cause) { error.textContent = cause.message || 'Chưa kết nối được. Bạn thử lại nhé.'; input.focus(); }
  finally { button.disabled = false; }
});
