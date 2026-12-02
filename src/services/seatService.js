// Everything that takes seats or gives them back lives here, so seats are
// counted in one place. Two promises this file keeps:
//   1. Seats are taken with one atomic statement (no overselling).
//   2. A booking gives its seats back exactly once, because the status change
//      (compare-and-set) must succeed before the seats are released.
import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';

export function createSeatService({ repo, clock, config }) {
  const minutesFromNow = (m) => new Date(clock.now() + m * 60_000).toISOString();

  function holdSeats({ userId, tier, quantity, holdMinutes, fromWaitlist = false }) {
    return repo.tx(() => {
      if (!repo.reserveSeats(tier.id, quantity)) {
        const fresh = repo.getTier(tier.id);
        if (fresh.left <= 0) throw new DomainError('SOLD_OUT', 'This ticket type is sold out.', { tierId: tier.id });
        throw new DomainError('NOT_ENOUGH_SEATS', `Only ${fresh.left} left for this ticket type.`, { left: fresh.left });
      }
      return repo.insertBooking({
        id: newId(),
        reference: newReference(),
        userId,
        eventId: tier.eventId,
        tierId: tier.id,
        quantity,
        amountKobo: tier.priceKobo * quantity,
        fromWaitlist,
        createdAt: clock.iso(),
        expiresAt: minutesFromNow(holdMinutes),
      });
    });
  }

  // Give a booking up (cancelled or expired). Returns true only for the one
  // caller whose status change wins; that caller releases the seats.
  function giveUp(booking, to, fields = {}) {
    const won = repo.tx(() => {
      if (!repo.transition(booking.id, booking.status, to, fields)) return false;
      repo.releaseSeats(booking.tierId, booking.quantity);
      return true;
    });
    if (!won) return false;
    const entry = repo.waitlistByBooking(booking.id);
    if (entry && entry.status === 'offered') {
      repo.setWaitlistStatus(entry.id, 'offered', to === 'expired' ? 'expired' : 'left');
    }
    offerNext(booking.tierId);
    return true;
  }

  // Offer freed seats to the people who have waited longest, strictly in
  // order. If the first person in line wants more seats than are free, we
  // wait rather than skip them: skipping would let later joiners jump the queue.
  function offerNext(tierId) {
    for (;;) {
      const tier = repo.getTier(tierId);
      if (!tier) return;
      const event = repo.getEvent(tier.eventId);
      if (!event || event.status !== 'published' || Date.parse(event.startsAt) <= clock.now()) return;
      const next = repo.waitingForTier(tierId)[0];
      if (!next || tier.left < next.quantity) return;
      const offered = repo.tx(() => {
        // Claim the queue entry first so two callers cannot offer the same person twice.
        if (!repo.setWaitlistStatus(next.id, 'waiting', 'offered')) return false;
        const booking = holdSeats({ userId: next.userId, tier, quantity: next.quantity, holdMinutes: config.offerMinutes, fromWaitlist: true });
        repo.setWaitlistStatus(next.id, 'offered', 'offered', {
          offeredAt: clock.iso(), offerExpiresAt: booking.expiresAt, bookingId: booking.id,
        });
        return true;
      });
      if (!offered) return;
    }
  }

  // The scheduled job: let go of unpaid bookings (including unclaimed offers)
  // whose time is up, then offer the freed seats on.
  function expireDue() {
    let expired = 0;
    for (const id of repo.pendingExpiredBefore(clock.iso())) {
      const booking = repo.getBookingById(id);
      if (booking && giveUp(booking, 'expired')) expired += 1;
    }
    for (const tierId of repo.tiersWithWaiting()) offerNext(tierId);
    return { expired };
  }

  return { holdSeats, giveUp, offerNext, expireDue };
}
