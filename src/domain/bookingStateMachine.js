// The life of a booking, as a table of allowed moves. Anything not listed is
// refused, so a bug elsewhere cannot, for example, pay for a cancelled booking.
import { DomainError } from './errors.js';

export const TRANSITIONS = {
  pending: ['paid', 'cancelled', 'expired'],
  paid: ['checked_in', 'cancelled'],
  checked_in: [],
  cancelled: [],
  expired: [],
};

export const STATES = Object.keys(TRANSITIONS);

export function canMove(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

export function assertMove(from, to) {
  if (!canMove(from, to)) {
    const code = from === 'expired' ? 'BOOKING_EXPIRED' : from === 'cancelled' ? 'ALREADY_CANCELLED' : 'BAD_TRANSITION';
    throw new DomainError(code, `A booking that is ${from.replace('_', ' ')} cannot become ${to.replace('_', ' ')}.`, { from, to });
  }
}
