import { api } from '../api.js';
import { h, $, clear, renderShell, formatNaira, formatDateTime, cover, coverSrc, focusPhoto, errorBox } from '../ui.js';

renderShell('home');

const ids = ['q', 'city', 'maxPrice', 'sort', 'category', 'from', 'to', 'available'];
const els = Object.fromEntries(ids.map((id) => [id, $('#' + id)]));
const results = $('#results');
const count = $('#count');

// Keep the filters in the address bar so a search can be shared and survives a refresh.
function readUrl() {
  const params = new URLSearchParams(location.search);
  for (const id of ids) {
    if (!params.has(id)) continue;
    if (els[id].type === 'checkbox') els[id].checked = params.get(id) === 'true';
    else els[id].value = params.get(id);
  }
}
function writeUrl() {
  const params = new URLSearchParams();
  for (const id of ids) {
    const value = els[id].type === 'checkbox' ? (els[id].checked ? 'true' : '') : els[id].value;
    if (value && !(id === 'sort' && value === 'soonest')) params.set(id, value);
  }
  history.replaceState(null, '', params.toString() ? `?${params}` : location.pathname);
}

function seatsText(e) {
  if (e.soldOut) return h('span', { class: 'left-none' }, 'Sold out');
  if (e.seatsLeft <= 10) return h('span', { class: 'left-low' }, `Only ${e.seatsLeft} left`);
  return h('span', { class: 'left-ok' }, `${e.seatsLeft} left`);
}

function card(e) {
  return h('a', { class: 'event-card', href: `/event.html?id=${encodeURIComponent(e.id)}` },
    cover(e.category, '', e.cover),
    h('div', { class: 'body' },
      h('span', { class: 'event-date' }, formatDateTime(e.startsAt)),
      h('h3', { class: 'event-title' }, e.title),
      h('span', { class: 'event-venue' }, [e.venue, e.city].filter(Boolean).join(' · ')),
      h('div', { class: 'event-foot' },
        h('span', { class: 'price' }, e.minPriceKobo === 0 ? 'Free entry' : `From ${formatNaira(e.minPriceKobo)}`),
        seatsText(e))));
}

// One event in the header: the soonest one that still has seats.
async function showFeatured() {
  try {
    const { events } = await api('GET', '/api/events?sort=soonest&available=true');
    const e = events[0];
    if (!e) return;
    const box = $('#featured');
    box.href = `/event.html?id=${encodeURIComponent(e.id)}`;
    box.setAttribute('aria-label', `Featured event: ${e.title}`);
    box.classList.add('has-event');
    box.classList.toggle('whole', e.cover === 'aso-oke' || e.cover === 'dele-omo-woli');
    box.replaceChildren(
      e.cover ? focusPhoto(h('img', { class: 'hero-img', src: coverSrc(e.cover), alt: '' }), e.cover) : '',
      h('div', { class: 'hero-event' },
        h('span', { class: 'hero-tag' }, 'Happening soon'),
        h('strong', {}, e.title),
        h('span', {}, `${formatDateTime(e.startsAt)} · ${e.city}`),
        h('span', { class: 'hero-go' }, e.minPriceKobo === 0 ? 'Free entry · Book now' : `From ${formatNaira(e.minPriceKobo)} · Book now`)));
  } catch { /* the header just keeps its pattern */ }
}
showFeatured();

let latest = 0;
async function load() {
  writeUrl();
  const ticket = ++latest;
  const params = new URLSearchParams();
  for (const id of ids) {
    const value = els[id].type === 'checkbox' ? (els[id].checked ? 'true' : '') : els[id].value;
    if (value) params.set(id, value);
  }
  results.setAttribute('aria-busy', 'true');
  try {
    const data = await api('GET', `/api/events?${params}`);
    if (ticket !== latest) return; // a newer search is already running
    count.textContent = `${data.total} event${data.total === 1 ? '' : 's'}`;
    clear(results);
    if (!data.events.length) {
      results.append(h('div', { class: 'card empty' }, h('h3', {}, 'No events match'), h('p', {}, 'Try a different city, a higher price limit, or reset the filters.')));
    } else {
      results.append(...data.events.map(card));
    }
  } catch (err) {
    clear(results).append(errorBox(err));
  } finally {
    results.setAttribute('aria-busy', 'false');
  }
}

let debounce;
for (const id of ids) {
  els[id].addEventListener(id === 'q' || id === 'maxPrice' ? 'input' : 'change', () => {
    clearTimeout(debounce);
    debounce = setTimeout(load, id === 'q' || id === 'maxPrice' ? 250 : 0);
  });
}
$('#filters').addEventListener('submit', (e) => e.preventDefault());
$('#reset').addEventListener('click', () => {
  for (const id of ids) {
    if (els[id].type === 'checkbox') els[id].checked = false;
    else els[id].value = id === 'sort' ? 'soonest' : '';
  }
  load();
});

(async () => {
  try {
    const meta = await api('GET', '/api/meta');
    meta.cities.forEach((c) => els.city.append(h('option', { value: c }, c)));
    meta.categories.forEach((c) => els.category.append(h('option', { value: c }, c)));
  } catch { /* the filters still work without the lists */ }
  readUrl();
  load();
})();
