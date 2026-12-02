# User stories and acceptance criteria

Format: **As a** (who) **I want** (what) **so that** (why). Each one has Given / When / Then
criteria. The "Tests" line says which automated test proves it.

## Questions that led to these stories

Booking anything (an event, a bus seat, a show, a program) raises the same questions.

| Question | Where it became a story |
|---|---|
| **What** can I book, and what does it cost? | E1 to E5, T1 to T3, T6, T7 |
| **When** does it happen, and in whose timezone? | E1, E6 |
| **Where** is it? | E1, E4 |
| **Who** may create it, book it, scan it? | A1 to A3, G1 to G4 |
| **How many** are left, and how many may one person take? | T2, B2, B3 |
| **If** two people want the last one? | B4 |
| **If** I do not pay in time? | B6, B7 |
| **If** my card fails, or I press Pay twice? | P2, P3 |
| **If** I change my mind? | R1 to R5 |
| **If** it is sold out? | W1 to W6 |
| **Then** how do I prove I paid? | Q1, Q2 |
| **Then** how does the door know it is real, and used once? | G1 to G6 |
| **If** the organizer changes the capacity or cancels? | T4, T5 |

## Accounts and roles

**A1: As a visitor I want to sign up so that my bookings are private.**
- Given an unused email and an 8+ character password, when I sign up, then I get an account and I am signed in.
- Given an email already in use, when I sign up, then I see "account already exists" (409 `EMAIL_TAKEN`).
- Given a password shorter than 8 characters or a badly formed email, then I see a field-level message (400 `VALIDATION`).
- Tests: `http.test.js` (errors), `domain.test.js` (password hashing).

**A2: As a user I want to sign in and out.**
- Given correct details, when I sign in, then I land on the page for my role.
- Given a wrong password or unknown email, then I see the same message for both (401 `INVALID_CREDENTIALS`), and it takes about as long either way.
- Given more than 20 attempts a minute from one address, then I am slowed down (429 `TOO_MANY_REQUESTS`).
- Tests: `http.test.js` (login, rate limit).

**A3: As the system I want each role to see only its own pages and actions.**
- Given no token, when I call a private route, then 401 `UNAUTHENTICATED`.
- Given an attendee token, when I call an organizer route, then 403 `FORBIDDEN`.
- Given a signed-in organizer, when I open another organizer's event, then 403.
- Tests: `http.test.js`, `booking.test.js` (organizer rules).

## Events (organizer)

**E1: As an organizer I want to create an event with title, city, venue, category, start and end so that people can find it.**
- Given valid details, when I create it, then it is saved as a draft that only I can see.
- Given a missing title or city, or an end before the start, then 400 `VALIDATION`.

**E2: As an organizer I want to publish and unpublish so that I control when it goes public.**
- Given a draft with at least one ticket type and a future start, when I publish, then it appears in the public list.
- Given no ticket type, when I publish, then it is refused ("Add at least one ticket type").
- Given a start in the past, when I publish, then 409 `EVENT_STARTED`.
- Given a published event, when I unpublish, then it disappears from the public list but keeps its bookings.

**E3: As an organizer I want to edit my event so that details stay correct.**
- Given my event, when I change the venue or time, then the page shows the new details.
- Given someone else's event, then 403.

**E4: As an attendee I want to search, filter and sort events so that I can find one I like.**
- Given a word, when I search, then events whose title, venue or description contain it match (any letter case).
- Given a city, a maximum price, a category or a date range, then only matching events remain.
- Given "hide sold-out", then events with no seats left are hidden.
- Given sort by soonest, lowest price or most seats, then the list is ordered that way, and events that tie keep a steady order (stable merge sort).
- Given no matches, then I see "No events match" rather than a blank page.
- Given a price that is not a number, then 400 `VALIDATION`.
- Tests: `domain.test.js` (search, sort), `booking.test.js` (public list).

**E5: As an attendee I want to see an event page with its ticket types, prices and seats left.**
- Given a published event, then each ticket type shows price and "n left" or "Sold out".
- Given a draft, when anyone but its organizer opens it, then 404 (it does not exist for them).

**E6: As an attendee I want times shown in West Africa Time so that I arrive on time.**
- Given any event, then its date and time are shown with "WAT".

## Ticket tiers

**T1: As an organizer I want to add ticket types with a price and capacity (Regular, VIP, Student, Free).**
- Given a name, a price of zero or more naira and a capacity of at least 1, then the type is created.
- Given a negative price or a capacity of 0, then 400.
- Given a price of 0, then the card shows "Free entry".

