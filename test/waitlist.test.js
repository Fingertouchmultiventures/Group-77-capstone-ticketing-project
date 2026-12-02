import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, rejects, GOOD_CARD } from './helpers.js';

// A one-seat tier that is already sold out to `holder`.
async function soldOut() {
  const ctx = setup();
  const org = ctx.person('organizer');
  const holder = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(org, { tiers: [{ name: 'Table', priceNaira: 900, capacity: 1 }] });
  const b = ctx.services.bookings.create(holder, { tierId: tiers[0].id, quantity: 1 });
  await ctx.services.bookings.pay(holder, b.reference, { card: GOOD_CARD });
  const [A, B, C] = [ctx.person('attendee', 'A'), ctx.person('attendee', 'B'), ctx.person('attendee', 'C')];
  return { ctx, org, holder, booking: b, event, tierId: tiers[0].id, A, B, C };
}

test('joining the waitlist: only when sold out, once, at the end of the line', async () => {
  const { ctx, A, B, tierId, org } = await soldOut();
  const spare = ctx.makeEvent(org, { title: 'Roomy' }).tiers[0];
  assert.throws(() => ctx.services.waitlist.join(A, { tierId: spare.id, quantity: 1 }), { code: 'NOT_SOLD_OUT' });
  assert.equal(ctx.services.waitlist.join(A, { tierId, quantity: 1 }).position, 1);
  assert.equal(ctx.services.waitlist.join(B, { tierId, quantity: 1 }).position, 2);
  assert.throws(() => ctx.services.waitlist.join(A, { tierId, quantity: 1 }), { code: 'ALREADY_ON_WAITLIST' });
});

test('a freed seat is offered to the person who waited longest, and held for them', async () => {
  const { ctx, holder, booking, A, B, C, tierId } = await soldOut();
  for (const p of [A, B, C]) ctx.services.waitlist.join(p, { tierId, quantity: 1 });
  await ctx.services.bookings.cancel(holder, booking.reference);

  const offerA = ctx.services.waitlist.listMine(A)[0];
  assert.equal(offerA.status, 'offered');
  assert.equal(ctx.services.waitlist.listMine(B)[0].status, 'waiting');
  // The seat is held for A: nobody else can book it.
  assert.equal(ctx.repo.getTier(tierId).left, 0);
  await rejects(() => ctx.services.bookings.create(C, { tierId, quantity: 1 }), 'SOLD_OUT');
  // A accepts and pays.
  const { booking: held } = ctx.services.waitlist.accept(A, offerA.id);
  assert.equal(held.status, 'pending');
  const paid = await ctx.services.bookings.pay(A, held.reference, { card: GOOD_CARD });
  assert.equal(paid.booking.status, 'paid');
  assert.equal(ctx.services.waitlist.listMine(A)[0].status, 'accepted');
});

test('an offer that is not taken in time passes to the next person', async () => {
  const { ctx, holder, booking, A, B, tierId } = await soldOut();
  ctx.services.waitlist.join(A, { tierId, quantity: 1 });
  ctx.services.waitlist.join(B, { tierId, quantity: 1 });
  await ctx.services.bookings.cancel(holder, booking.reference);
  const offerA = ctx.services.waitlist.listMine(A)[0];
  ctx.clock.advanceMinutes(31);
  ctx.services.maintenance();
  assert.equal(ctx.services.waitlist.listMine(A).length, 0, 'A no longer has a live spot');
  assert.equal(ctx.services.waitlist.listMine(B)[0].status, 'offered');
  assert.equal(ctx.repo.getTier(tierId).left, 0, 'the seat is now held for B');
  assert.throws(() => ctx.services.waitlist.accept(A, offerA.id), { code: 'OFFER_EXPIRED' });
});

test('accepting after the deadline is rejected even if the job has not run', async () => {
  const { ctx, holder, booking, A, tierId } = await soldOut();
  ctx.services.waitlist.join(A, { tierId, quantity: 1 });
  await ctx.services.bookings.cancel(holder, booking.reference);
  const offer = ctx.services.waitlist.listMine(A)[0];
  ctx.clock.advanceMinutes(45);
  assert.throws(() => ctx.services.waitlist.accept(A, offer.id), { code: 'OFFER_EXPIRED' });
  assert.equal(ctx.repo.getTier(tierId).left, 1, 'with nobody else waiting, the seat is free again');
});

test('declining an offer frees the seat for the next in line', async () => {
  const { ctx, holder, booking, A, B, tierId } = await soldOut();
  ctx.services.waitlist.join(A, { tierId, quantity: 1 });
  ctx.services.waitlist.join(B, { tierId, quantity: 1 });
  await ctx.services.bookings.cancel(holder, booking.reference);
  ctx.services.waitlist.leave(A, ctx.services.waitlist.listMine(A)[0].id);
  assert.equal(ctx.services.waitlist.listMine(B)[0].status, 'offered');
});

test('strict order: a big party at the front is not skipped by a single behind them', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const holder = ctx.person('attendee');
  const { tiers } = ctx.makeEvent(org, { tiers: [{ name: 'T', priceNaira: 100, capacity: 2 }] });
  const b = ctx.services.bookings.create(holder, { tierId: tiers[0].id, quantity: 2 });
  const [P, Q] = [ctx.person('attendee'), ctx.person('attendee')];
  ctx.services.waitlist.join(P, { tierId: tiers[0].id, quantity: 2 });
  ctx.services.waitlist.join(Q, { tierId: tiers[0].id, quantity: 1 });
  await ctx.services.bookings.cancel(holder, b.reference);
  assert.equal(ctx.services.waitlist.listMine(P)[0].status, 'offered');
  assert.equal(ctx.services.waitlist.listMine(Q)[0].status, 'waiting');
});

test('raising capacity offers the new seats to the waitlist', async () => {
  const { ctx, org, A, tierId } = await soldOut();
  ctx.services.waitlist.join(A, { tierId, quantity: 1 });
  ctx.services.events.updateTier(org, tierId, { capacity: 2 });
  assert.equal(ctx.services.waitlist.listMine(A)[0].status, 'offered');
});
