// Data access only: SQL in, plain objects out. No business rules live here,
// except the few atomic statements that make the rules safe under load
// (reserveSeats, transition, checkIn).
import { DomainError } from '../domain/errors.js';

const userOut = (r) => r && { id: r.id, name: r.name, email: r.email, role: r.role, passwordHash: r.password_hash, createdAt: r.created_at };
const eventOut = (r) => r && {
  id: r.id, organizerId: r.organizer_id, title: r.title, description: r.description, category: r.category, cover: r.cover || null,
  city: r.city, venue: r.venue, startsAt: r.starts_at, endsAt: r.ends_at, status: r.status, createdAt: r.created_at,
};
const tierOut = (r) => r && {
  id: r.id, eventId: r.event_id, name: r.name, description: r.description,
  priceKobo: r.price_kobo, capacity: r.capacity, admits: r.admits, sold: r.sold, left: r.capacity - r.sold,
};
const bookingOut = (r) => r && {
  id: r.id, reference: r.reference, userId: r.user_id, eventId: r.event_id, tierId: r.tier_id,
  quantity: r.quantity, amountKobo: r.amount_kobo, status: r.status, chargeId: r.charge_id,
  refundKobo: r.refund_kobo, refundId: r.refund_id, fromWaitlist: !!r.from_waitlist,
  createdAt: r.created_at, expiresAt: r.expires_at, paidAt: r.paid_at, cancelledAt: r.cancelled_at,
  checkedInAt: r.checked_in_at, checkedInBy: r.checked_in_by,
  ...(r.event_title !== undefined && {
    eventTitle: r.event_title, eventStartsAt: r.event_starts_at, eventVenue: r.event_venue, eventCity: r.event_city, tierName: r.tier_name,
    admits: r.tier_admits, guests: r.quantity * r.tier_admits,
  }),
  ...(r.user_name !== undefined && { userName: r.user_name, userEmail: r.user_email }),
};
const waitOut = (r) => r && {
  id: r.id, tierId: r.tier_id, userId: r.user_id, quantity: r.quantity, status: r.status,
  joinedAt: r.joined_at, offeredAt: r.offered_at, offerExpiresAt: r.offer_expires_at, bookingId: r.booking_id,
  ...(r.event_title !== undefined && { eventId: r.event_id, eventTitle: r.event_title, tierName: r.tier_name, bookingReference: r.booking_reference }),
};

export class SqliteRepository {
  constructor(db) {
    this.db = db;
    this.q = new Map(); // prepared statement cache
    this.depth = 0;
  }

  sql(text) {
    let stmt = this.q.get(text);
    if (!stmt) {
      stmt = this.db.prepare(text);
      this.q.set(text, stmt);
    }
    return stmt;
  }

