import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, rejects, GOOD_CARD } from './helpers.js';
import { signTicket } from '../src/lib/ticketToken.js';

async function door() {
  const ctx = setup();
  const org = ctx.person('organizer');
  const staff = ctx.person('staff');
  const me = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(org, { tiers: [{ name: 'R', priceNaira: 500, capacity: 10 }] });
  ctx.services.events.assignStaff(org, event.id, { email: staff.email });
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 2 });
  await ctx.services.bookings.pay(me, b.reference, { card: GOOD_CARD });
  const { code } = ctx.services.bookings.ticket(me, b.reference);
  return { ctx, org, staff, me, event, tiers, booking: b, code };
}

test('a paid ticket is admitted once and the time is recorded', async () => {
  const { ctx, staff, event, code } = await door();
  const out = ctx.services.checkin.scan(staff, { eventId: event.id, code });
  assert.equal(out.admitted, true);
  assert.equal(out.quantity, 2);
  assert.deepEqual(out.stats, { expected: 2, admitted: 2 });
});

test('a second scan is a duplicate and shows when it was first used', async () => {
  const { ctx, staff, event, code } = await door();
  const first = ctx.services.checkin.scan(staff, { eventId: event.id, code });
  ctx.clock.advanceMinutes(5);
  const err = await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code }), 'DUPLICATE_SCAN');
  assert.equal(err.details.checkedInAt, first.checkedInAt);
});

test('forged, edited and invented codes are invalid', async () => {
  const { ctx, staff, event, code, booking } = await door();
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code: code.slice(0, -2) + 'xx' }), 'INVALID_TICKET');
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code: 'TK-AAAA-BBBB.zzz.yyy' }), 'INVALID_TICKET');
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code: 'hello' }), 'INVALID_TICKET');
  // Right shape, wrong secret.
  const forged = signTicket('f'.repeat(40), booking.reference, Date.now());
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code: forged }), 'INVALID_TICKET');
  // Genuine signature for a booking that does not exist.
  const ghost = signTicket(ctx.config.ticketSecret, 'TK-GHOS-TTTT', Date.now());
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code: ghost }), 'INVALID_TICKET');
});

test("a cancelled or refunded booking's code is rejected", async () => {
  const { ctx, staff, me, event, code, booking } = await door();
  await ctx.services.bookings.cancel(me, booking.reference);
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code }), 'BOOKING_CANCELLED');
});

test('a ticket for another event is rejected at this one', async () => {
  const { ctx, org, staff, me, event, code } = await door();
  const other = ctx.makeEvent(org, { title: 'Other night' });
  ctx.services.events.assignStaff(org, other.event.id, { email: staff.email });
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: other.event.id, code }), 'WRONG_EVENT');
  assert.equal(ctx.services.checkin.scan(staff, { eventId: event.id, code }).admitted, true);
});

test('only assigned staff or the event organizer may scan; attendees never', async () => {
  const { ctx, org, me, event, code } = await door();
  const stranger = ctx.person('staff');
  const otherOrg = ctx.person('organizer');
  await rejects(() => ctx.services.checkin.scan(stranger, { eventId: event.id, code }), 'FORBIDDEN');
  await rejects(() => ctx.services.checkin.scan(otherOrg, { eventId: event.id, code }), 'FORBIDDEN');
  await rejects(() => ctx.services.checkin.scan(me, { eventId: event.id, code }), 'FORBIDDEN');
  assert.equal(ctx.services.checkin.scan(org, { eventId: event.id, code }).admitted, true);
});

test('two staff scanning the same code at the same moment: exactly one is admitted', async () => {
  const { ctx, org, staff, event, code } = await door();
  const second = ctx.person('staff');
  ctx.services.events.assignStaff(org, event.id, { email: second.email });
  const tries = await Promise.allSettled([staff, second, staff, second].map(async (s) => ctx.services.checkin.scan(s, { eventId: event.id, code })));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 1);
  assert.ok(tries.filter((t) => t.status === 'rejected').every((t) => t.reason.code === 'DUPLICATE_SCAN'));
});

test('an unpaid booking has no valid entry', async () => {
  const { ctx, staff, me, event, tiers } = await door();
  const pending = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  const code = signTicket(ctx.config.ticketSecret, pending.reference, Date.now());
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code }), 'NOT_PAID');
});

test('staff can only be assigned if they have a staff account', async () => {
  const { ctx, org, event, me } = await door();
  await rejects(() => ctx.services.events.assignStaff(org, event.id, { email: me.email }), 'VALIDATION');
  await rejects(() => ctx.services.events.assignStaff(org, event.id, { email: 'nobody@test.dev' }), 'VALIDATION');
});
