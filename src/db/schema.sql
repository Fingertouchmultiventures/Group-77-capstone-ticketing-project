-- Database schema. Run every time a connection opens; each statement is
-- IF NOT EXISTS so running it on a database that already holds data is safe.
-- The rules that must never break live here as constraints, so even a bug in
-- the JavaScript cannot sell more seats than exist or book a missing tier.

CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (length(trim(name)) > 0),
  email          TEXT NOT NULL UNIQUE,
  role           TEXT NOT NULL CHECK (role IN ('attendee', 'organizer', 'staff')),
  password_hash  TEXT NOT NULL,
  created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  organizer_id  TEXT NOT NULL REFERENCES users (id),
  title         TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'Other',
  cover         TEXT,
  city          TEXT NOT NULL CHECK (length(trim(city)) > 0),
  venue         TEXT NOT NULL DEFAULT '',
  starts_at     TEXT NOT NULL,
  ends_at       TEXT,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_tiers (
  id           TEXT PRIMARY KEY,
  event_id     TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description  TEXT NOT NULL DEFAULT '',
  -- Money is whole kobo, never decimals.
  price_kobo   INTEGER NOT NULL CHECK (typeof(price_kobo) = 'integer' AND price_kobo >= 0),
  capacity     INTEGER NOT NULL CHECK (typeof(capacity) = 'integer' AND capacity >= 1),
  -- How many people one ticket lets in: 1 for a normal ticket, 10 for "Table for 10".
  admits       INTEGER NOT NULL DEFAULT 1 CHECK (admits BETWEEN 1 AND 20),
  sold         INTEGER NOT NULL DEFAULT 0,
  -- Last line of defence against overselling.
  CHECK (sold >= 0 AND sold <= capacity)
);

CREATE TABLE IF NOT EXISTS bookings (
  id             TEXT PRIMARY KEY,
  reference      TEXT NOT NULL UNIQUE,
  user_id        TEXT NOT NULL REFERENCES users (id),
  event_id       TEXT NOT NULL REFERENCES events (id),
  tier_id        TEXT NOT NULL REFERENCES ticket_tiers (id),
  quantity       INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 10),
  amount_kobo    INTEGER NOT NULL CHECK (typeof(amount_kobo) = 'integer' AND amount_kobo >= 0),
  status         TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'checked_in', 'cancelled', 'expired')),
  charge_id      TEXT,
  refund_kobo    INTEGER NOT NULL DEFAULT 0,
  refund_id      TEXT,
  from_waitlist  INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  expires_at     TEXT,
  paid_at        TEXT,
  cancelled_at   TEXT,
  checked_in_at  TEXT,
  checked_in_by  TEXT
);

CREATE TABLE IF NOT EXISTS waitlist (
  id                TEXT PRIMARY KEY,
  tier_id           TEXT NOT NULL REFERENCES ticket_tiers (id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users (id),
  quantity          INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  status            TEXT NOT NULL CHECK (status IN ('waiting', 'offered', 'accepted', 'expired', 'left')),
  joined_at         TEXT NOT NULL,
  offered_at        TEXT,
  offer_expires_at  TEXT,
  booking_id        TEXT REFERENCES bookings (id)
);

CREATE TABLE IF NOT EXISTS staff_assignments (
  event_id  TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users (id),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS tiers_by_event ON ticket_tiers (event_id);
CREATE INDEX IF NOT EXISTS bookings_by_user ON bookings (user_id);
CREATE INDEX IF NOT EXISTS bookings_by_event ON bookings (event_id);
CREATE INDEX IF NOT EXISTS bookings_by_tier ON bookings (tier_id, status);
CREATE INDEX IF NOT EXISTS waitlist_by_tier ON waitlist (tier_id, status, joined_at);
-- A person can hold only one live waitlist spot per tier.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_one_live_spot
  ON waitlist (tier_id, user_id) WHERE status IN ('waiting', 'offered');
