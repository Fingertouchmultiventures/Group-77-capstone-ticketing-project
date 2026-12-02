# Architecture

## Layers

```
browser (public/)  ->  HTTP (src/http)  ->  services (src/services)  ->  repository (src/repositories)  ->  SQLite
                                                   |
                                                   +-> domain rules (src/domain): pure functions, no I/O
                                                   +-> lib (src/lib): clock, passwords, tokens, mock payment gateway
```

| Folder | Job | May use |
|---|---|---|
| `src/domain/` | The rules: refund policy, booking state machine, search and merge sort, waitlist queue, money, validation. Pure, easy to test. | nothing else |
| `src/services/` | Use cases: sign up, book, pay, cancel, waitlist, check in. Decide what is allowed. | domain, repository, lib |
| `src/repositories/` | SQL only. Also holds the three atomic statements that make the rules safe under load. | the database |
| `src/http/` | Route table, router, guards, security headers, OpenAPI, static files. No business rules. | services |
| `src/lib/` | Clock (so tests can control time), password hashing, signed tokens, mock gateway, rate limiter. | node built-ins |
| `public/` | The website: HTML, CSS, JavaScript modules, service worker. | the API |

Why layers: a rule such as "refund 50% two days out" lives in one file with a unit test, and does not care whether the request came from a browser or a test.

No outside packages are used. SQLite is Node's built-in `node:sqlite`, tests use `node:test`.

## Data model

```mermaid
erDiagram
  users ||--o{ events : organizes
  events ||--|{ ticket_tiers : has
  users ||--o{ bookings : makes
  ticket_tiers ||--o{ bookings : "is booked as"
  ticket_tiers ||--o{ waitlist : "has queue"
  users ||--o{ waitlist : joins
  events ||--o{ staff_assignments : "has door staff"
  users ||--o{ staff_assignments : "is assigned"
```

| Table | Key columns |
|---|---|
| `users` | id, name, email (unique), role (attendee / organizer / staff), password_hash (scrypt) |
| `events` | organizer_id, title, description, category, city, venue, starts_at, ends_at, status (draft / published) |
| `ticket_tiers` | event_id, name, price_kobo, capacity, admits (guests one ticket lets in), sold. `CHECK (sold >= 0 AND sold <= capacity)` |
| `bookings` | reference (unique), user_id, event_id, tier_id, quantity, amount_kobo, status, charge_id, refund_kobo, expires_at, paid_at, checked_in_at |
| `waitlist` | tier_id, user_id, quantity, status, joined_at, offer_expires_at, booking_id. One live spot per person per tier (partial unique index) |
| `staff_assignments` | event_id, user_id |

Money is always whole kobo. `sold` counts seats that are paid **or held** (pending bookings and waitlist offers), so held seats cannot be sold twice.

## Booking life cycle (state machine)

```mermaid
stateDiagram-v2
  [*] --> pending: book (seats held)
  pending --> paid: pay
  pending --> cancelled: cancel
  pending --> expired: hold ran out
  paid --> cancelled: cancel (refund by policy)
  paid --> checked_in: scan at the door
  checked_in --> [*]
  cancelled --> [*]
  expired --> [*]
```

Every status change is a compare-and-set (`UPDATE ... WHERE status = <expected>`), so if two requests race, only one wins and only the winner releases the seats.

## The three hard problems

1. **Overselling.** `reserveSeats` is one statement: `UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity`. The check and the take happen together, so two buyers cannot both see "1 left". `npm run oversell` shows the naive version selling 50 tickets and this one selling 1. The `CHECK` constraint is a second line of defence.
2. **Refunds.** `calculateRefund` is a pure function (7+ days 100%, 2+ days 50%, else 0, rounded down). Cancelling asks the gateway for the refund first (the gateway returns the same refund if asked twice), then flips the status; only the winner releases seats.
3. **Waitlists.** When seats free up, `offerNext` offers them to the longest-waiting person by creating a pending booking for them (so the seats are really held) with a 30-minute deadline. If it lapses, the maintenance job expires it and offers the seats to the next person.

## Time

The services never call `Date.now()`; they ask an injected clock. Tests move a fake clock forward to check expiry, offers and refund boundaries without waiting. A job (`seats.expireDue`) runs every 30 seconds on the server, and the same check runs lazily when someone views or pays a booking.

## Security

See `docs/security-checklist.md`.

## Request flow: paying

```mermaid
sequenceDiagram
  participant B as Browser
  participant H as HTTP layer
  participant S as bookingService
  participant G as Mock gateway
  participant R as Repository
  B->>H: POST /api/bookings/:ref/pay
  H->>H: check token, role, rate limit
  H->>S: pay(user, ref, card)
  S->>R: load booking (owner only), expire if due
  S->>G: charge (idempotent per reference)
  G-->>S: chargeId
  S->>R: pending -> paid (compare-and-set)
  alt hold ended meanwhile
    S->>G: refund
    S-->>B: 410 BOOKING_EXPIRED
  else
    S-->>B: 200 paid booking
  end
```
