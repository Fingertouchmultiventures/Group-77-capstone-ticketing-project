# AI log

For each important prompt: what we asked, what came back, what was wrong, and what changed.
Entries 1 to 6 were written by the AI that did the first build, listing the problems it found in its own work while testing.
**Team: add your own review notes under "Team review" in each entry as you read the code.** An honest "I checked this and it was fine" counts too.

## Build 1 to 3: domain core, search, architecture

### Entry 1: the whole domain and API
- **What we asked:** Build the event ticketing capstone from the instructor's brief and sample: events, ticket tiers, bookings, waitlist, refunds, QR check-in, in plain JavaScript with no packages, on Node's built-in SQLite.
- **What came back:** `src/domain` (refund policy, state machine, merge sort, search, waitlist queue), `src/services`, a SQLite repository, an HTTP route table and the website.
- **What was wrong:** The first test run had 6 failures. `offerNext` (waitlist) starts a transaction and calls `holdSeats`, which starts another, and SQLite refuses nested transactions ("cannot start a transaction within a transaction"). Fixed by making `tx()` re-entrant: an inner call joins the running transaction.
- **Team review:**

### Entry 2: the overselling test
- **What we asked:** A test that fires 50 simultaneous bookings at the last seat.
- **What came back:** `OVERSELL` tests in `test/http.test.js` over the real server.
- **What was wrong:** The test signed up 50 users over HTTP and the login rate limiter (correctly) answered 429 to most of them, so the result looked wrong (19 "sold out" instead of 49). The limiter was fine; the test now signs up through the service. Separately, the `CHECK (sold <= capacity)` constraint alone does **not** prove no overselling, because a lost update still leaves `sold = 1`: so the test counts booking rows, not just the `sold` column. `npm run oversell` shows this.
- **Team review:**

### Entry 3: static file safety
- **What we asked:** Serve `public/` and refuse paths that climb out of it.
- **What was wrong:** My test expected 404 for `/..%2f..%2fpackage.json` but the server correctly answers 403. Both are safe; the test now accepts either and checks that no file content leaks.
- **Team review:**

## Build 5 to 8: database, payments, refunds, waitlist

### Entry 4: waitlist holds
- **What we asked:** A waitlist offer must really hold the seat.
- **What came back:** An offer creates a pending booking for the waitlisted person (seats counted as sold) with the offer deadline, so no one else can take it. When it lapses, the maintenance job expires it and offers the seats on.
- **What was wrong / decisions to check:** Strict order means a party of 2 at the front blocks a single behind them when only 1 seat is free (they are not skipped). That is fair but can stall a line; a different policy is possible. Decision: keep strict order.
- **Team review:**

### Entry 5: paying
- **What was wrong:** If the hold expires while the card is being charged, a naive version would charge the customer and still lose the booking. Fixed: after a charge, the status change is compare-and-set; if it fails the charge is refunded and the user sees `BOOKING_EXPIRED`.
- **Team review:**

## Build 6 to 9: website, QR, security

### Entry 6: the browser
- **What we asked:** Pages for browsing, booking, paying, tickets, organizer, door check-in, with a Content-Security-Policy that forbids inline scripts and styles.
- **What was wrong:** After paying, the "You are going!" card was wiped because the page reloaded seat counts straight afterwards and redrew everything. Fixed by reloading first and showing the card after. Found by driving the site in a real browser, not by unit tests.
- **QR codes:** The QR encoder is hand-written (byte mode, level M, versions 1 to 10). It was checked by decoding generated codes with OpenCV for versions 1, 3, 6 and 10, including non-ASCII text.
- **Team review:**

### Entry 7: ticket tiers and tables
- **What we asked:** Add the tiers Sapphire, Emerald, Table for 10, 8, 6, 4, 2, VIP and Regular/Common/General.
- **What came back:** A `TIER_PRESETS` list, an `admits` column (guests per ticket), a quick-pick on the organizer form, a demo gala event with every tier, and door counts in guests.
- **What was wrong / decisions to check:** A table could have been modelled as quantity 10 of a normal ticket, but then the price, the seat count and the "sold out" message would all be wrong (you cannot sell 3 seats of a table). We chose one ticket that admits many. An older database file needs the new column, so `openDatabase` adds it if missing (tested).
- **Team review:**

## Still to do by the team
- Read each file in `src/` once and write one sentence of what you learned.
- Write one "the AI got this wrong" story for the demo (entries 1, 2 and 6 are candidates).
