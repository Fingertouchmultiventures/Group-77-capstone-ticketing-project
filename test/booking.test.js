import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, rejects, DAY, GOOD_CARD } from './helpers.js';

const pay = (ctx, user, ref) => ctx.services.bookings.pay(user, ref, { method: 'card', card: GOOD_CARD });

test('book, then pay: pending becomes paid and the seats stay taken', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 2 });
  assert.equal(b.status, 'pending');
  assert.equal(b.amountKobo, 200_000);
  assert.equal(ctx.repo.getTier(tiers[0].id).left, 3);
  const { booking, alreadyPaid } = await pay(ctx, me, b.reference);
  assert.equal(booking.status, 'paid');
  assert.equal(alreadyPaid, false);
  assert.equal(ctx.repo.getTier(tiers[0].id).left, 3);
});

test('asking for more than is left is refused with a clear code', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org, { tiers: [{ name: 'R', priceNaira: 100, capacity: 3 }] });
  await rejects(() => ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 4 }), 'NOT_ENOUGH_SEATS');
  ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 3 });
  await rejects(() => ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 }), 'SOLD_OUT');
});

test('validation: quantity must be a whole number from 1 to 10', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  for (const quantity of [0, -1, 1.5, '2', 11, null]) {
    await rejects(() => ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity }), 'VALIDATION');
  }
});

test('draft and started events cannot be booked', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(org);
  ctx.services.events.unpublish(org, event.id);
  await rejects(() => ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 }), 'EVENT_NOT_PUBLISHED');
  ctx.services.events.publish(org, event.id);
  ctx.clock.advanceDays(11);
  await rejects(() => ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 }), 'EVENT_STARTED');
});

test('a declined card leaves the booking pending; a good card then succeeds', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  await rejects(ctx.services.bookings.pay(me, b.reference, { card: { number: '4000000000000002' } }), 'PAYMENT_DECLINED');
  await rejects(ctx.services.bookings.pay(me, b.reference, { card: { number: '1234' } }), 'VALIDATION');
  assert.equal(ctx.services.bookings.get(me, b.reference).status, 'pending');
  assert.equal((await pay(ctx, me, b.reference)).booking.status, 'paid');
});

test('paying twice is idempotent: one charge, same booking', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  const first = await pay(ctx, me, b.reference);
  const second = await pay(ctx, me, b.reference);
  assert.equal(second.alreadyPaid, true);
  assert.equal(second.booking.chargeId, first.booking.chargeId);
});

test("nobody can read or pay someone else's booking", async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const other = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  assert.throws(() => ctx.services.bookings.get(other, b.reference), { code: 'NOT_FOUND' });
  await rejects(pay(ctx, other, b.reference), 'NOT_FOUND');
  assert.equal(ctx.services.bookings.listMine(other).length, 0);
});

test('an unpaid hold expires, releases its seats once, and cannot be paid', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 2 });
  ctx.clock.advanceMinutes(14);
  assert.equal(ctx.services.maintenance().expired, 0, 'still inside the hold time');
  ctx.clock.advanceMinutes(2);
  assert.equal(ctx.services.maintenance().expired, 1);
  assert.equal(ctx.services.maintenance().expired, 0, 'running the job again changes nothing');
  assert.equal(ctx.repo.getTier(tiers[0].id).left, 5);
  await rejects(pay(ctx, me, b.reference), 'BOOKING_EXPIRED');
});

test('the expiry job leaves paid bookings alone', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  await pay(ctx, me, b.reference);
  ctx.clock.advanceMinutes(60);
  assert.equal(ctx.services.maintenance().expired, 0);
  assert.equal(ctx.services.bookings.get(me, b.reference).status, 'paid');
});

test('a hold that ran out is noticed even before the job runs', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  ctx.clock.advanceMinutes(20);
  await rejects(pay(ctx, me, b.reference), 'BOOKING_EXPIRED');
  assert.equal(ctx.repo.getTier(tiers[0].id).left, 5);
});

// ---- refunds
async function paidBooking(daysAway, quantity = 1) {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org, { days: daysAway, tiers: [{ name: 'R', priceNaira: 1000, capacity: 5 }] });
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity });
  await pay(ctx, me, b.reference);
  return { ctx, me, ref: b.reference, tierId: tiers[0].id };
}

test('refund: 10 days out gets 100% back and the seats are released', async () => {
  const { ctx, me, ref, tierId } = await paidBooking(10, 2);
  assert.deepEqual(ctx.services.bookings.refundPreview(me, ref), { percent: 100, refundKobo: 200_000 });
  const out = await ctx.services.bookings.cancel(me, ref);
  assert.equal(out.status, 'cancelled');
  assert.equal(out.refundKobo, 200_000);
  assert.ok(out.refundId);
  assert.equal(ctx.repo.getTier(tierId).left, 5);
});

