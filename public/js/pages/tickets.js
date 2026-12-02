import { api, requireRole } from '../api.js';
import { h, $, clear, renderShell, formatNaira, formatDateTime, statusBadge, countdown, stopCountdowns, errorBox, toast } from '../ui.js';
import { checkoutPanel } from '../checkout.js';
import { qrSvg } from '../qr.js';

const user = requireRole(['attendee']);
renderShell('tickets');
const page = $('#page');

async function load() {
  if (!user) return;
  stopCountdowns();
  try {
    const [b, w] = await Promise.all([api('GET', '/api/bookings'), api('GET', '/api/waitlist')]);
    render(b.bookings, w.entries);
  } catch (err) { clear(page).append(errorBox(err)); }
  finally { page.setAttribute('aria-busy', 'false'); }
}

function render(bookings, entries) {
  clear(page);
  const live = bookings.filter((b) => ['pending', 'paid', 'checked_in'].includes(b.status));
  const past = bookings.filter((b) => !['pending', 'paid', 'checked_in'].includes(b.status));

  const offers = entries.filter((e) => e.status === 'offered');
  const waiting = entries.filter((e) => e.status === 'waiting');
  if (offers.length || waiting.length) {
    page.append(h('h2', {}, 'Waitlist'));
    const list = h('div', { class: 'stack' });
    offers.forEach((o) => list.append(offerCard(o)));
    waiting.forEach((w) => list.append(waitingCard(w)));
    page.append(list);
  }

  page.append(h('h2', {}, 'Your tickets'));
  if (!live.length) page.append(h('div', { class: 'card empty' }, h('p', {}, 'No bookings yet.'), h('a', { class: 'btn btn-primary', href: '/' }, 'Find an event')));
  else page.append(h('div', { class: 'stack' }, live.map(bookingCard)));

  if (past.length) {
    page.append(h('h2', {}, 'History'));
    page.append(h('div', { class: 'stack' }, past.map(bookingCard)));
  }
}

function offerCard(o) {
  const clock = h('span', { class: 'clock' }, '');
  const msg = h('div', { 'aria-live': 'polite' });
  const slot = h('div', {});
  const accept = h('button', { class: 'btn btn-primary', type: 'button' }, 'Accept seat');
  const decline = h('button', { class: 'btn btn-quiet', type: 'button' }, 'No thanks');
  accept.addEventListener('click', async () => {
    accept.disabled = true;
    try {
      const { booking } = await api('POST', `/api/waitlist/${o.id}/accept`);
      const full = await api('GET', `/api/bookings/${booking.reference}`);
      clear(slot).append(await checkoutPanel(full, { onPaid: () => { toast('Payment received. Your ticket is ready.', 'ok'); load(); }, onGone: () => load() }));
      accept.hidden = true; decline.hidden = true;
    } catch (err) { accept.disabled = false; msg.replaceChildren(errorBox(err)); if (err.code === 'OFFER_EXPIRED') setTimeout(load, 1500); }
  });
  decline.addEventListener('click', async () => {
    try { await api('DELETE', `/api/waitlist/${o.id}`); load(); } catch (err) { msg.replaceChildren(errorBox(err)); }
  });
  countdown(clock, o.offerExpiresAt, () => setTimeout(load, 1200));
  return h('article', { class: 'card offer stack' },
    h('h3', {}, 'A seat opened up!'),
    h('p', {}, `${o.eventTitle} · ${o.tierName} × ${o.quantity}. It is held for you for `, clock, '.'),
    h('div', { class: 'row' }, accept, decline), msg, slot);
}

function waitingCard(w) {
  const leave = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Leave waitlist');
  leave.addEventListener('click', async () => { try { await api('DELETE', `/api/waitlist/${w.id}`); load(); } catch (err) { toast(err.message, 'error'); } });
  return h('article', { class: 'card' },
    h('div', { class: 'booking-top' },
      h('div', {}, h('h3', {}, w.eventTitle), h('span', { class: 'muted' }, `${w.tierName} × ${w.quantity}`)),
      h('div', {}, h('span', { class: 'badge badge-pending' }, `Waitlist: number ${w.position}`))),
    h('p', { class: 'hint' }, 'You will be offered a seat, in order, when one frees up.'), leave);
}

