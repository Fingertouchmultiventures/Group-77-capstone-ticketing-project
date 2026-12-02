// Shows the overselling problem and the fix. 50 buyers go for 1 ticket.
//  1. NAIVE: read "seats left", wait a moment (as any real request would,
//     for example while checking a card), then write. Everyone sees "1 left".
//  2. FIXED: one atomic UPDATE that checks and takes the seat together.
import { createRuntime } from '../src/runtime.js';
import { loadConfig } from '../src/config.js';
import { systemClock } from '../src/lib/clock.js';

const config = loadConfig({ AUTH_SECRET: 'x'.repeat(40), TICKET_SECRET: 'y'.repeat(40) });
const rt = createRuntime({ config, clock: systemClock, databaseFile: ':memory:' });
const { services, db, repo } = rt;

const org = services.auth.signup({ name: 'Org', email: 'o@x.dev', password: 'Password123', role: 'organizer' }).user;
const start = new Date(Date.now() + 10 * 86_400_000).toISOString();
const make = (title) => {
  const e = services.events.create(org, { title, city: 'Lagos', startsAt: start });
  const t = services.events.addTier(org, e.id, { name: 'Last ticket', priceNaira: 1000, capacity: 1 });
  services.events.publish(org, e.id);
  return t;
};
const buyers = Array.from({ length: 50 }, (_, i) => services.auth.signup({ name: `Buyer ${i}`, email: `b${i}@x.dev`, password: 'Password123', role: 'attendee' }).user);

// 1. the buggy way
const naive = make('Naive');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let naiveWins = 0;
await Promise.all(buyers.map(async (b) => {
  const { left } = repo.getTier(naive.id); // read
  await sleep(5); // ...other requests run here...
  if (left >= 1) { // write, based on a stale read
    db.prepare('UPDATE ticket_tiers SET sold = 1 WHERE id = ?').run(naive.id); // lost update: sold ends at 1 every time
    db.prepare("INSERT INTO bookings (id, reference, user_id, event_id, tier_id, quantity, amount_kobo, status, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'pending', ?)")
      .run(`n-${b.id}`, `N-${b.id}`, b.id, naive.eventId, naive.id, new Date().toISOString());
    naiveWins += 1;
  }
}));
const naiveRows = db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE tier_id = ?').get(naive.id).n;
console.log(`NAIVE  : sold column says ${repo.getTier(naive.id).sold}, but ${naiveRows} bookings exist for 1 ticket.`);

// 2. the fixed way
const fixed = make('Fixed');
const results = await Promise.allSettled(buyers.map(async (b) => { await sleep(5); return services.bookings.create(b, { tierId: fixed.id, quantity: 1 }); }));
const wins = results.filter((r) => r.status === 'fulfilled').length;
const fixedRows = db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE tier_id = ?').get(fixed.id).n;
console.log(`FIXED  : ${wins} buyer succeeded, ${results.length - wins} were told SOLD_OUT. Booking rows: ${fixedRows}.`);
db.close();
