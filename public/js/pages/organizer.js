import { api, requireRole } from '../api.js';
import { h, $, clear, renderShell, formatNaira, formatDateTime, toLocalInput, statusBadge, errorBox, field, toast } from '../ui.js';

const user = requireRole(['organizer']);
renderShell('organizer');
const page = $('#page');
const COVERS = [['textile', 'Woven cloth'], ['ballet', 'Ballet and dance'], ['bbq', 'Barbecue party'], ['concert', 'Live concert'], ['theatre', 'Stage play'], ['comedy', 'Comedy night'],
  ['aso-oke', 'Aso Oke Fest logo'], ['johnny-drille', 'Concert crowd (photo)'], ['dele-omo-woli', 'Music Rave poster'], ['magic-christmas', 'Saxophone evening (photo)'], ['water-play', 'Stage speaker (photo)']];
const CATEGORIES = ['Music', 'Food & drink', 'Technology', 'Art & culture', 'Markets', 'Sports', 'Faith', 'Education', 'Other'];
const open = new Set(); // which event panels are expanded, kept across reloads

async function load() {
  if (!user) return;
  try {
    const { events } = await api('GET', '/api/organizer/events');
    clear(page);
    page.append(newEventCard(), ...events.map(eventCard));
    if (!events.length) page.append(h('p', { class: 'muted' }, 'No events yet. Create your first one above.'));
  } catch (err) { clear(page).append(errorBox(err)); }
  finally { page.setAttribute('aria-busy', 'false'); }
}

// One form for creating and editing an event.
function eventForm(existing, onDone) {
  const title = h('input', { required: true, maxlength: '120', value: existing?.title ?? '' });
  const category = h('select', {}, CATEGORIES.map((c) => h('option', { value: c, selected: existing?.category === c }, c)));
  const art = h('select', {}, [h('option', { value: '' }, 'Category colour'), ...COVERS.map(([k, label]) => h('option', { value: k, selected: existing?.cover === k }, label))]);
  const city = h('input', { required: true, maxlength: '60', value: existing?.city ?? '' });
  const venue = h('input', { maxlength: '160', value: existing?.venue ?? '' });
  const startsAt = h('input', { type: 'datetime-local', required: true, value: existing ? toLocalInput(existing.startsAt) : '' });
  const endsAt = h('input', { type: 'datetime-local', value: existing?.endsAt ? toLocalInput(existing.endsAt) : '' });
  const description = h('textarea', { maxlength: '2000' }, existing?.description ?? '');
  const error = h('div', { 'aria-live': 'polite' });
  const form = h('form', { class: 'stack', novalidate: true },
    h('div', { class: 'grid-2' }, field('Title', title), field('Category', category)),
    field('Cover picture', art),
    h('div', { class: 'grid-2' }, field('City', city), field('Venue', venue)),
    h('div', { class: 'grid-2' }, field('Starts', startsAt), field('Ends (optional)', endsAt)),
    field('Description', description), error,
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, existing ? 'Save changes' : 'Create draft')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.replaceChildren();
    try {
      const body = {
        title: title.value, category: category.value, cover: art.value, city: city.value, venue: venue.value, description: description.value,
        startsAt: startsAt.value ? new Date(startsAt.value).toISOString() : '',
        endsAt: endsAt.value ? new Date(endsAt.value).toISOString() : null,
      };
      if (existing) await api('PATCH', `/api/events/${existing.id}`, body);
      else open.add((await api('POST', '/api/events', body)).id);
      toast(existing ? 'Saved.' : 'Draft created. Add ticket types, then publish.', 'ok');
      onDone();
    } catch (err) { error.replaceChildren(errorBox(err)); }
  });
  return form;
}

function newEventCard() {
  const box = h('details', { class: 'card' }, h('summary', {}, h('strong', {}, '+ New event')));
  box.append(h('div', { class: 'panel' }, eventForm(null, load)));
  return box;
}

