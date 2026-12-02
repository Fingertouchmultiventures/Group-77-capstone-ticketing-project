import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { requireInt, requireText } from '../domain/validation.js';

export function createWaitlistService({ repo, clock, config, seats }) {
  const withPosition = (w) => ({ ...w, position: w.status === 'waiting' ? repo.waitPosition(w) : null });

  return {
    join(user, input = {}) {
      const tierId = requireText(input.tierId, 'tierId', { max: 80 });
      const quantity = requireInt(input.quantity ?? 1, 'quantity', { min: 1, max: 10 });
      const tier = repo.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket type not found.');
      const event = repo.getEvent(tier.eventId);
      if (!event || event.status !== 'published') throw new DomainError('EVENT_NOT_PUBLISHED', 'This event is not open.');
      if (Date.parse(event.startsAt) <= clock.now()) throw new DomainError('EVENT_STARTED', 'This event has already started.');
      if (tier.left >= quantity) throw new DomainError('NOT_SOLD_OUT', 'Tickets are still available. Book them instead of joining the waitlist.');
      const entry = repo.insertWaitlist({ id: newId(), tierId, userId: user.id, quantity, joinedAt: clock.iso() });
      return withPosition(entry);
    },

    listMine(user) {
      // Settle any offers whose time is up so people never see a dead offer.
      seats.expireDue();
      return repo.waitlistForUser(user.id).map(withPosition);
    },

    // Take a place in line back (or turn an offer down).
    leave(user, id) {
      const entry = repo.getWaitlist(id);
      if (!entry || entry.userId !== user.id) throw new DomainError('NOT_FOUND', 'Waitlist entry not found.');
      if (entry.status === 'waiting') {
        if (!repo.setWaitlistStatus(id, 'waiting', 'left')) throw new DomainError('NOT_FOUND', 'Waitlist entry not found.');
        return { ok: true };
      }
      if (entry.status === 'offered') {
        const booking = repo.getBookingById(entry.bookingId);
        seats.giveUp(booking, 'cancelled', { cancelledAt: clock.iso() });
        return { ok: true };
      }
      throw new DomainError('BAD_TRANSITION', 'That waitlist spot is no longer active.');
    },

    // "Accept" confirms you want the held seats and gives you the normal hold time to pay.
    accept(user, id) {
      let entry = repo.getWaitlist(id);
      if (!entry || entry.userId !== user.id) throw new DomainError('NOT_FOUND', 'Waitlist entry not found.');
      if (entry.status === 'accepted') return { booking: repo.getBookingById(entry.bookingId) };
      if (entry.status !== 'offered') throw new DomainError('OFFER_EXPIRED', 'This offer is no longer available.');
      if (Date.parse(entry.offerExpiresAt) <= clock.now()) {
        seats.expireDue();
        throw new DomainError('OFFER_EXPIRED', 'This offer has expired. The seat went to the next person.');
      }
      if (!repo.setWaitlistStatus(id, 'offered', 'accepted')) throw new DomainError('OFFER_EXPIRED', 'This offer is no longer available.');
      const expiresAt = new Date(clock.now() + config.holdMinutes * 60_000).toISOString();
      repo.setBookingExpiry(entry.bookingId, expiresAt);
      return { booking: repo.getBookingById(entry.bookingId) };
    },
  };
}
