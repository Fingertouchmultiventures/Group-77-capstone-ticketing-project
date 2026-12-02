import { api, requireRole } from '../api.js';
import { h, $, clear, renderShell, formatDateTime, errorBox, field } from '../ui.js';

const user = requireRole(['staff', 'organizer']);
renderShell('checkin');
const page = $('#page');

const select = h('select', { 'aria-label': 'Event' });
const stats = h('div', { class: 'stat-row' });
const code = h('input', { placeholder: 'Paste or type the ticket code', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
const result = h('div', { 'aria-live': 'assertive' });
const log = h('ul', { class: 'log' });
const video = h('video', { class: 'video', playsinline: true, muted: true });
const camBtn = h('button', { class: 'btn btn-outline', type: 'button' }, 'Scan with camera');
const camNote = h('p', { class: 'hint' });
let busy = false;
let stream = null;
let lastCode = '';
let lastAt = 0;

async function loadEvents() {
  const { events } = await api('GET', '/api/door/events');
  if (!events.length) {
    clear(page).append(h('div', { class: 'card empty' }, h('h3', {}, 'No events to scan for'),
      h('p', {}, user.role === 'staff' ? 'Ask the organizer to assign you to an event.' : 'Publish an event first.')));
    return false;
  }
  events.forEach((e) => select.append(h('option', { value: e.id }, `${e.title} (${formatDateTime(e.startsAt)})`)));
  return true;
}

async function refreshStats() {
  try {
    const s = await api('GET', `/api/door/events/${select.value}/stats`);
    clear(stats).append(
      h('div', { class: 'stat' }, h('b', {}, String(s.admitted)), h('span', {}, 'guests admitted')),
      h('div', { class: 'stat' }, h('b', {}, String(s.expected)), h('span', {}, 'guests expected')),
      h('div', { class: 'stat' }, h('b', {}, String(Math.max(s.expected - s.admitted, 0))), h('span', {}, 'still to arrive')));
  } catch (err) { clear(stats).append(errorBox(err)); }
}

const REASONS = {
  INVALID_TICKET: 'Not a genuine ticket', WRONG_EVENT: 'Wrong event', BOOKING_CANCELLED: 'Cancelled or refunded',
  DUPLICATE_SCAN: 'Already used', NOT_PAID: 'Not paid', FORBIDDEN: 'Not allowed',
};

async function scan(text) {
  const value = text.trim();
  if (!value || busy) return;
  busy = true;
  try {
    const out = await api('POST', '/api/checkin', { eventId: select.value, code: value });
    clear(result).append(h('div', { class: 'scan-result scan-ok' }, h('h2', {}, `Admit ${out.guests} ${out.guests === 1 ? 'guest' : 'guests'}`),
      h('p', {}, `${out.attendee} · ${out.tier} × ${out.quantity}`), h('small', {}, out.reference)));
    addLog(true, `${out.attendee} (${out.guests})`);
    code.value = '';
    refreshStats();
  } catch (err) {
    const extra = err.code === 'DUPLICATE_SCAN' && err.details?.checkedInAt ? ` First used ${formatDateTime(err.details.checkedInAt)}.` : '';
    clear(result).append(h('div', { class: 'scan-result scan-bad' }, h('h2', {}, `Do not admit: ${REASONS[err.code] || 'Rejected'}`), h('p', {}, err.message + extra)));
    addLog(false, REASONS[err.code] || err.message);
  } finally { busy = false; }
}

function addLog(ok, text) {
  log.prepend(h('li', {}, h('span', {}, text), h('span', { class: ok ? 'left-ok' : 'left-none' }, `${ok ? 'Admitted' : 'Rejected'} ${new Date().toLocaleTimeString('en-GB')}`)));
  while (log.children.length > 12) log.lastChild.remove();
}

async function toggleCamera() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; video.hidden = true; camBtn.textContent = 'Scan with camera'; return; }
  if (!('BarcodeDetector' in window)) { camNote.textContent = 'This browser cannot read QR codes from the camera. Paste the code instead, or use Chrome on Android.'; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch { camNote.textContent = 'Camera permission was denied.'; return; }
  const detector = new BarcodeDetector({ formats: ['qr_code'] });
  video.srcObject = stream;
  video.hidden = false;
  await video.play();
  camBtn.textContent = 'Stop camera';
  const loop = async () => {
    if (!stream) return;
    try {
      const found = await detector.detect(video);
      const value = found[0]?.rawValue;
      // Ignore the same code for a few seconds so one QR is not submitted fifty times.
      if (value && (value !== lastCode || Date.now() - lastAt > 4000)) { lastCode = value; lastAt = Date.now(); await scan(value); }
    } catch { /* keep trying */ }
    setTimeout(loop, 300);
  };
  loop();
}

(async () => {
  if (!user) return;
  try {
    if (!(await loadEvents())) return;
    video.hidden = true;
    const form = h('form', { class: 'row', novalidate: true }, h('div', { class: 'grow' }, code), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check in'));
    form.addEventListener('submit', (e) => { e.preventDefault(); scan(code.value); });
    camBtn.addEventListener('click', toggleCamera);
    select.addEventListener('change', () => { clear(result); refreshStats(); });
    clear(page).append(
      h('div', { class: 'grid-2' },
        h('div', { class: 'card stack' }, field('Event at this door', select), stats, form, h('div', { class: 'row' }, camBtn), camNote, video, result),
        h('div', { class: 'card' }, h('h3', {}, 'Recent scans'), log)));
    refreshStats();
    code.focus();
  } catch (err) { clear(page).append(errorBox(err)); }
  finally { page.setAttribute('aria-busy', 'false'); }
})();
