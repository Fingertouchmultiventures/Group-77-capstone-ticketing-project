import { api, getSession } from '../api.js';
import { h, $, clear, renderShell, formatNaira, formatDateTime, cover, errorBox, toast } from '../ui.js';
import { checkoutPanel } from '../checkout.js';

const user = renderShell('home');
const page = $('#page');
const id = new URLSearchParams(location.search).get('id');
let event;

async function load() {
  try {
    event = await api('GET', `/api/events/${encodeURIComponent(id)}`);
  } catch (err) {
    $('#loading').remove();
    page.append(h('div', { class: 'card empty' }, h('h2', {}, 'Event not found'), h('p', {}, err.message), h('a', { class: 'btn btn-primary', href: '/' }, 'Back to events')));
    return;
  }
  $('#loading')?.remove();
  document.title = `${event.title} | Group 77 Event Ticketing`;
  render();
}

function render() {
  clear(page);
  const checkoutSlot = h('div', { id: 'checkout' });
  page.append(
    h('div', { class: 'event-head' },
      h('div', { class: 'stack' },
        cover(event.category, 'cover-large', event.cover),
        h('div', {},
          h('span', { class: 'event-date' }, formatDateTime(event.startsAt)),
          h('h1', {}, event.title),
          h('p', { class: 'event-venue' }, [event.venue, event.city].filter(Boolean).join(' · ')),
          event.status !== 'published' && h('p', {}, h('span', { class: 'badge badge-draft' }, 'Draft: only you can see this')),
          h('p', {}, event.description || 'No description yet.'),
          h('ul', { class: 'meta-list' },
            h('li', {}, h('strong', {}, 'Organizer: '), event.organizerName),
            h('li', {}, h('strong', {}, 'Category: '), event.category)))),
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, h('h2', {}, 'Tickets'), tiersView()),
        checkoutSlot)));
}

function tiersView() {
  const wrap = h('div', {});
  if (!event.tiers.length) wrap.append(h('p', { class: 'muted' }, 'Tickets are not on sale yet.'));
  if (event.started) wrap.append(h('p', { class: 'form-error' }, 'This event has started. Booking is closed.'));
  for (const tier of event.tiers) wrap.append(tierRow(tier));
  if (!user && event.status === 'published' && !event.started) {
    wrap.append(h('p', { class: 'hint' }, h('a', { href: `/login.html?next=${encodeURIComponent(location.pathname + location.search)}` }, 'Sign in'), ' as an attendee to book.'));
  } else if (user && user.role !== 'attendee') {
    wrap.append(h('p', { class: 'hint' }, `You are signed in as ${user.role}. Only attendee accounts can book.`));
  }
  return wrap;
}

function tierRow(tier) {
  const canBook = user && user.role === 'attendee' && event.status === 'published' && !event.started;
  const max = Math.min(10, Math.max(tier.left, 1));
  const qty = h('select', { 'aria-label': `Quantity of ${tier.name} ${tier.admits > 1 ? 'tables' : 'tickets'}` },
    Array.from({ length: max }, (_, i) => h('option', { value: String(i + 1) }, String(i + 1))));
  const msg = h('div', { 'aria-live': 'polite' });
  const info = h('div', { class: 'tier-info' },
    h('div', { class: 'tier-name' }, tier.name, tier.admits > 1 && h('span', { class: 'badge badge-pending admits' }, `Admits ${tier.admits}`)),
    h('div', { class: 'muted' }, tier.description),
    h('div', {}, h('span', { class: 'price' }, formatNaira(tier.priceKobo)), ' ',
      tier.soldOut ? h('span', { class: 'left-none' }, 'Sold out') : h('span', { class: tier.left <= 10 ? 'left-low' : 'left-ok' }, `${tier.left} left`)));

  const actions = h('div', { class: 'tier-actions' });
  if (canBook && !tier.soldOut) {
    const btn = h('button', { class: 'btn btn-primary btn-small', type: 'button' }, 'Book');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      msg.replaceChildren();
      try {
        const booking = await api('POST', '/api/bookings', { tierId: tier.id, quantity: Number(qty.value) });
        await load(); // refresh seat counts
        showCheckout(booking);
      } catch (err) {
        btn.disabled = false;
        msg.replaceChildren(errorBox(err));
        if (err.code === 'SOLD_OUT' || err.code === 'NOT_ENOUGH_SEATS') load();
      }
    });
    actions.append(qty, btn);
  } else if (canBook && tier.soldOut) {
    const btn = h('button', { class: 'btn btn-outline btn-small', type: 'button' }, 'Join waitlist');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const entry = await api('POST', '/api/waitlist', { tierId: tier.id, quantity: 1 });
        toast(`You are number ${entry.position} in line. We will hold a seat for you if one frees up.`, 'ok');
        msg.replaceChildren(h('p', { class: 'form-ok' }, `On the waitlist at position ${entry.position}. See My tickets for updates.`));
      } catch (err) {
        btn.disabled = false;
        msg.replaceChildren(errorBox(err));
      }
    });
    actions.append(btn);
  }
  return h('div', {}, h('div', { class: 'tier' }, info, actions), msg);
}

async function showCheckout(booking) {
  const slot = $('#checkout');
  try {
    const panel = await checkoutPanel(booking, {
      onPaid: async (paid) => {
        await load(); // refresh seat counts first; this redraws the page
        clear($('#checkout')).append(h('div', { class: 'card stack' },
          h('h3', {}, 'You are going!'),
          h('p', { class: 'form-ok' }, `Payment received. Booking ${paid.reference} is confirmed.`),
          h('a', { class: 'btn btn-primary', href: '/tickets.html' }, 'View my ticket and QR code')));
      },
      onGone: () => { setTimeout(() => { clear(slot); load(); }, 2500); },
    });
    clear(slot).append(panel);
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) { slot.append(errorBox(err)); }
}

load();
