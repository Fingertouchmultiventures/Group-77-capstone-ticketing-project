// The whole API in one table. Each entry says who may call it, what it does,
// and which service function handles it. openapi.js reads the same table, so
// the documentation can never drift from the real routes.
export function buildRoutes({ services, config, clock }) {
  const { auth, events, bookings, waitlist, checkin } = services;
  const R = (method, path, access, summary, handler, extra = {}) => ({ method, path, auth: access, summary, handler, ...extra });
  const created = (data) => ({ status: 201, data });

  return [
    R('GET', '/health', 'public', 'Health check', () => ({ ok: true, time: clock.iso() }), { tag: 'System' }),
    R('GET', '/api/config', 'public', 'Public settings the website needs', () => ({
      holdMinutes: config.holdMinutes,
      offerMinutes: config.offerMinutes,
      transfer: config.transfer,
      testCards: { approved: '4242 4242 4242 4242', declined: '4000 0000 0000 0002' },
    }), { tag: 'System' }),

    // ---- accounts
    R('POST', '/api/auth/signup', 'public', 'Create an account', ({ body }) => created(auth.signup(body)), { tag: 'Accounts', limit: 'login', body: ['name', 'email', 'password', 'role'] }),
    R('POST', '/api/auth/login', 'public', 'Sign in', ({ body }) => auth.login(body), { tag: 'Accounts', limit: 'login', body: ['email', 'password'] }),
    R('GET', '/api/auth/me', 'user', 'Who am I', ({ user }) => ({ user }), { tag: 'Accounts' }),

    // ---- public events
    R('GET', '/api/meta', 'public', 'Cities and categories for the filters', () => events.meta(), { tag: 'Events' }),
    R('GET', '/api/tier-presets', 'public', 'Ready-made ticket types (Regular, VIP, Sapphire, Emerald, tables)', () => events.tierPresets(), { tag: 'Events' }),
    R('GET', '/api/events', 'public', 'Search, filter and sort published events', ({ query }) => events.listPublic(query), {
      tag: 'Events', query: ['q', 'city', 'category', 'maxPrice', 'from', 'to', 'available', 'sort'],
    }),
    R('GET', '/api/events/:id', 'public', 'One event with its ticket types', ({ params, user }) => events.getDetail(params.id, user), { tag: 'Events', optionalAuth: true }),

    // ---- organizer
    R('GET', '/api/organizer/events', ['organizer'], 'My events with sales figures', ({ user }) => ({ events: events.organizerEvents(user) }), { tag: 'Organizer' }),
    R('POST', '/api/events', ['organizer'], 'Create a draft event', ({ user, body }) => created(events.create(user, body)), { tag: 'Organizer', body: ['title', 'description', 'category', 'cover', 'city', 'venue', 'startsAt', 'endsAt'] }),
    R('PATCH', '/api/events/:id', ['organizer'], 'Edit my event', ({ user, params, body }) => events.update(user, params.id, body), { tag: 'Organizer' }),
    R('POST', '/api/events/:id/publish', ['organizer'], 'Publish an event', ({ user, params }) => events.publish(user, params.id), { tag: 'Organizer' }),
    R('POST', '/api/events/:id/unpublish', ['organizer'], 'Take an event back to draft', ({ user, params }) => events.unpublish(user, params.id), { tag: 'Organizer' }),
    R('POST', '/api/events/:id/tiers', ['organizer'], 'Add a ticket type', ({ user, params, body }) => created(events.addTier(user, params.id, body)), { tag: 'Organizer', body: ['name', 'priceNaira', 'capacity', 'admits', 'description'] }),
    R('PATCH', '/api/tiers/:id', ['organizer'], 'Change a ticket type', ({ user, params, body }) => events.updateTier(user, params.id, body), { tag: 'Organizer' }),
    R('GET', '/api/events/:id/bookings', ['organizer'], 'Bookings for my event', ({ user, params }) => ({ bookings: events.bookingsFor(user, params.id) }), { tag: 'Organizer' }),
    R('GET', '/api/events/:id/bookings.csv', ['organizer'], 'Export bookings as CSV', ({ user, params }) => {
      const file = events.bookingsCsv(user, params.id);
      return { raw: { contentType: 'text/csv; charset=utf-8', body: file.text, headers: { 'Content-Disposition': `attachment; filename="${file.filename}"` } } };
    }, { tag: 'Organizer' }),
    R('GET', '/api/events/:id/staff', ['organizer'], 'Staff assigned to my event', ({ user, params }) => ({ staff: events.staffFor(user, params.id) }), { tag: 'Organizer' }),
    R('POST', '/api/events/:id/staff', ['organizer'], 'Assign a staff member by email', ({ user, params, body }) => ({ staff: events.assignStaff(user, params.id, body) }), { tag: 'Organizer', body: ['email'] }),
    R('DELETE', '/api/events/:id/staff/:userId', ['organizer'], 'Remove a staff member', ({ user, params }) => ({ staff: events.removeStaff(user, params.id, params.userId) }), { tag: 'Organizer' }),

    // ---- attendee: bookings
    R('POST', '/api/bookings', ['attendee'], 'Hold seats (pending until paid)', ({ user, body }) => created(bookings.create(user, body)), { tag: 'Bookings', body: ['tierId', 'quantity'] }),
    R('GET', '/api/bookings', ['attendee'], 'My bookings', ({ user }) => ({ bookings: bookings.listMine(user) }), { tag: 'Bookings' }),
    R('GET', '/api/bookings/:ref', ['attendee'], 'One of my bookings', ({ user, params }) => bookings.get(user, params.ref), { tag: 'Bookings' }),
    R('POST', '/api/bookings/:ref/pay', ['attendee'], 'Pay with the mock gateway', async ({ user, params, body }) => bookings.pay(user, params.ref, body), { tag: 'Bookings', limit: 'pay', body: ['method', 'card'] }),
    R('GET', '/api/bookings/:ref/refund-preview', ['attendee'], 'What a cancel would refund right now', ({ user, params }) => bookings.refundPreview(user, params.ref), { tag: 'Bookings' }),
    R('POST', '/api/bookings/:ref/cancel', ['attendee'], 'Cancel and get the refund the policy allows', async ({ user, params }) => bookings.cancel(user, params.ref), { tag: 'Bookings' }),
    R('GET', '/api/bookings/:ref/ticket', ['attendee'], 'Signed QR text for a paid booking', ({ user, params }) => bookings.ticket(user, params.ref), { tag: 'Bookings' }),

    // ---- attendee: waitlist
    R('POST', '/api/waitlist', ['attendee'], 'Join the waitlist for a sold-out ticket type', ({ user, body }) => created(waitlist.join(user, body)), { tag: 'Waitlist', body: ['tierId', 'quantity'] }),
    R('GET', '/api/waitlist', ['attendee'], 'My waitlist spots and offers', ({ user }) => ({ entries: waitlist.listMine(user) }), { tag: 'Waitlist' }),
    R('POST', '/api/waitlist/:id/accept', ['attendee'], 'Accept an offered seat', ({ user, params }) => waitlist.accept(user, params.id), { tag: 'Waitlist' }),
    R('DELETE', '/api/waitlist/:id', ['attendee'], 'Leave the waitlist or decline an offer', ({ user, params }) => waitlist.leave(user, params.id), { tag: 'Waitlist' }),

    // ---- door
    R('GET', '/api/door/events', ['staff', 'organizer'], 'Events I can scan tickets for', ({ user }) => ({ events: events.doorEvents(user) }), { tag: 'Check-in' }),
    R('GET', '/api/door/events/:id/stats', ['staff', 'organizer'], 'Expected and admitted counts', ({ user, params }) => checkin.stats(user, params.id), { tag: 'Check-in' }),
    R('POST', '/api/checkin', ['staff', 'organizer'], 'Scan a ticket code', ({ user, body }) => checkin.scan(user, body), { tag: 'Check-in', limit: 'checkin', body: ['eventId', 'code'] }),
  ];
}
