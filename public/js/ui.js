// Small helpers shared by every page: building DOM safely, the header and
// footer, dates, money, toasts and countdowns. Text is always set with
// textContent, never innerHTML, so event titles and names cannot inject markup.
import { getSession, clearSession } from './api.js';

export function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const clear = (node) => { node.replaceChildren(); return node; };

export function formatNaira(kobo) {
  if (kobo === 0) return 'Free';
  const naira = Math.floor(kobo / 100);
  const rest = kobo % 100;
  return '₦' + naira.toLocaleString('en-NG') + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });
export function formatDateTime(iso) {
  const d = new Date(iso);
  return `${dateFmt.format(d)}, ${timeFmt.format(d).toLowerCase()} WAT`;
}
export const formatDate = (iso) => dateFmt.format(new Date(iso));

// <input type="datetime-local"> wants local time without a zone.
export function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toast(message, kind = 'info') {
  let region = $('#toasts');
  if (!region) {
    region = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' });
    document.body.append(region);
  }
  const node = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
  region.append(node);
  setTimeout(() => node.remove(), 5000);
}

// Count down to an ISO time inside `node`. Calls onDone once at zero.
const timers = new Set();
export function countdown(node, iso, onDone) {
  const tick = () => {
    const left = Date.parse(iso) - Date.now();
    if (left <= 0) {
      node.textContent = '0:00';
      clearInterval(id);
      timers.delete(id);
      if (onDone) onDone();
      return;
    }
    const total = Math.ceil(left / 1000);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    node.textContent = hrs ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${mins}:${String(secs).padStart(2, '0')}`;
  };
  const id = setInterval(tick, 1000);
  timers.add(id);
  tick();
}
export function stopCountdowns() {
  timers.forEach((id) => clearInterval(id));
  timers.clear();
}

export const STATUS_LABEL = {
  pending: 'Awaiting payment', paid: 'Paid', checked_in: 'Checked in', cancelled: 'Cancelled', expired: 'Expired',
};

export function statusBadge(status) {
  return h('span', { class: `badge badge-${status}` }, STATUS_LABEL[status] || status);
}

// A decorative cover for an event, drawn with CSS (no image downloads).
const COVER = {
  Music: 'music', 'Food & drink': 'food', Technology: 'tech', 'Art & culture': 'art', Markets: 'market',
  Sports: 'sports', Faith: 'faith', Education: 'edu', Other: 'other',
};
// Cover pictures: the first five are photos or posters (.jpg), the rest are drawn (.svg).
const PHOTOS = new Set(['aso-oke', 'johnny-drille', 'dele-omo-woli', 'magic-christmas', 'water-play']);
// Logos and posters are shown whole on a plain background instead of being cropped.
const SHOWN_WHOLE = new Set(['aso-oke', 'dele-omo-woli']);
// Where each photo is focused when it is cropped to a wide banner. Set in script because the page's CSP forbids style attributes.
const FOCUS = { 'johnny-drille': 'center 78%', 'magic-christmas': 'center 35%', 'water-play': 'center 22%' };
export const focusPhoto = (img, art) => { if (FOCUS[art]) img.style.objectPosition = FOCUS[art]; return img; };
export const coverSrc = (art) => `/img/covers/${encodeURIComponent(art)}.${PHOTOS.has(art) ? 'jpg' : 'svg'}`;
export function cover(category, className = '', art = null) {
  const whole = art && SHOWN_WHOLE.has(art) ? ` cover-whole cover-whole-${art}` : '';
  const picture = art ? focusPhoto(h('img', { class: 'cover-img', src: coverSrc(art), alt: '', loading: 'lazy' }), art) : null;
  return h('div', { class: `cover cover-${COVER[category] || 'other'} ${className}${whole}`.trim(), 'aria-hidden': 'true' },
    picture, h('span', { class: 'cover-chip' }, category));
}

export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint && h('span', { class: 'hint' }, hint));
}

export function errorBox(err) {
  return h('p', { class: 'form-error', role: 'alert' }, err && err.message ? err.message : String(err));
}

// ---- page shell: header, nav and footer
export function renderShell(active) {
  const session = getSession();
  const user = session && session.user;
  const link = (href, text, key) => h('a', { href, class: 'nav-link', 'aria-current': active === key ? 'page' : false }, text);

  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    link('/', 'Explore events', 'home'),
    user && user.role === 'attendee' && link('/tickets.html', 'My tickets', 'tickets'),
    user && user.role === 'organizer' && link('/organizer.html', 'My events', 'organizer'),
    user && (user.role === 'staff' || user.role === 'organizer') && link('/checkin.html', 'Door check-in', 'checkin'));

  const account = user
    ? h('div', { class: 'account' },
      h('span', { class: 'account-name' }, user.name, h('small', {}, ` · ${user.role}`)),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { clearSession(); location.href = '/'; } }, 'Sign out'))
    : h('a', { class: 'btn btn-primary', href: `/login.html?next=${encodeURIComponent(location.pathname + location.search)}` }, 'Sign in');

  const header = h('header', { class: 'site-header' },
    h('div', { class: 'wrap header-row' },
      h('a', { class: 'brand', href: '/', 'aria-label': 'Group 77 Event Ticketing home' },
        h('span', { class: 'brand-mark' }, '77'), h('span', { class: 'brand-name' }, 'Group 77'), h('span', { class: 'brand-sub' }, 'Event Ticketing')),
      nav, account));

  const footer = h('footer', { class: 'site-footer' },
    h('div', { class: 'wrap footer-row' },
      h('span', {}, 'Group 77 Event Ticketing'),
      h('span', { class: 'muted' }, 'Course capstone · Mock payments · No real money moves')));

  document.body.prepend(header);
  document.body.append(footer);
  return user;
}
