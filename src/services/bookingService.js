import { DomainError } from '../domain/errors.js';
import { requireInt, requireText } from '../domain/validation.js';
import { assertMove } from '../domain/bookingStateMachine.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { signTicket } from '../lib/ticketToken.js';

export function createBookingService({ repo, clock, config, gateway, seats }) {
  const hasStarted = (event) => Date.parse(event.startsAt) <= clock.now();

  function ownBooking(user, reference) {
    const booking = repo.getBookingByReference(String(reference || ''));
    // Someone else's booking looks the same as a missing one.
    if (!booking || booking.userId !== user.id) throw new DomainError('NOT_FOUND', 'Booking not found.');
    return booking;
  }

  // If a pending booking's time ran out and the job has not caught it yet, do it now.
  function expireIfDue(booking) {
    if (booking.status === 'pending' && booking.expiresAt && Date.parse(booking.expiresAt) <= clock.now()) {
      seats.giveUp(booking, 'expired');
      return repo.getBookingById(booking.id);
    }
    return booking;
  }

  const view = (b) => ({ ...b, canCancel: b.status === 'pending' || b.status === 'paid' });

  return {
    create(user, input = {}) {
      const tierId = requireText(input.tierId, 'tierId', { max: 80 });
      const quantity = requireInt(input.quantity, 'quantity', { min: 1, max: 10 });
      const tier = repo.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket type not found.');
      const event = repo.getEvent(tier.eventId);
      if (!event || event.status !== 'published') throw new DomainError('EVENT_NOT_PUBLISHED', 'This event is not open for booking.');
      if (hasStarted(event)) throw new DomainError('EVENT_STARTED', 'This event has already started.');
      return view(seats.holdSeats({ userId: user.id, tier, quantity, holdMinutes: config.holdMinutes }));
    },

    get(user, reference) {
      return view(expireIfDue(ownBooking(user, reference)));
    },

    listMine(user) {
      return repo.bookingsForUser(user.id).map((b) => view(expireIfDue(b)));
    },

    // Pay for a pending booking. Safe to retry: paying twice returns the paid booking.
    async pay(user, reference, input = {}) {
      let booking = expireIfDue(ownBooking(user, reference));
      if (booking.status === 'paid' || booking.status === 'checked_in') return { booking: view(booking), alreadyPaid: true };
      assertMove(booking.status, 'paid'); // throws BOOKING_EXPIRED / ALREADY_CANCELLED

      const charge = await gateway.charge({
        reference: booking.reference,
        amountKobo: booking.amountKobo,
        method: input.method || 'card',
        card: input.card,
      });

      const paid = repo.transition(booking.id, 'pending', 'paid', { chargeId: charge.chargeId, paidAt: clock.iso() });
      if (!paid) {
        // The hold ran out (or it was cancelled) while the charge was in flight: give the money back.
        await gateway.refund({ chargeId: charge.chargeId, amountKobo: booking.amountKobo });
        const fresh = repo.getBookingById(booking.id);
        if (fresh.status === 'paid') return { booking: view(fresh), alreadyPaid: true };
        throw new DomainError('BOOKING_EXPIRED', 'Your hold ran out while paying. You have not been charged.');
      }
      booking = repo.getBookingById(booking.id);
      const entry = repo.waitlistByBooking(booking.id);
      if (entry && entry.status === 'offered') repo.setWaitlistStatus(entry.id, 'offered', 'accepted');
      return { booking: view(booking), alreadyPaid: false };
    },

    refundPreview(user, reference) {
      const booking = ownBooking(user, reference);
      if (booking.status === 'pending') return { percent: 0, refundKobo: 0, note: 'Nothing has been charged yet.' };
      if (booking.status !== 'paid') throw new DomainError(booking.status === 'checked_in' ? 'BAD_TRANSITION' : 'ALREADY_CANCELLED', 'This booking cannot be cancelled.');
      const event = repo.getEvent(booking.eventId);
      const { percent, refundKobo } = calculateRefund({ amountKobo: booking.amountKobo, startsAt: event.startsAt, now: clock.now() });
      return { percent, refundKobo };
    },

    async cancel(user, reference) {
      const booking = expireIfDue(ownBooking(user, reference));

      if (booking.status === 'pending') {
        if (!seats.giveUp(booking, 'cancelled', { cancelledAt: clock.iso() })) {
          throw new DomainError('ALREADY_CANCELLED', 'This booking was already cancelled.');
        }
        return view(repo.getBookingById(booking.id));
      }

      assertMove(booking.status, 'cancelled'); // paid is the only other state that may cancel
      const event = repo.getEvent(booking.eventId);
      const { refundKobo } = calculateRefund({ amountKobo: booking.amountKobo, startsAt: event.startsAt, now: clock.now() });
      // Refund first (the gateway returns the same refund if asked twice), then flip the status.
      // Only the caller whose status change wins releases the seats.
      let refundId = null;
      if (refundKobo > 0) refundId = (await gateway.refund({ chargeId: booking.chargeId, amountKobo: refundKobo })).refundId;
      const won = seats.giveUp(booking, 'cancelled', { cancelledAt: clock.iso(), refundKobo, refundId });
      if (!won) throw new DomainError('ALREADY_CANCELLED', 'This booking was already cancelled.');
      return view(repo.getBookingById(booking.id));
    },

    // The signed text for the QR code. Only paid (or already used) bookings get one.
    ticket(user, reference) {
      const booking = ownBooking(user, reference);
      if (booking.status !== 'paid' && booking.status !== 'checked_in') throw new DomainError('NOT_PAID', 'Only paid bookings have a ticket.');
      return { reference: booking.reference, code: signTicket(config.ticketSecret, booking.reference, Date.parse(booking.paidAt)) };
    },
  };
}
