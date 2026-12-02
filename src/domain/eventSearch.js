// Pure search/filter/sort over a list of event summaries. No database, no
// HTTP: easy to test with plain objects.
import { mergeSort } from './sorting.js';

export const SORTS = {
  soonest: (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
  price: (a, b) => (a.minPriceKobo ?? 0) - (b.minPriceKobo ?? 0),
  available: (a, b) => b.seatsLeft - a.seatsLeft,
};

export function searchEvents(events, filters = {}) {
  const q = (filters.q || '').trim().toLowerCase();
  const city = (filters.city || '').trim().toLowerCase();
  const category = (filters.category || '').trim().toLowerCase();
  const maxPrice = filters.maxPriceKobo;
  const fromMs = filters.from ? Date.parse(filters.from) : null;
  const toMs = filters.to ? Date.parse(filters.to) + 24 * 3600 * 1000 : null;

  const kept = events.filter((e) => {
    if (q && !(e.title.toLowerCase().includes(q) || e.venue.toLowerCase().includes(q) || e.description.toLowerCase().includes(q))) return false;
    if (city && e.city.toLowerCase() !== city) return false;
    if (category && e.category.toLowerCase() !== category) return false;
    if (typeof maxPrice === 'number' && (e.minPriceKobo ?? 0) > maxPrice) return false;
    const start = Date.parse(e.startsAt);
    if (fromMs !== null && start < fromMs) return false;
    if (toMs !== null && start >= toMs) return false;
    if (filters.onlyAvailable && e.seatsLeft <= 0) return false;
    return true;
  });

  const compare = SORTS[filters.sort] || SORTS.soonest;
  return mergeSort(kept, compare);
}
