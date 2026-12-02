// A terminal walk-through of the booking rules (no browser needed).
import { createRuntime } from '../src/runtime.js';
import { loadConfig } from '../src/config.js';
import { fakeClock } from '../src/lib/clock.js';
import { formatNaira } from '../src/domain/money.js';

const clock = fakeClock(Date.now());
const config = loadConfig({ AUTH_SECRET: 'x'.repeat(40), TICKET_SECRET: 'y'.repeat(40) });
const rt = createRuntime({ config, clock, databaseFile: ':memory:' });
const { services, repo } = rt;
const say = (text) => console.log(text);
const person = (name, role = 'attendee') => services.auth.signup({ name, email: `${name.toLowerCase()}@demo.dev`, password: 'Password123', role }).user;
const card = { number: '4242424242424242' };

const org = person('Organizer', 'organizer');
const event = services.events.create(org, { title: 'Demo Night', city: 'Lagos', venue: 'Hall', category: 'Music', startsAt: new Date(clock.now() + 10 * 86_400_000).toISOString() });
const tier = services.events.addTier(org, event.id, { name: 'Regular', priceNaira: 5000, capacity: 3 });
services.events.publish(org, event.id);
const [ada, bayo, chi] = ['Ada', 'Bayo', 'Chi'].map((n) => person(n));

const adaBooking = services.bookings.create(ada, { tierId: tier.id, quantity: 2 });
say(`Ada holds 2 of 3 seats: ${adaBooking.reference}, ${formatNaira(adaBooking.amountKobo)}, ${adaBooking.status}`);
try { services.bookings.create(bayo, { tierId: tier.id, quantity: 2 }); } catch (e) { say(`Bayo asks for 2 but 1 is left -> ${e.code}`); }
await services.bookings.pay(ada, adaBooking.reference, { card });
say('Ada pays -> paid');
const bayoBooking = services.bookings.create(bayo, { tierId: tier.id, quantity: 1 });
await services.bookings.pay(bayo, bayoBooking.reference, { card });
say(`Bayo takes the last seat. Seats left: ${repo.getTier(tier.id).left}`);
const entry = services.waitlist.join(chi, { tierId: tier.id, quantity: 1 });
say(`Chi joins the waitlist at position ${entry.position}`);
const cancelled = await services.bookings.cancel(bayo, bayoBooking.reference);
say(`Bayo cancels 10 days out -> refund ${formatNaira(cancelled.refundKobo)} (100%)`);
say(`Chi's waitlist status is now: ${services.waitlist.listMine(chi)[0].status} (seat held for ${config.offerMinutes} minutes)`);
clock.advanceMinutes(config.offerMinutes + 1);
services.maintenance();
say(`Chi did not answer in time. Offer expired; seats left: ${repo.getTier(tier.id).left}`);
rt.db.close();
