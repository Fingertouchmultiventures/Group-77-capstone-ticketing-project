// Refund rule: the closer the event, the less comes back.
//   7 days or more before the start  -> 100%
//   2 days or more                   -> 50%
//   less than 2 days                 -> nothing
// An exact boundary (exactly 7 days, exactly 2 days) belongs to the better tier.
import { DomainError } from './errors.js';
import { percentOf } from './money.js';

const DAY = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountKobo, startsAt, now }) {
  const start = Date.parse(startsAt);
  const nowMs = typeof now === 'number' ? now : Date.parse(now);
  if (nowMs >= start) throw new DomainError('EVENT_STARTED', 'This event has already started, so it cannot be cancelled.');
  const remaining = start - nowMs;
  let percent = 0;
  if (remaining >= 7 * DAY) percent = 100;
  else if (remaining >= 2 * DAY) percent = 50;
  return { percent, refundKobo: percentOf(amountKobo, percent) };
}
