// The door. Staff scan a ticket's QR text; we decide whether to let the
// person in. A ticket gets in once, and only at its own event.
import { DomainError } from '../domain/errors.js';
import { requireText } from '../domain/validation.js';
import { verifyTicket } from '../lib/ticketToken.js';

export function createCheckinService({ repo, clock, config }) {
  function mayScan(user, eventId) {
    const event = repo.getEvent(eventId);
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found.');
    if (user.role === 'staff' && repo.isAssigned(eventId, user.id)) return event;
    if (user.role === 'organizer' && event.organizerId === user.id) return event;
    throw new DomainError('FORBIDDEN', 'You are not assigned to this event.');
  }

  function stats(eventId) {
    const bookings = repo.bookingsForEvent(eventId);
    const valid = bookings.filter((b) => b.status === 'paid' || b.status === 'checked_in');
    return {
      // Counted in people: one "Table for 10" ticket is ten guests.
      expected: valid.reduce((n, b) => n + b.guests, 0),
      admitted: valid.filter((b) => b.status === 'checked_in').reduce((n, b) => n + b.guests, 0),
    };
  }

  return {
    stats(user, eventId) {
      mayScan(user, eventId);
      return stats(eventId);
    },

    scan(user, input = {}) {
      const eventId = requireText(input.eventId, 'eventId', { max: 80 });
      const code = requireText(input.code, 'code', { max: 200 });
      mayScan(user, eventId);

      const reference = verifyTicket(config.ticketSecret, code);
      const booking = reference && repo.getBookingByReference(reference);
      if (!booking) throw new DomainError('INVALID_TICKET', 'This code is not a genuine ticket.');
      if (booking.eventId !== eventId) throw new DomainError('WRONG_EVENT', 'This ticket is for a different event.', { eventTitle: booking.eventTitle });
      if (booking.status === 'cancelled' || booking.status === 'expired') throw new DomainError('BOOKING_CANCELLED', 'This booking was cancelled or refunded.');
      if (booking.status === 'pending') throw new DomainError('NOT_PAID', 'This booking has not been paid.');

      const duplicate = (b) => new DomainError('DUPLICATE_SCAN', 'This ticket was already used.', { checkedInAt: b.checkedInAt, reference: b.reference });
      if (booking.status === 'checked_in') throw duplicate(booking);

      // One atomic UPDATE decides the winner if two staff scan at the same moment.
      const at = clock.iso();
      if (!repo.checkIn(booking.id, at, user.id)) throw duplicate(repo.getBookingById(booking.id));

      return {
        admitted: true,
        reference: booking.reference,
        attendee: booking.userName,
        tier: booking.tierName,
        quantity: booking.quantity,
        guests: booking.guests,
        checkedInAt: at,
        stats: stats(eventId),
      };
    },
  };
}