**T2: As the system I want money stored as whole kobo so that totals are exact.**
- Given N 12,500, then 1,250,000 kobo is stored, and 0.1 + 0.2 naira becomes exactly 30 kobo.
- Tests: `domain.test.js` (money).

**T3: As an attendee I want to see the cheapest price on the list ("From N...").**

**T6: As an organizer I want ready-made ticket types so that setting up an event is quick.**
- Given the quick-pick list, then I can choose Regular, Common, General, VIP, Sapphire, Emerald, or a Table for 10, 8, 6, 4 or 2, and the form fills in a name, price, guests per ticket and description that I can still change.
- Tests: `tiers.test.js` (presets).

**T7: As an organizer I want a table ticket to admit a whole party so that one booking covers the table.**
- Given "Table for 10" at N250,000 with capacity 3, when someone books 1, then they pay N250,000 once (the price is per table) and the booking counts as 10 guests.
- Given that ticket is scanned at the door, then 10 guests are admitted at once, the counts go up by 10, and a second scan is a duplicate.
- Given guests-per-ticket of 0, 21, a fraction or text, then 400 `VALIDATION`; given none, then 1.
- Tests: `tiers.test.js`, `checkin.test.js`.

**T4: As an organizer I want to change capacity but never below what is sold or held.**
- Given 4 sold of 5, when I set capacity 3, then 409 `BELOW_SOLD`; when I set 4, then it works and seats left is 0.
- Given a waitlist, when I raise capacity, then the new seats are offered to the waitlist in order.
- Tests: `booking.test.js`, `waitlist.test.js`.

**T5: As an organizer I want to see sales so that I know how the event is doing.**
- Given bookings, then I see tickets sold, seats left, tickets held but unpaid, checked-in count and revenue (net of refunds).

## Booking

**B1: As an attendee I want to book a number of tickets from a type so that I get a place.**
- Given seats are free, when I book 2, then a pending booking is created, the seats are held, and I get a reference like `TK-ABCD-EFGH`.
- Given the event is a draft, then 409 `EVENT_NOT_PUBLISHED`; given it has started, then 409 `EVENT_STARTED`.
- Given I am not an attendee, then 403.

**B2: As an attendee I want a clear message when too few seats remain.**
- Given 3 seats and I ask for 4, then 409 `NOT_ENOUGH_SEATS` and it says how many are left.
- Given 0 seats, then 409 `SOLD_OUT`.

**B3: As the system I want sane quantities.**
- Given a quantity that is 0, negative, fractional, text, null or above 10, then 400 `VALIDATION`.

**B4: As an attendee I want to be certain the last ticket goes to one person only.**
- Given 1 ticket left and 50 buyers pressing Buy together, when all requests arrive, then exactly one succeeds, 49 get `SOLD_OUT`, and exactly one booking row exists.
- Given mixed quantities racing for 7 seats, then the total held is never above 7.
- Tests: `http.test.js` (OVERSELL x2); run `npm run oversell` to watch it.

**B5: As an attendee I want to see only my own bookings.**
- Given another person's reference, when I open or pay it, then 404.

**B6: As an attendee I want unpaid holds to expire so that seats are not locked forever.**
- Given a pending booking older than 15 minutes, when the job runs, then it becomes expired and the seats return once.
- Given a paid booking, when the job runs, then nothing changes.
- Given an expired booking, when I try to pay, then 410 `BOOKING_EXPIRED`, even if the job has not run yet.

**B7: As an attendee I want to see how long my hold lasts.**
- Given a pending booking, then a countdown shows the time left and the Pay button locks at zero.

## Payment (mock)

**P1: As an attendee I want to pay by card or mock bank transfer so that the booking is confirmed.**
- Given a pending booking and a valid test card, when I pay, then it becomes paid with a charge id and a paid time.
- Given the transfer option, then bank details come from settings, never from the code.

**P2: As an attendee I want a declined card to leave my booking intact.**
- Given the card 4000 0000 0000 0002, when I pay, then 402 `PAYMENT_DECLINED` and the booking is still pending and I can retry.
- Given a card number that fails the check digit, then 400 `VALIDATION`.

**P3: As an attendee I want paying twice to be safe (idempotent).**
- Given a paid booking, when I pay again, then I get the same booking and the same charge, and no second charge.

**P4: As the system I want money returned if the hold expires while a charge is in flight.**
- Given the hold ends during payment, then the charge is refunded and I see `BOOKING_EXPIRED`.