function bookingCard(b) {
  const extra = h('div', { class: 'stack' });
  const actions = h('div', { class: 'row' });

  if (b.status === 'pending') {
    const pay = h('button', { class: 'btn btn-primary btn-small', type: 'button' }, 'Pay now');
    pay.addEventListener('click', async () => {
      pay.disabled = true;
      clear(extra).append(await checkoutPanel(b, { onPaid: () => { toast('Payment received.', 'ok'); load(); }, onGone: () => setTimeout(load, 2000) }));
    });
    actions.append(pay);
  }
  if (b.status === 'paid' || b.status === 'checked_in') {
    const show = h('button', { class: 'btn btn-accent btn-small', type: 'button' }, 'Show QR ticket');
    show.addEventListener('click', async () => {
      if (extra.firstChild && extra.firstChild.classList.contains('qr-box')) { clear(extra); return; }
      try {
        const { code } = await api('GET', `/api/bookings/${b.reference}/ticket`);
        clear(extra).append(h('div', { class: 'qr-box' }, qrSvg(code, { scale: 6, label: `QR code for ${b.reference}` }),
          h('span', { class: 'ref' }, b.reference), h('span', { class: 'code-text' }, code),
          h('span', { class: 'hint' }, 'Show this at the door. It works once.')));
      } catch (err) { extra.replaceChildren(errorBox(err)); }
    });
    actions.append(show, h('button', { class: 'btn btn-outline btn-small', type: 'button', onclick: () => printReceipt(b) }, 'Print receipt'));
  }
  if (b.status === 'paid' || b.status === 'pending') {
    const cancel = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Cancel booking');
    cancel.addEventListener('click', () => confirmCancel(b, extra));
    actions.append(cancel);
  }

  const details = [`${b.tierName} × ${b.quantity}`, b.admits > 1 ? `${b.guests} guests` : null, formatNaira(b.amountKobo)].filter(Boolean);
  return h('article', { class: 'card booking' },
    h('div', { class: 'booking-top' },
      h('div', {}, h('h3', {}, b.eventTitle), h('div', { class: 'event-date' }, formatDateTime(b.eventStartsAt)), h('div', { class: 'event-venue' }, [b.eventVenue, b.eventCity].filter(Boolean).join(' · '))),
      h('div', {}, statusBadge(b.status), ' ', h('div', { class: 'ref' }, b.reference))),
    h('p', {}, details.join(' · ')),
    b.status === 'cancelled' && b.paidAt && h('p', { class: 'muted' }, b.refundKobo ? `Refunded ${formatNaira(b.refundKobo)}.` : 'No refund: it was too close to the event.'),
    b.status === 'checked_in' && h('p', { class: 'muted' }, `Checked in ${formatDateTime(b.checkedInAt)}.`),
    actions, extra);
}

async function confirmCancel(b, slot) {
  try {
    const preview = await api('GET', `/api/bookings/${b.reference}/refund-preview`);
    const yes = h('button', { class: 'btn btn-danger btn-small', type: 'button' }, 'Yes, cancel');
    const no = h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => clear(slot) }, 'Keep booking');
    yes.addEventListener('click', async () => {
      yes.disabled = true;
      try { await api('POST', `/api/bookings/${b.reference}/cancel`); toast('Booking cancelled.', 'ok'); load(); }
      catch (err) { yes.disabled = false; slot.append(errorBox(err)); }
    });
    clear(slot).append(h('div', { class: 'confirm stack' },
      h('strong', {}, b.status === 'paid'
        ? (preview.refundKobo ? `You will get ${formatNaira(preview.refundKobo)} back (${preview.percent}%).` : 'No refund is due: the event is less than 2 days away.')
        : 'Nothing has been charged. The seats will be released.'),
      b.status === 'paid' && h('span', { class: 'hint' }, 'Refund policy: 7+ days before = 100%, 2+ days = 50%, less = nothing.'),
      h('div', { class: 'row' }, yes, no)));
  } catch (err) { clear(slot).append(errorBox(err)); }
}

// Build a plain receipt, print it, remove it. The print stylesheet hides everything else.
function printReceipt(b) {
  const sheet = h('section', { class: 'receipt-only' },
    h('h1', {}, 'Receipt'),
    h('p', {}, 'Group 77 Event Ticketing'),
    h('table', {},
      h('tbody', {},
        [['Reference', b.reference], ['Event', b.eventTitle], ['Date', formatDateTime(b.eventStartsAt)], ['Venue', [b.eventVenue, b.eventCity].filter(Boolean).join(', ')],
          ['Ticket', `${b.tierName} × ${b.quantity}`], ['Amount paid', formatNaira(b.amountKobo)], ['Paid at', b.paidAt ? formatDateTime(b.paidAt) : ''], ['Status', b.status]]
          .map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))),
    h('p', { class: 'hint' }, 'Mock payment: no real money moved.'));
  document.body.append(sheet);
  window.print();
  setTimeout(() => sheet.remove(), 500);
}

load();