test('refund: 3 days out gets 50%, 1 day out gets nothing but still frees the seat', async () => {
  const a = await paidBooking(3);
  assert.equal((await a.ctx.services.bookings.cancel(a.me, a.ref)).refundKobo, 50_000);
  const b = await paidBooking(1);
  const out = await b.ctx.services.bookings.cancel(b.me, b.ref);
  assert.equal(out.refundKobo, 0);
  assert.equal(b.ctx.repo.getTier(b.tierId).left, 5);
});

test('cancelling twice is rejected and seats are not released a second time', async () => {
  const { ctx, me, ref, tierId } = await paidBooking(10);
  const other = ctx.person('attendee');
  await ctx.services.bookings.cancel(me, ref);
  // Someone else books a seat; a second cancel must not hand back a seat that is no longer free.
  ctx.services.bookings.create(other, { tierId, quantity: 1 });
  await rejects(ctx.services.bookings.cancel(me, ref), 'ALREADY_CANCELLED');
  assert.equal(ctx.repo.getTier(tierId).left, 4);
});

test('two cancels at the same moment: exactly one wins', async () => {
  const { ctx, me, ref, tierId } = await paidBooking(10, 2);
  const results = await Promise.allSettled([ctx.services.bookings.cancel(me, ref), ctx.services.bookings.cancel(me, ref)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(ctx.repo.getTier(tierId).left, 5);
});

test('cancelling a pending booking just frees the seats', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 2 });
  const out = await ctx.services.bookings.cancel(me, b.reference);
  assert.equal(out.status, 'cancelled');
  assert.equal(out.refundKobo, 0);
  assert.equal(ctx.repo.getTier(tiers[0].id).left, 5);
});

test('after the event has started, a paid booking cannot be cancelled', async () => {
  const { ctx, me, ref } = await paidBooking(1);
  ctx.clock.advanceDays(2);
  await rejects(ctx.services.bookings.cancel(me, ref), 'EVENT_STARTED');
});

test('only paid bookings get a ticket code', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org);
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  assert.throws(() => ctx.services.bookings.ticket(me, b.reference), { code: 'NOT_PAID' });
  await pay(ctx, me, b.reference);
  assert.match(ctx.services.bookings.ticket(me, b.reference).code, /^TK-/);
});

// ---- organizer rules
test('organizers manage only their own events; capacity cannot drop below sold', async () => {
  const ctx = setup();
  const a = ctx.person('organizer');
  const b = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(a);
  assert.throws(() => ctx.services.events.update(b, event.id, { title: 'Hijack' }), { code: 'FORBIDDEN' });
  assert.throws(() => ctx.services.events.publish(b, event.id), { code: 'FORBIDDEN' });
  assert.throws(() => ctx.services.events.bookingsFor(b, event.id), { code: 'FORBIDDEN' });
  ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 4 });
  assert.throws(() => ctx.services.events.updateTier(a, tiers[0].id, { capacity: 3 }), { code: 'BELOW_SOLD' });
  assert.equal(ctx.services.events.updateTier(a, tiers[0].id, { capacity: 4 }).left, 0);
});

test('an event with no ticket types cannot be published; drafts are hidden from the public', () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const e = ctx.services.events.create(org, { title: 'Draft', city: 'Lagos', startsAt: new Date(ctx.clock.now() + 5 * DAY).toISOString() });
  assert.throws(() => ctx.services.events.publish(org, e.id), { code: 'VALIDATION' });
  assert.throws(() => ctx.services.events.getDetail(e.id, null), { code: 'NOT_FOUND' });
  assert.equal(ctx.services.events.getDetail(e.id, org).id, e.id);
  assert.equal(ctx.services.events.listPublic().total, 0);
});

test('public list shows sold-out events as sold out and filters work end to end', () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org, { title: 'Tiny Show', tiers: [{ name: 'R', priceNaira: 500, capacity: 1 }] });
  ctx.makeEvent(org, { title: 'Big Show', days: 5, tiers: [{ name: 'R', priceNaira: 8000, capacity: 50 }] });
  ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  const all = ctx.services.events.listPublic({ sort: 'soonest' });
  assert.deepEqual(all.events.map((e) => e.title), ['Big Show', 'Tiny Show']);
  assert.equal(all.events.find((e) => e.title === 'Tiny Show').soldOut, true);
  assert.deepEqual(ctx.services.events.listPublic({ maxPrice: '1000' }).events.map((e) => e.title), ['Tiny Show']);
  assert.deepEqual(ctx.services.events.listPublic({ available: 'true' }).events.map((e) => e.title), ['Big Show']);
  assert.throws(() => ctx.services.events.listPublic({ maxPrice: 'abc' }), { code: 'VALIDATION' });
});

test('CSV export neutralises spreadsheet formulas in names', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.services.auth.signup({ name: '=HYPERLINK("x")', email: 'evil@test.dev', password: 'Password123', role: 'attendee' }).user;
  const { event, tiers } = ctx.makeEvent(org);
  ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  const { text } = ctx.services.events.bookingsCsv(org, event.id);
  assert.ok(text.includes(`"'=HYPERLINK(""x"")"`), text);
});