function eventCard(e) {
  const panel = h('div', { class: 'event-admin' });
  const wrap = h('section', { class: 'card stack' });
  const toggle = h('button', { class: 'btn btn-outline btn-small', type: 'button' }, open.has(e.id) ? 'Hide details' : 'Manage');
  const pub = h('button', { class: `btn btn-small ${e.status === 'published' ? 'btn-quiet' : 'btn-accent'}`, type: 'button' }, e.status === 'published' ? 'Unpublish' : 'Publish');

  pub.addEventListener('click', async () => {
    try { await api('POST', `/api/events/${e.id}/${e.status === 'published' ? 'unpublish' : 'publish'}`); load(); }
    catch (err) { toast(err.message, 'error'); }
  });
  toggle.addEventListener('click', () => {
    if (open.has(e.id)) { open.delete(e.id); clear(panel); toggle.textContent = 'Manage'; }
    else { open.add(e.id); fillPanel(); toggle.textContent = 'Hide details'; }
  });

  function fillPanel() { clear(panel).append(tiersSection(e), editSection(e), bookingsSection(e), staffSection(e)); }
  if (open.has(e.id)) fillPanel();

  wrap.append(
    h('div', { class: 'booking-top' },
      h('div', {}, h('h2', {}, e.title), h('span', { class: 'event-date' }, formatDateTime(e.startsAt)), ' ', h('span', { class: 'muted' }, `${[e.venue, e.city].filter(Boolean).join(' · ')}`)),
      h('div', {}, h('span', { class: `badge badge-${e.status}` }, e.status))),
    h('div', { class: 'stat-row' },
      stat(e.ticketsSold, 'tickets sold'), stat(e.totalCapacity - e.seatsLeft - e.ticketsSold < 0 ? 0 : e.totalCapacity - e.seatsLeft - e.ticketsSold, 'held, unpaid'),
      stat(formatNaira(e.revenueKobo).replace('Free', '₦0'), 'revenue'), stat(`${e.checkedIn} / ${e.guestsExpected}`, 'guests checked in'), stat(e.seatsLeft, 'seats left')),
    h('div', { class: 'row' }, toggle, pub,
      h('a', { class: 'btn btn-quiet btn-small', href: `/event.html?id=${e.id}` }, 'View page')),
    panel);
  return wrap;
}

const stat = (value, label) => h('div', { class: 'stat' }, h('b', {}, String(value)), h('span', {}, label));

function editSection(e) {
  return h('div', { class: 'panel' }, h('details', {}, h('summary', {}, 'Edit event details'), h('div', { class: 'panel' }, eventForm(e, load))));
}

function tiersSection(e) {
  const rows = e.tiers.map((t) => tierRow(t));
  const name = h('input', { placeholder: 'e.g. VIP', maxlength: '60' });
  const price = h('input', { type: 'number', min: '0', step: '50', placeholder: '0 for free' });
  const cap = h('input', { type: 'number', min: '1', step: '1', placeholder: '100' });
  const admits = h('input', { type: 'number', min: '1', max: '20', step: '1', value: '1' });
  const note = h('input', { maxlength: '300', placeholder: 'What this ticket includes' });
  const quick = h('select', { 'aria-label': 'Quick pick a ticket type' }, h('option', { value: '' }, 'Choose a ready-made type…'));
  let presets = [];
  getPresets().then((list) => {
    presets = list;
    list.forEach((p) => quick.append(h('option', { value: p.key }, p.admits > 1 ? `${p.name} (one ticket admits ${p.admits})` : p.name)));
  });
  // A quick pick only fills the form in: everything stays editable.
  quick.addEventListener('change', () => {
    const p = presets.find((x) => x.key === quick.value);
    if (!p) return;
    name.value = p.name; admits.value = String(p.admits); price.value = String(p.suggestedNaira); note.value = p.description;
  });
  const error = h('div', { 'aria-live': 'polite' });
  const add = h('form', { class: 'stack', novalidate: true },
    field('Quick pick', quick, 'Regular, Common, General, VIP, Sapphire, Emerald, or a table for 10, 8, 6, 4 or 2.'),
    h('div', { class: 'grid-2' }, field('Ticket type', name), field('Price per ticket (₦)', price), field('How many tickets', cap), field('Guests one ticket admits', admits, 'Use 1 for a seat, 10 for a table of 10.')),
    field('Description', note), error,
    h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Add ticket type')));
  add.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await api('POST', `/api/events/${e.id}/tiers`, {
        name: name.value, priceNaira: Number(price.value || 0), capacity: Number(cap.value), admits: Number(admits.value || 1), description: note.value,
      });
      load();
    } catch (err) { error.replaceChildren(errorBox(err)); }
  });
  return h('div', { class: 'panel' }, h('h3', {}, 'Ticket types'),
    h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Type', 'Price', 'Sold / capacity', ''].map((x) => h('th', {}, x)))), h('tbody', {}, rows))),
    !e.tiers.length && h('p', { class: 'muted' }, 'Add at least one ticket type before publishing.'), add);
}

