// Demo data so the site is never empty. Dates are relative to "now", so the
// events are always upcoming. The demo password is public on purpose:
// set SEED_ON_EMPTY=false for a real deployment.
import { TIER_PRESETS } from './domain/tierPresets.js';

export const DEMO_PASSWORD = 'Password123';

// A ticket type built from a preset, with the price and capacity for this event.
const tier = (key, priceNaira, capacity) => {
  const p = TIER_PRESETS.find((x) => x.key === key);
  return { name: p.name, description: p.description, admits: p.admits, priceNaira, capacity };
};

const DAY = 86_400_000;

export async function seedDemoData({ services, repo, clock }) {
  if (repo.countEvents() > 0) return { skipped: true };
  const mk = (name, email, role) => services.auth.signup({ name, email, password: DEMO_PASSWORD, role }).user;
  const organizer = mk('Tolu Adeyemi', 'organizer@demo.test', 'organizer');
  const organizer2 = mk('Amaka Eze', 'organizer2@demo.test', 'organizer');
  const attendee = mk('Ife Balogun', 'attendee@demo.test', 'attendee');
  const buyer1 = mk('Chidi Okafor', 'chidi@demo.test', 'attendee');
  const buyer2 = mk('Sade Williams', 'sade@demo.test', 'attendee');
  const staff = mk('Musa Danjuma', 'staff@demo.test', 'staff');

  const at = (days, hour) => {
    const d = new Date(clock.now() + days * DAY);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  const make = (owner, event, tiers) => {
    const created = services.events.create(owner, event);
    for (const t of tiers) services.events.addTier(owner, created.id, t);
    services.events.publish(owner, created.id);
    return repo.tiersForEvent(created.id);
  };

  const rooftop = make(organizer, {
    title: 'Eko Rooftop Sessions', category: 'Music', city: 'Lagos', venue: 'Landmark Centre, Victoria Island',
    description: 'Live afrobeats and highlife on a rooftop above the lagoon. Doors open at 6 pm.', startsAt: at(12, 18),
  }, [
    tier('regular', 12500, 120), tier('emerald', 20000, 60), tier('sapphire', 30000, 40), tier('vip', 45000, 30), tier('table-4', 100000, 8),
  ]);
  make(organizer, {
    title: 'Lagos Dev Meetup', category: 'Technology', city: 'Lagos', venue: 'Civic Centre, Victoria Island',
    description: 'Talks and demos from local developers, then pizza and networking.', startsAt: at(13, 10),
  }, [tier('general', 5000, 80), { name: 'Student', description: 'Bring a student ID.', admits: 1, priceNaira: 2000, capacity: 40 }]);
  make(organizer2, {
    title: 'Street Food Social', category: 'Food & drink', city: 'Lagos', venue: 'Freedom Park, Lagos Island',
    description: 'Twenty vendors, one lawn. Suya, jollof, grilled plantain and cold drinks.', startsAt: at(19, 13),
  }, [tier('general', 3500, 200)]);
  const jazz = make(organizer2, {
    title: 'Abuja Jazz Night', category: 'Music', city: 'Abuja', venue: 'Thought Pyramid Art Centre, Wuse II',
    description: 'An intimate evening of live jazz. Small room, limited seats.', startsAt: at(21, 19),
  }, [tier('table-2', 18000, 2)]);
  make(organizer, {
    title: 'After Hours at the Gallery', category: 'Art & culture', city: 'Lagos', venue: 'Nike Art Gallery, Lekki',
    description: 'Walk the galleries after closing with a guide and a glass of zobo.', startsAt: at(40, 16),
  }, [tier('common', 4500, 60)]);
  make(organizer, {
    title: 'Eko Charity Gala Dinner', category: 'Food & drink', city: 'Lagos', venue: 'Eko Hotel and Suites, Victoria Island',
    description: 'A three-course dinner and live band in aid of local schools. Sit alone or book a whole table.', startsAt: at(28, 18),
  }, [
    tier('regular', 15000, 100), tier('emerald', 80000, 40), tier('sapphire', 120000, 30), tier('vip', 60000, 20),
    tier('table-2', 50000, 12), tier('table-4', 100000, 10), tier('table-6', 150000, 8), tier('table-8', 200000, 6), tier('table-10', 250000, 6),
  ]);
  make(organizer2, {
    title: 'Ibadan Makers Market', category: 'Markets', city: 'Ibadan', venue: 'Agodi Gardens',
    description: 'Handmade fashion, ceramics, books and food from Ibadan makers.', startsAt: at(46, 10),
  }, [{ name: 'Free entry', description: 'No ticket price.', admits: 1, priceNaira: 0, capacity: 300 }]);

  // Sell out the jazz night so the waitlist can be shown straight away.
  const card = { number: '4242424242424242' };
  for (const buyer of [buyer1, buyer2]) {
    const b = services.bookings.create(buyer, { tierId: jazz[0].id, quantity: 1 });
    await services.bookings.pay(buyer, b.reference, { method: 'card', card });
  }
  // A paid ticket for the demo attendee, and the staff member assigned to that event.
  const ticket = services.bookings.create(attendee, { tierId: rooftop[0].id, quantity: 2 });
  await services.bookings.pay(attendee, ticket.reference, { method: 'card', card });
  const rooftopEvent = repo.getEvent(rooftop[0].eventId);
  services.events.assignStaff(organizer, rooftopEvent.id, { email: staff.email });
  return { skipped: false };
}