## Refunds and cancelling

**R1: Given a paid booking and an event 7 or more days away, when I cancel, then 100% is refunded and the seats are released once.**
**R2: Given 2 or more days (but under 7), then 50%. Given under 2 days, then nothing, but the seats are still released.**
**R3: Given exactly 7 days or exactly 2 days, then the better tier applies. One millisecond less drops a tier.**
**R4: Given an amount like 1,000,001 kobo at 50%, then the refund is rounded down to 500,000 and never exceeds what was paid.**
**R5: Given a booking already cancelled, when I cancel again, then 409 `ALREADY_CANCELLED` and the seats are not released a second time.**
**R6: Given two cancel requests at the same moment, then exactly one wins.**
**R7: Given the event has started, when I cancel a paid booking, then 409 `EVENT_STARTED`.**
**R8: Given a pending booking, when I cancel, then nothing is refunded (nothing was charged) and the seats are released.**
**R9: As an attendee I want to see the refund amount before I confirm.**
- Given I press Cancel, then I see "You will get N x back (y%)" with the policy, and I confirm or keep the booking.
- Tests: `domain.test.js` (boundaries), `booking.test.js` (R1 to R8).

## Waitlist

**W1: Given a sold-out type, when I join, then I am added at the end of the line and see my position.**
**W2: Given seats remain, when I try to join, then 409 `NOT_SOLD_OUT`.**
**W3: Given I am already waiting, when I join again, then 409 `ALREADY_ON_WAITLIST`.**
**W4: Given people A, B, C waiting in that order, when a seat frees up, then A (not B or C) is offered it, and the seat is held for A so nobody else can book it.**
**W5: Given A does not accept in time (30 minutes), when the job runs, then the seat passes to B; if A tries to accept late, then 410 `OFFER_EXPIRED`.**
**W6: Given A declines, then B is offered the seat straight away.**
**W7: Given the first person wants 2 seats and only 1 is free, then they are not skipped; the line stays in order.**
**W8: Given the organizer raises capacity, then waiting people are offered the new seats.**
- Tests: `waitlist.test.js`.

## QR tickets

**Q1: As an attendee I want a QR ticket for each paid booking.**
- Given a paid booking, then I can show a QR code whose text is `reference.issued.signature`, with no name or email in it.
- Given an unpaid booking, then 409 `NOT_PAID` (no ticket yet).

**Q2: As an attendee I want to print a receipt.**
- Given a paid booking, when I press Print receipt, then a clean one-page receipt prints with reference, event, ticket, amount and paid time.

## Door check-in

**G1: As staff I want to scan a ticket so that I can admit the right people.**
- Given a paid booking, when staff scan it at the right event, then it is checked in, the time is recorded and the counts update.
**G2: Given an edited, invented or wrongly signed code, then 422 `INVALID_TICKET`.**
**G3: Given a code already used, then 409 `DUPLICATE_SCAN` showing when it was first used.**
**G4: Given a ticket for another event, then 409 `WRONG_EVENT`.**
**G5: Given a cancelled or refunded booking, then 409 `BOOKING_CANCELLED`; given an unpaid one, then 409 `NOT_PAID`.**
**G6: Given two staff scanning the same code at the same moment, then exactly one is admitted.**
**G7: Given an attendee account, or staff not assigned to the event, then 403 `FORBIDDEN`.**
**G8: As an organizer I want to assign staff by email so that only trusted people can scan.**
- Given an email with a staff account, then they are assigned; given an attendee email or an unknown one, then 400.
- Tests: `checkin.test.js`.

## Organizer tools

**O1: As an organizer I want to see the bookings for my events and export them.**
- Given bookings, then a table shows reference, name, ticket, quantity, amount and status.
- Given I press Export CSV, then I get a spreadsheet file; names starting with `=`, `+`, `-` or `@` are neutralised so they cannot run as formulas.

## Quality and safety

**Z1: Every error has the same shape** `{ "error": { "code", "message" } }` with the right HTTP status.
**Z2: Static files cannot be read outside `public/`** (path tricks give 403 or 404).
**Z3: Security headers** (Content-Security-Policy with no inline scripts, nosniff, no-referrer, frame denial) are on every response.
**Z4: The API is documented** at `/docs.html` and `/api/openapi.json`, generated from the route table.
**Z5: The site works on a phone** and can be installed (PWA manifest and service worker).
**Z6: Tests run on every push** (GitHub Actions) and `npm test` fails if any test fails.
