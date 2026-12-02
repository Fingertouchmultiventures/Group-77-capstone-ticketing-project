import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { mergeSort } from '../src/domain/sorting.js';
import { searchEvents } from '../src/domain/eventSearch.js';
import { WaitlistQueue } from '../src/domain/waitlistQueue.js';
import { canMove, assertMove } from '../src/domain/bookingStateMachine.js';
import { formatNaira, nairaToKobo } from '../src/domain/money.js';
import { signTicket, verifyTicket } from '../src/lib/ticketToken.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-01T00:00:00Z');
const refundAt = (msBefore, amountKobo = 1_000_001) =>
  calculateRefund({ amountKobo, startsAt: new Date(NOW + msBefore).toISOString(), now: NOW });

test('refund: exactly 7 days is 100%, just under is 50%', () => {
  assert.equal(refundAt(7 * DAY).percent, 100);
  assert.equal(refundAt(7 * DAY - 1).percent, 50);
  assert.equal(refundAt(6 * DAY + 23 * HOUR).percent, 50);
});
test('refund: exactly 2 days is 50%, just under is nothing', () => {
  assert.equal(refundAt(2 * DAY).percent, 50);
  assert.equal(refundAt(2 * DAY - 1).percent, 0);
  assert.equal(refundAt(DAY).refundKobo, 0);
});
test('refund rounds down to a whole kobo and never exceeds what was paid', () => {
  assert.equal(refundAt(3 * DAY, 1_000_001).refundKobo, 500_000);
  assert.equal(refundAt(10 * DAY, 1_000_001).refundKobo, 1_000_001);
});
test('refund: an event that has started cannot be cancelled', () => {
  assert.throws(() => refundAt(0), { code: 'EVENT_STARTED' });
  assert.throws(() => refundAt(-HOUR), { code: 'EVENT_STARTED' });
});

test('merge sort is stable and does not change its input', () => {
  const input = [{ k: 2, id: 'a' }, { k: 1, id: 'b' }, { k: 2, id: 'c' }, { k: 1, id: 'd' }];
  const copy = structuredClone(input);
  const out = mergeSort(input, (x, y) => x.k - y.k);
  assert.deepEqual(out.map((x) => x.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(input, copy);
  assert.deepEqual(mergeSort([], () => 0), []);
});

const ev = (o) => ({
  id: o.id, title: 'Event', venue: 'Hall', description: '', category: 'Music', city: 'Lagos',
  startsAt: '2026-12-20T10:00:00Z', minPriceKobo: 0, seatsLeft: 5, ...o,
});
test('search filters by text, city, price, category and availability', () => {
  const list = [
    ev({ id: 1, title: 'Jazz Night', city: 'Abuja', minPriceKobo: 900000 }),
    ev({ id: 2, title: 'Dev Meetup', category: 'Technology', minPriceKobo: 500000 }),
    ev({ id: 3, title: 'Food Fair', venue: 'Freedom Park', seatsLeft: 0, minPriceKobo: 350000 }),
  ];
  assert.deepEqual(searchEvents(list, { q: 'jazz' }).map((e) => e.id), [1]);
  assert.deepEqual(searchEvents(list, { q: 'freedom' }).map((e) => e.id), [3]);
  assert.deepEqual(searchEvents(list, { city: 'abuja' }).map((e) => e.id), [1]);
  assert.deepEqual(searchEvents(list, { maxPriceKobo: 500000 }).map((e) => e.id), [2, 3]);
  assert.deepEqual(searchEvents(list, { category: 'technology' }).map((e) => e.id), [2]);
  assert.deepEqual(searchEvents(list, { onlyAvailable: true }).map((e) => e.id), [1, 2]);
});
test('search sorts by soonest, price and seats left', () => {
  const list = [
    ev({ id: 1, startsAt: '2026-12-25T10:00:00Z', minPriceKobo: 300, seatsLeft: 1 }),
    ev({ id: 2, startsAt: '2026-12-21T10:00:00Z', minPriceKobo: 900, seatsLeft: 9 }),
    ev({ id: 3, startsAt: '2026-12-23T10:00:00Z', minPriceKobo: 100, seatsLeft: 4 }),
  ];
  assert.deepEqual(searchEvents(list, { sort: 'soonest' }).map((e) => e.id), [2, 3, 1]);
  assert.deepEqual(searchEvents(list, { sort: 'price' }).map((e) => e.id), [3, 1, 2]);
  assert.deepEqual(searchEvents(list, { sort: 'available' }).map((e) => e.id), [2, 3, 1]);
});

test('waitlist queue is first in, first out', () => {
  const q = new WaitlistQueue();
  ['A', 'B', 'C'].forEach((x) => q.enqueue(x));
  assert.equal(q.peek(), 'A');
  assert.equal(q.dequeue(), 'A');
  assert.deepEqual(q.toArray(), ['B', 'C']);
  q.dequeue(); q.dequeue();
  assert.equal(q.dequeue(), undefined);
  assert.equal(q.size, 0);
});

test('booking state machine allows only listed moves', () => {
  assert.ok(canMove('pending', 'paid'));
  assert.ok(canMove('paid', 'checked_in'));
  assert.ok(!canMove('cancelled', 'paid'));
  assert.ok(!canMove('checked_in', 'cancelled'));
  assert.throws(() => assertMove('expired', 'paid'), { code: 'BOOKING_EXPIRED' });
  assert.throws(() => assertMove('cancelled', 'paid'), { code: 'ALREADY_CANCELLED' });
});

test('money: whole kobo, formatted with a naira sign', () => {
  assert.equal(nairaToKobo(12500), 1_250_000);
  assert.equal(nairaToKobo(0.1 + 0.2), 30);
  assert.equal(formatNaira(1_250_000), '₦12,500');
  assert.equal(formatNaira(1_250_050), '₦12,500.50');
});

test('ticket codes: genuine verifies, edited or invented ones do not', () => {
  const secret = 's'.repeat(40);
  const code = signTicket(secret, 'TK-ABCD-EFGH', 1_000);
  assert.equal(verifyTicket(secret, code), 'TK-ABCD-EFGH');
  assert.equal(verifyTicket(secret, code.replace('EFGH', 'EFGJ')), null);
  assert.equal(verifyTicket('x'.repeat(40), code), null);
  assert.equal(verifyTicket(secret, 'TK-ABCD-EFGH.abc.def'), null);
  assert.equal(verifyTicket(secret, 'garbage'), null);
  assert.ok(!code.includes('@'), 'no personal data in the code');
});

test('passwords are hashed and verified', () => {
  const h = hashPassword('Password123');
  assert.ok(!h.includes('Password123'));
  assert.ok(verifyPassword('Password123', h));
  assert.ok(!verifyPassword('password123', h));
});