function tierRow(t) {
  const cap = h('input', { type: 'number', min: String(Math.max(t.sold, 1)), value: String(t.capacity), 'aria-label': `Capacity for ${t.name}` });
  const save = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Update capacity');
  save.addEventListener('click', async () => {
    try { await api('PATCH', `/api/tiers/${t.id}`, { capacity: Number(cap.value) }); toast('Capacity updated.', 'ok'); load(); }
    catch (err) { toast(err.message, 'error'); }
  });
  return h('tr', {}, h('td', {}, t.name, t.admits > 1 && h('span', { class: 'badge badge-pending admits' }, `Admits ${t.admits}`)), h('td', {}, formatNaira(t.priceKobo)), h('td', {}, `${t.sold} / `, cap), h('td', {}, save));
}

let presetsPromise;
function getPresets() {
  presetsPromise ||= api('GET', '/api/tier-presets').then((r) => r.presets).catch(() => []);
  return presetsPromise;
}

function bookingsSection(e) {
  const slot = h('div', {});
  const btn = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Show bookings');
  btn.addEventListener('click', async () => {
    try {
      const { bookings } = await api('GET', `/api/events/${e.id}/bookings`);
      clear(slot).append(bookings.length
        ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Reference', 'Name', 'Ticket', 'Qty', 'Amount', 'Status'].map((x) => h('th', {}, x)))),
          h('tbody', {}, bookings.map((b) => h('tr', {}, h('td', { class: 'ref' }, b.reference), h('td', {}, b.userName), h('td', {}, b.tierName), h('td', {}, b.quantity), h('td', {}, formatNaira(b.amountKobo)), h('td', {}, statusBadge(b.status)))))))
        : h('p', { class: 'muted' }, 'No bookings yet.'));
    } catch (err) { slot.replaceChildren(errorBox(err)); }
  });
  // The CSV needs the sign-in token, so fetch it and hand the browser a file.
  const csv = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Export CSV');
  csv.addEventListener('click', async () => {
    try {
      const session = JSON.parse(localStorage.getItem('g77.session'));
      const res = await fetch(`/api/events/${e.id}/bookings.csv`, { headers: { Authorization: `Bearer ${session.token}` } });
      if (!res.ok) throw new Error('Could not export.');
      const url = URL.createObjectURL(await res.blob());
      const link = h('a', { href: url, download: `${e.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-bookings.csv` });
      document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (err) { toast(err.message, 'error'); }
  });
  return h('div', { class: 'panel' }, h('h3', {}, 'Bookings'), h('div', { class: 'row' }, btn, csv), slot);
}

function staffSection(e) {
  const list = h('ul', { class: 'log' });
  const email = h('input', { type: 'email', placeholder: 'staff@example.com' });
  const error = h('div', { 'aria-live': 'polite' });
  const draw = (staff) => {
    clear(list);
    if (!staff.length) list.append(h('li', { class: 'muted' }, 'No door staff assigned. You can scan tickets yourself as the organizer.'));
    staff.forEach((s) => {
      const rm = h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'Remove');
      rm.addEventListener('click', async () => draw((await api('DELETE', `/api/events/${e.id}/staff/${s.id}`)).staff));
      list.append(h('li', {}, h('span', {}, `${s.name} (${s.email})`), rm));
    });
  };
  api('GET', `/api/events/${e.id}/staff`).then((r) => draw(r.staff)).catch(() => {});
  const form = h('form', { class: 'row', novalidate: true }, h('div', { class: 'grow' }, email), h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Assign'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.replaceChildren();
    try { draw((await api('POST', `/api/events/${e.id}/staff`, { email: email.value })).staff); email.value = ''; }
    catch (err) { error.replaceChildren(errorBox(err)); }
  });
  return h('div', { class: 'panel' }, h('h3', {}, 'Door staff'), h('p', { class: 'hint' }, 'Staff must first sign up with the Staff role. Then enter their email here.'), list, form, error);
}

load();
