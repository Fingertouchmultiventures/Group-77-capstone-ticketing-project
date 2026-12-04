// Demo data so the site is never empty. Dates are fixed (December 2026) and roll
// forward by whole weeks if already past. The demo password is public on purpose:
// set SEED_ON_EMPTY=false for a real deployment.
import { TIER_PRESETS } from './domain/tierPresets.js';

export const DEMO_PASSWORD = 'Password123';

// A ticket type built from a preset, with the price and capacity for this event.
const tier = (key, priceNaira, capacity) => {
  const p = TIER_PRESETS.find((x) => x.key === key);
  return { name: p.name, description: p.description, admits: p.admits, priceNaira, capacity };
};


const DAY = 86_400_000;
const WEEK = 7 * DAY;

// Real events for December 2026. Times are Lagos time (UTC+1). If the server is
// started after an event has passed, the date moves forward by whole weeks so the
// demo is never empty and the weekday stays the same.
const upcoming = (iso, now) => {
  let t = Date.parse(iso);
  while (t <= now + 60_000) t += WEEK;
  return new Date(t).toISOString();
};

export async function seedDemoData({ services, repo, clock }) {
  if (repo.countEvents() > 0) return { skipped: true };
  const mk = (name, email, role) => services.auth.signup({ name, email, password: DEMO_PASSWORD, role }).user;
  const organizer = mk('Ademola Kehinde', 'organizer@demo.test', 'organizer');
  const attendee = mk('Ife Balogun', 'attendee@demo.test', 'attendee');
  const buyer1 = mk('Chidi Okafor', 'chidi@demo.test', 'attendee');
  const staff = mk('Musa Danjuma', 'staff@demo.test', 'staff');

  const make = (event, tiers) => {
    const { start, end, ...rest } = event;
    const startsAt = upcoming(start, clock.now());
    const endsAt = end ? new Date(Date.parse(startsAt) + (Date.parse(end) - Date.parse(start))).toISOString() : undefined;
    const created = services.events.create(organizer, { ...rest, startsAt, endsAt });
    for (const t of tiers) services.events.addTier(organizer, created.id, t);
    services.events.publish(organizer, created.id);
    return repo.tiersForEvent(created.id);
  };

  // ---- Lagos
  const asoOke = make({
    title: 'Aso Oke Fest', cover: 'aso-oke', category: 'Art & culture', city: 'Lagos', venue: 'J. Randle Centre for Yoruba Culture & History, Onikan, Lagos Island',
    description: 'An annual celebration of traditional hand-woven Yoruba textiles with fashion showcases and live music. Two days, from 10:00 AM on Friday 4 December to Saturday 5 December 2026.',
    start: '2026-12-04T10:00:00+01:00', end: '2026-12-05T18:00:00+01:00',
  }, [tier('regular', 5000, 300), tier('vip', 25000, 40)]);
  make({
    title: 'The Magic of Christmas', cover: 'magic-christmas', category: 'Music', city: 'Lagos', venue: 'MUSON Centre, Onikan, Lagos Island',
    description: 'A holiday production that mixes classical ballet, dance and animation. Sunday 6 December 2026, 3:00 PM to 5:00 PM. Sit alone or book a whole table.',
    start: '2026-12-06T15:00:00+01:00', end: '2026-12-06T17:00:00+01:00',
  }, [
    tier('regular', 20000, 200), tier('emerald', 35000, 80), tier('sapphire', 50000, 60), tier('vip', 75000, 40),
    tier('table-2', 50000, 12), tier('table-4', 100000, 10), tier('table-6', 150000, 8), tier('table-8', 200000, 6), tier('table-10', 250000, 6),
  ]);

  // ---- Abuja
  make({
    title: 'Experience KVNG: The BBQ Party', cover: 'bbq', category: 'Food & drink', city: 'Abuja', venue: 'Tee S Cee Event Centre and Lounge, Area 3, Garki, Abuja',
    description: 'A social barbecue hangout with live DJ sets, games and raffles. Saturday 5 December 2026, 1:00 PM to 11:00 PM. Early-bird tickets are free.',
    start: '2026-12-05T13:00:00+01:00', end: '2026-12-05T23:00:00+01:00',
  }, [{ name: 'Early bird', description: 'Free entry while early-bird tickets last.', admits: 1, priceNaira: 0, capacity: 100 }, tier('general', 3000, 300), tier('vip', 15000, 30)]);
  const drille = make({
    title: 'Johnny Drille Live', cover: 'johnny-drille', category: 'Music', city: 'Abuja', venue: 'Exhibition Pavilion (opposite Radio House), Garki 1, Abuja',
    description: 'A cultural music festival celebrating South-South Nigerian heritage, with live folk-soul performances by Johnny Drille. Sunday 6 December 2026, 7:00 PM to 10:00 PM.',
    start: '2026-12-06T19:00:00+01:00', end: '2026-12-06T22:00:00+01:00',
  }, [tier('regular', 10000, 300), tier('vip', 30000, 40), tier('table-2', 60000, 2)]);

  // ---- Ibadan
  make({
    title: 'The Water Stage Play', cover: 'water-play', category: 'Art & culture', city: 'Ibadan', venue: 'New Culture Studios (Creative Art Centre), Ibadan North',
    description: 'A dramatic stage play about love, politics and religion. Saturday 5 December 2026, 7:00 PM to 9:30 PM. Tickets start at \u20a67,000.',
    start: '2026-12-05T19:00:00+01:00', end: '2026-12-05T21:30:00+01:00',
  }, [tier('regular', 7000, 150), tier('vip', 15000, 30)]);
  make({
    title: 'Music Rave with Dele Omo Woli', cover: 'dele-omo-woli', category: 'Music', city: 'Ibadan', venue: 'Mauve21 Hotel and Events Center, MKO Abiola Way, Oluyole, Ibadan',
    description: 'A lively evening of musical comedy, party music and crowd interaction hosted by comedian Dele Omo Woli. Wednesday 16 December 2026, from 6:00 PM.',
    start: '2026-12-16T18:00:00+01:00',
  }, [tier('general', 5000, 250), tier('vip', 20000, 40), tier('table-4', 60000, 10)]);

  // Sell out the Table for 2 at the Johnny Drille show so the waitlist can be shown straight away.
  const card = { number: '4242424242424242' };
  const sold = drille.find((t) => t.name === 'Table for 2');
  {
    const buyer = buyer1;
    const b = services.bookings.create(buyer, { tierId: sold.id, quantity: 2 });
    await services.bookings.pay(buyer, b.reference, { method: 'card', card });
  }
  // A paid ticket for the demo attendee, and the staff member assigned to that event.
  const ticket = services.bookings.create(attendee, { tierId: asoOke[0].id, quantity: 2 });
  await services.bookings.pay(attendee, ticket.reference, { method: 'card', card });
  services.events.assignStaff(organizer, asoOke[0].eventId, { email: staff.email });
  return { skipped: false };
}
