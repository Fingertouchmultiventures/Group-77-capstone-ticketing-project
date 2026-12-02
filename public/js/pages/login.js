import { api, setSession } from '../api.js';
import { $, renderShell, errorBox } from '../ui.js';

renderShell('login');

const next = new URLSearchParams(location.search).get('next');
const HOME = { attendee: '/', organizer: '/organizer.html', staff: '/checkin.html' };

function done(result) {
  setSession(result);
  // Only follow a next link that stays on this site.
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : HOME[result.user.role];
  location.href = safe;
}

async function submit(form, errorSlot, call) {
  errorSlot.replaceChildren();
  const btn = form.querySelector('button');
  btn.disabled = true;
  try { done(await call()); } catch (err) { errorSlot.replaceChildren(errorBox(err)); btn.disabled = false; }
}

$('#login').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, $('#l-error'), () => api('POST', '/api/auth/login', { email: $('#l-email').value, password: $('#l-password').value }));
});
$('#signup').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, $('#s-error'), () => api('POST', '/api/auth/signup', {
    name: $('#s-name').value, email: $('#s-email').value, password: $('#s-password').value, role: $('#s-role').value,
  }));
});
