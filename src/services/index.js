// Wires the services together. Everything they need is passed in, so tests
// can swap the clock, the database or the payment gateway.
import { createAuthService } from './authService.js';
import { createSeatService } from './seatService.js';
import { createEventService } from './eventService.js';
import { createBookingService } from './bookingService.js';
import { createWaitlistService } from './waitlistService.js';
import { createCheckinService } from './checkinService.js';

export function createServices(deps) {
  const seats = createSeatService(deps);
  const withSeats = { ...deps, seats };
  return {
    seats,
    auth: createAuthService(deps),
    events: createEventService(withSeats),
    bookings: createBookingService(withSeats),
    waitlist: createWaitlistService(withSeats),
    checkin: createCheckinService(deps),
    // The scheduled job. Tests call it directly; the server runs it on a timer.
    maintenance: () => seats.expireDue(),
  };
}
