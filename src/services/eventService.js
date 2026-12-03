import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { nairaToKobo, formatNaira } from '../domain/money.js';
import { searchEvents } from '../domain/eventSearch.js';
import { TIER_PRESETS } from '../domain/tierPresets.js';
import {
  requireText, optionalText, requireInt, requireIsoDate, requireEmail, CATEGORIES, COVERS,
} from '../domain/validation.js';

export function createEventService({ repo, clock, seats }) {
  function ownEvent(user, id) {
    const event = repo.getEvent(String(id || ''));
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found.');
    if (event.organizerId !== user.id) throw new DomainError('FORBIDDEN', 'That event belongs to another organizer.');
    return event;
  }

  function parseEvent(input, fallback = {}) {
    const category = input.category ?? fallback.category ?? 'Other';
    if (!CATEGORIES.includes(category)) throw new DomainError('VALIDATION', `Category must be one of: ${CATEGORIES.join(', ')}.`, { field: 'category' });
    const startsAt = requireIsoDate(input.startsAt ?? fallback.startsAt, 'startsAt');
    const rawEnd = input.endsAt ?? fallback.endsAt;
    const endsAt = rawEnd ? requireIsoDate(rawEnd, 'endsAt') : null;
    if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new DomainError('VALIDATION', 'The end must be after the start.', { field: 'endsAt' });
    const cover = input.cover === undefined ? (fallback.cover ?? null) : (input.cover || null);
    if (cover !== null && !COVERS.includes(cover)) throw new DomainError('VALIDATION', `Cover must be one of: ${COVERS.join(', ')}.`, { field: 'cover' });
    return {
      title: requireText(input.title ?? fallback.title, 'title', { max: 120 }),
      description: optionalText(input.description ?? fallback.description ?? '', 'description'),
      category,
      cover,
      city: requireText(input.city ?? fallback.city, 'city', { max: 60 }),
      venue: optionalText(input.venue ?? fallback.venue ?? '', 'venue', 160),
      startsAt,
      endsAt,
    };
  }

  function parseTier(input, fallback = {}) {
    const priceNaira = input.priceNaira ?? (fallback.priceKobo !== undefined ? fallback.priceKobo / 100 : undefined);
    if (typeof priceNaira !== 'number') throw new DomainError('VALIDATION', 'Price must be a number.', { field: 'priceNaira' });
    return {
      name: requireText(input.name ?? fallback.name, 'name', { max: 60 }),
      description: optionalText(input.description ?? fallback.description ?? '', 'description', 300),
      priceKobo: nairaToKobo(priceNaira),
      capacity: requireInt(input.capacity ?? fallback.capacity, 'capacity', { min: 1, max: 100000 }),
      admits: requireInt(input.admits ?? fallback.admits ?? 1, 'admits', { min: 1, max: 20 }),
    };
  }

  const tierView = (t) => ({ ...t, soldOut: t.left <= 0 });
  const summaryView = (s) => ({ ...s, soldOut: s.tierCount > 0 && s.seatsLeft <= 0 });

  return {
    tierPresets() {
      return { presets: TIER_PRESETS };
    },

    meta() {
      const events = repo.listPublishedSummaries();
      return {
        cities: [...new Set(events.map((e) => e.city))].sort(),
        categories: CATEGORIES,
      };
    },

    // Public list: published events only, filtered and sorted by the pure search function.
    listPublic(query = {}) {
      const maxNaira = query.maxPrice === undefined || query.maxPrice === '' ? undefined : Number(query.maxPrice);
      if (maxNaira !== undefined && (!Number.isFinite(maxNaira) || maxNaira < 0)) {
        throw new DomainError('VALIDATION', 'Maximum price must be a number.', { field: 'maxPrice' });
      }
      const upcoming = repo.listPublishedSummaries().filter((e) => Date.parse(e.startsAt) > clock.now());
      const found = searchEvents(upcoming, {
        q: query.q, city: query.city, category: query.category, sort: query.sort,
        maxPriceKobo: maxNaira === undefined ? undefined : Math.round(maxNaira * 100),
        from: query.from, to: query.to, onlyAvailable: query.available === 'true' || query.available === '1',
      });
      return { total: found.length, events: found.map(summaryView) };
    },

    // One event with its tiers. Drafts are visible only to their organizer.
    getDetail(id, viewer) {
      const summary = repo.getSummary(String(id || ''));
      if (!summary) throw new DomainError('NOT_FOUND', 'Event not found.');
      if (summary.status !== 'published' && (!viewer || viewer.id !== summary.organizerId)) throw new DomainError('NOT_FOUND', 'Event not found.');
      return { ...summaryView(summary), tiers: repo.tiersForEvent(summary.id).map(tierView), started: Date.parse(summary.startsAt) <= clock.now() };
    },

    create(user, input = {}) {
      const f = parseEvent(input);
      const event = repo.insertEvent({ id: newId(), organizerId: user.id, ...f, status: 'draft', createdAt: clock.iso() });
      return { ...event, tiers: [] };
    },

    update(user, id, input = {}) {
      const event = ownEvent(user, id);
      const updated = repo.updateEvent(event.id, parseEvent(input, event));
      return { ...updated, tiers: repo.tiersForEvent(event.id).map(tierView) };
    },

    publish(user, id) {
      const event = ownEvent(user, id);
      if (!repo.tiersForEvent(event.id).length) throw new DomainError('VALIDATION', 'Add at least one ticket type before publishing.');
      if (Date.parse(event.startsAt) <= clock.now()) throw new DomainError('EVENT_STARTED', 'The start time is in the past. Change the date first.');
      return repo.setEventStatus(event.id, 'published');
    },

    unpublish(user, id) {
      return repo.setEventStatus(ownEvent(user, id).id, 'draft');
    },

    addTier(user, id, input = {}) {
      const event = ownEvent(user, id);
      return tierView(repo.insertTier({ id: newId(), eventId: event.id, ...parseTier(input) }));
    },

    updateTier(user, tierId, input = {}) {
      const tier = repo.getTier(String(tierId || ''));
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket type not found.');
      ownEvent(user, tier.eventId);
      const updated = repo.updateTier(tier.id, parseTier(input, tier));
      seats.offerNext(tier.id); // more capacity may free seats for the waitlist
      return tierView(updated);
    },

    organizerEvents(user) {
      return repo.listOrganizerSummaries(user.id).map((s) => {
        const bookings = repo.bookingsForEvent(s.id);
        const sold = bookings.filter((b) => b.status === 'paid' || b.status === 'checked_in');
        return {
          ...summaryView(s),
          tiers: repo.tiersForEvent(s.id).map(tierView),
          ticketsSold: sold.reduce((n, b) => n + b.quantity, 0),
          guestsExpected: sold.reduce((n, b) => n + b.guests, 0),
          checkedIn: bookings.filter((b) => b.status === 'checked_in').reduce((n, b) => n + b.guests, 0),
          revenueKobo: bookings.reduce((sum, b) => {
            if (b.status === 'paid' || b.status === 'checked_in') return sum + b.amountKobo;
            if (b.status === 'cancelled' && b.paidAt) return sum + b.amountKobo - b.refundKobo;
            return sum;
          }, 0),
        };
      });
    },

    bookingsFor(user, id) {
      return repo.bookingsForEvent(ownEvent(user, id).id);
    },

    // A spreadsheet-friendly list. Cells that start with = + - @ get a leading
    // apostrophe so a hostile name cannot run as a formula in Excel.
    bookingsCsv(user, id) {
      const event = ownEvent(user, id);
      const cell = (v) => {
        let s = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const rows = [['Reference', 'Name', 'Email', 'Ticket type', 'Quantity', 'Amount', 'Status', 'Refunded', 'Booked at', 'Paid at', 'Checked in at']];
      for (const b of repo.bookingsForEvent(event.id)) {
        rows.push([b.reference, b.userName, b.userEmail, b.tierName, b.quantity, formatNaira(b.amountKobo), b.status, formatNaira(b.refundKobo), b.createdAt, b.paidAt, b.checkedInAt]);
      }
      return { filename: `${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-bookings.csv`, text: rows.map((r) => r.map(cell).join(',')).join('\n') + '\n' };
    },

    // ---- staff assigned to an event's door
    staffFor(user, id) {
      return repo.staffForEvent(ownEvent(user, id).id);
    },
    assignStaff(user, id, input = {}) {
      const event = ownEvent(user, id);
      const person = repo.findUserByEmail(requireEmail(input.email));
      if (!person || person.role !== 'staff') throw new DomainError('VALIDATION', 'No staff account uses that email. Ask them to sign up with the Staff role first.', { field: 'email' });
      repo.assignStaff(event.id, person.id);
      return repo.staffForEvent(event.id);
    },
    removeStaff(user, id, userId) {
      const event = ownEvent(user, id);
      repo.unassignStaff(event.id, String(userId || ''));
      return repo.staffForEvent(event.id);
    },
    doorEvents(user) {
      if (user.role === 'staff') return repo.eventsForStaff(user.id);
      return repo.listOrganizerSummaries(user.id).filter((e) => e.status === 'published');
    },
  };
}