  // Run fn inside one transaction. node:sqlite is synchronous, so nothing
  // else can interleave while fn runs. Calls nested inside a running
  // transaction simply join it (the outermost call commits or rolls back).
  tx(fn) {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth = 1;
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    } finally {
      this.depth = 0;
    }
  }

  // ---- users
  insertUser(u) {
    try {
      this.sql('INSERT INTO users (id, name, email, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(u.id, u.name, u.email, u.role, u.passwordHash, u.createdAt);
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw new DomainError('EMAIL_TAKEN', 'An account with that email already exists.');
      throw err;
    }
    return this.findUserById(u.id);
  }
  findUserByEmail(email) { return userOut(this.sql('SELECT * FROM users WHERE email = ?').get(email)); }
  findUserById(id) { return userOut(this.sql('SELECT * FROM users WHERE id = ?').get(id)); }
  countUsers() { return this.sql('SELECT COUNT(*) AS n FROM users').get().n; }
  countEvents() { return this.sql('SELECT COUNT(*) AS n FROM events').get().n; }

  // ---- events
  insertEvent(e) {
    this.sql(`INSERT INTO events (id, organizer_id, title, description, category, cover, city, venue, starts_at, ends_at, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(e.id, e.organizerId, e.title, e.description, e.category, e.cover ?? null, e.city, e.venue, e.startsAt, e.endsAt ?? null, e.status || 'draft', e.createdAt);
    return this.getEvent(e.id);
  }
  getEvent(id) { return eventOut(this.sql('SELECT * FROM events WHERE id = ?').get(id)); }
  updateEvent(id, f) {
    this.sql(`UPDATE events SET title = ?, description = ?, category = ?, cover = ?, city = ?, venue = ?, starts_at = ?, ends_at = ? WHERE id = ?`)
      .run(f.title, f.description, f.category, f.cover ?? null, f.city, f.venue, f.startsAt, f.endsAt ?? null, id);
    return this.getEvent(id);
  }
  setEventStatus(id, status) {
    this.sql('UPDATE events SET status = ? WHERE id = ?').run(status, id);
    return this.getEvent(id);
  }

  // One row per published event with its cheapest price and seats left.
  #summarySelect = `
    SELECT e.*, u.name AS organizer_name,
           COALESCE(MIN(t.price_kobo), 0) AS min_price,
           COALESCE(SUM(t.capacity), 0) AS total_capacity,
           COALESCE(SUM(t.capacity - t.sold), 0) AS seats_left,
           COUNT(t.id) AS tier_count
      FROM events e
      JOIN users u ON u.id = e.organizer_id
      LEFT JOIN ticket_tiers t ON t.event_id = e.id`;
  #summaryOut = (r) => ({
    ...eventOut(r), organizerName: r.organizer_name, minPriceKobo: r.min_price,
    totalCapacity: r.total_capacity, seatsLeft: r.seats_left, tierCount: r.tier_count,
  });
  listPublishedSummaries() {
    return this.sql(`${this.#summarySelect} WHERE e.status = 'published' GROUP BY e.id`).all().map(this.#summaryOut);
  }
  listOrganizerSummaries(organizerId) {
    return this.sql(`${this.#summarySelect} WHERE e.organizer_id = ? GROUP BY e.id ORDER BY e.starts_at`).all(organizerId).map(this.#summaryOut);
  }
  getSummary(id) {
    const r = this.sql(`${this.#summarySelect} WHERE e.id = ? GROUP BY e.id`).get(id);
    return r ? this.#summaryOut(r) : null;
  }

  // ---- tiers
  insertTier(t) {
    this.sql('INSERT INTO ticket_tiers (id, event_id, name, description, price_kobo, capacity, admits, sold) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
      .run(t.id, t.eventId, t.name, t.description || '', t.priceKobo, t.capacity, t.admits || 1);
    return this.getTier(t.id);
  }
  getTier(id) { return tierOut(this.sql('SELECT * FROM ticket_tiers WHERE id = ?').get(id)); }
  tiersForEvent(eventId) { return this.sql('SELECT * FROM ticket_tiers WHERE event_id = ? ORDER BY price_kobo, name').all(eventId).map(tierOut); }
  updateTier(id, f) {
    // The capacity guard is in the WHERE clause so it cannot race a sale.
    const res = this.sql('UPDATE ticket_tiers SET name = ?, description = ?, price_kobo = ?, capacity = ?, admits = ? WHERE id = ? AND sold <= ?')
      .run(f.name, f.description, f.priceKobo, f.capacity, f.admits, id, f.capacity);
    if (res.changes !== 1) throw new DomainError('BELOW_SOLD', 'Capacity cannot be lower than the tickets already sold or held.');
    return this.getTier(id);
  }

  // The overselling fix. One statement checks and takes the seats together,
  // so two buyers can never both see "1 left" and both win.
  reserveSeats(tierId, qty) {
    const res = this.sql('UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity').run(qty, tierId, qty);
    return res.changes === 1;
  }
  releaseSeats(tierId, qty) {
    const res = this.sql('UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?').run(qty, tierId, qty);
    return res.changes === 1;
  }

  // ---- bookings
  insertBooking(b) {
    this.sql(`INSERT INTO bookings (id, reference, user_id, event_id, tier_id, quantity, amount_kobo, status, from_waitlist, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`)
      .run(b.id, b.reference, b.userId, b.eventId, b.tierId, b.quantity, b.amountKobo, b.fromWaitlist ? 1 : 0, b.createdAt, b.expiresAt);
    return this.getBookingById(b.id);
  }
  #bookingSelect = `
    SELECT b.*, e.title AS event_title, e.starts_at AS event_starts_at, e.venue AS event_venue, e.city AS event_city,
           t.name AS tier_name, t.admits AS tier_admits, u.name AS user_name, u.email AS user_email
      FROM bookings b
      JOIN events e ON e.id = b.event_id
      JOIN ticket_tiers t ON t.id = b.tier_id
      JOIN users u ON u.id = b.user_id`;
  getBookingById(id) { return bookingOut(this.sql(`${this.#bookingSelect} WHERE b.id = ?`).get(id)); }
  getBookingByReference(ref) { return bookingOut(this.sql(`${this.#bookingSelect} WHERE b.reference = ?`).get(ref)); }
  bookingsForUser(userId) { return this.sql(`${this.#bookingSelect} WHERE b.user_id = ? ORDER BY b.created_at DESC`).all(userId).map(bookingOut); }
  bookingsForEvent(eventId) { return this.sql(`${this.#bookingSelect} WHERE b.event_id = ? ORDER BY b.created_at DESC`).all(eventId).map(bookingOut); }

  // Compare-and-set: the move only happens if the booking is still in the
  // state we expect. Returns true for exactly one caller when two race.
  transition(id, from, to, fields = {}) {
    const sets = ['status = ?'];
    const args = [to];
    const columns = {
      chargeId: 'charge_id', refundKobo: 'refund_kobo', refundId: 'refund_id', paidAt: 'paid_at',
      cancelledAt: 'cancelled_at', expiresAt: 'expires_at',
    };
    for (const [key, col] of Object.entries(columns)) {
      if (key in fields) { sets.push(`${col} = ?`); args.push(fields[key]); }
    }
    args.push(id, from);
    const res = this.db.prepare(`UPDATE bookings SET ${sets.join(', ')} WHERE id = ? AND status = ?`).run(...args);
    return res.changes === 1;
  }
  setBookingExpiry(id, expiresAt) {
    this.sql("UPDATE bookings SET expires_at = ? WHERE id = ? AND status = 'pending'").run(expiresAt, id);
  }
  pendingExpiredBefore(iso) {
    return this.sql("SELECT id FROM bookings WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?").all(iso).map((r) => r.id);
  }
  // Atomic check-in: only a paid booking can become checked_in, once.
  checkIn(id, atIso, staffId) {
    const res = this.sql("UPDATE bookings SET status = 'checked_in', checked_in_at = ?, checked_in_by = ? WHERE id = ? AND status = 'paid'")
      .run(atIso, staffId, id);
    return res.changes === 1;
  }

  // ---- waitlist
  insertWaitlist(w) {
    try {
      this.sql("INSERT INTO waitlist (id, tier_id, user_id, quantity, status, joined_at) VALUES (?, ?, ?, ?, 'waiting', ?)")
        .run(w.id, w.tierId, w.userId, w.quantity, w.joinedAt);
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on the waitlist for this ticket type.');
      throw err;
    }
    return this.getWaitlist(w.id);
  }
  getWaitlist(id) { return waitOut(this.sql('SELECT * FROM waitlist WHERE id = ?').get(id)); }
  waitingForTier(tierId) {
    return this.sql("SELECT * FROM waitlist WHERE tier_id = ? AND status = 'waiting' ORDER BY joined_at, rowid").all(tierId).map(waitOut);
  }
  waitlistForUser(userId) {
    return this.sql(`
      SELECT w.*, t.name AS tier_name, t.event_id AS event_id, e.title AS event_title, b.reference AS booking_reference
        FROM waitlist w
        JOIN ticket_tiers t ON t.id = w.tier_id
        JOIN events e ON e.id = t.event_id
        LEFT JOIN bookings b ON b.id = w.booking_id
       WHERE w.user_id = ? AND w.status IN ('waiting', 'offered', 'accepted')
       ORDER BY w.joined_at DESC`).all(userId).map(waitOut);
  }
  waitPosition(w) {
    return this.sql("SELECT COUNT(*) AS n FROM waitlist WHERE tier_id = ? AND status = 'waiting' AND (joined_at < ? OR (joined_at = ? AND rowid <= (SELECT rowid FROM waitlist WHERE id = ?)))")
      .get(w.tierId, w.joinedAt, w.joinedAt, w.id).n;
  }
  setWaitlistStatus(id, from, to, fields = {}) {
    const res = this.sql(`UPDATE waitlist SET status = ?, offered_at = COALESCE(?, offered_at), offer_expires_at = COALESCE(?, offer_expires_at),
                          booking_id = COALESCE(?, booking_id) WHERE id = ? AND status = ?`)
      .run(to, fields.offeredAt ?? null, fields.offerExpiresAt ?? null, fields.bookingId ?? null, id, from);
    return res.changes === 1;
  }
  offersExpiredBefore(iso) {
    return this.sql("SELECT * FROM waitlist WHERE status = 'offered' AND offer_expires_at <= ?").all(iso).map(waitOut);
  }
  waitlistByBooking(bookingId) { return waitOut(this.sql('SELECT * FROM waitlist WHERE booking_id = ?').get(bookingId)); }
  tiersWithWaiting() {
    return this.sql("SELECT DISTINCT tier_id FROM waitlist WHERE status = 'waiting'").all().map((r) => r.tier_id);
  }

  // ---- staff
  assignStaff(eventId, userId) {
    this.sql('INSERT OR IGNORE INTO staff_assignments (event_id, user_id) VALUES (?, ?)').run(eventId, userId);
  }
  unassignStaff(eventId, userId) {
    this.sql('DELETE FROM staff_assignments WHERE event_id = ? AND user_id = ?').run(eventId, userId);
  }
  isAssigned(eventId, userId) {
    return !!this.sql('SELECT 1 AS x FROM staff_assignments WHERE event_id = ? AND user_id = ?').get(eventId, userId);
  }
  staffForEvent(eventId) {
    return this.sql('SELECT u.id, u.name, u.email FROM staff_assignments s JOIN users u ON u.id = s.user_id WHERE s.event_id = ? ORDER BY u.name').all(eventId);
  }
  eventsForStaff(userId) {
    return this.sql(`SELECT e.* FROM staff_assignments s JOIN events e ON e.id = s.event_id WHERE s.user_id = ? ORDER BY e.starts_at`).all(userId).map(eventOut);
  }
}
