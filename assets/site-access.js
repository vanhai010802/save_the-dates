// Cookies are managed by the server. No viewer password or session token is
// readable/stored in browser JavaScript, localStorage or sessionStorage.
const button = document.createElement('button');
button.type = 'button'; button.className = 'site-lock'; button.textContent = 'Khóa trang';
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    const response = await fetch('/api/site-session', {method:'DELETE', credentials:'same-origin', cache:'no-store'});
    if (!response.ok) throw new Error('Chưa khóa được trang.');
    sessionStorage.removeItem('admin_pw');
    location.replace('/login');
  } catch { button.textContent = 'Thử khóa lại'; button.disabled = false; }
});
document.body.append(button);
let checking = false;
async function checkSession() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    const response = await fetch('/api/site-session', {cache:'no-store', credentials:'same-origin'});
    if (response.status === 401) {
      const next = location.pathname + location.search + location.hash;
      location.replace('/login?next=' + encodeURIComponent(next));
    }
  } catch { /* Reconnect checks again; protected requests still require a cookie. */ }
  finally { checking = false; }
}
window.addEventListener('pageshow', checkSession);
window.addEventListener('online', checkSession);
document.addEventListener('visibilitychange', checkSession);
setInterval(checkSession, 60000);
void checkSession();
