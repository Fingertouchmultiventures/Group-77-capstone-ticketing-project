# Group 77 Event Ticketing

**Organizers publish events. Attendees book and pay. Staff check people in with signed QR codes.**

Capstone project, Software Development (Frontend and Backend), Cohort 1. Built in plain JavaScript with no outside packages.

> **AI assistance.** This project was built with an AI coding assistant (Claude), with the course instructor's permission. What the AI wrote, what was wrong with it and what the team changed is recorded in [docs/ai-log.md](docs/ai-log.md). Everyone on the team is expected to be able to explain every part.

## The problem

Selling tickets looks easy until real people use it. Three things go wrong in practice, and this project is about solving them properly:

1. **Overselling.** One ticket is left and fifty people press Buy at once. Exactly one must get it.
2. **Refunds.** When someone cancels, how much comes back depends on how close the event is, and the seats must be released exactly once.
3. **Waitlists.** When an event is sold out and a seat frees up, the person who has waited longest is offered it for a limited time, then it passes to the next person.

The same ideas apply to anything that has to be booked: a bus seat, a show, a class, a clinic slot.

## Who uses it

| Role | Can do |
|---|---|
| **Organizer** | Create, edit, publish events; add ticket types (tiers); see bookings and sales for their own events; export CSV; assign door staff |
| **Attendee** | Search and filter events, book, pay (mock), cancel for a refund, join waitlists, see their own tickets and QR codes, print a receipt |
| **Staff** | Scan tickets at the door for events they are assigned to. Nothing else |

**Ticket tiers:** every event has one or more ticket types, each with its own price and capacity. Ready-made types: **Regular, Common, General, VIP, Sapphire, Emerald**, and **Table for 10, 8, 6, 4 and 2**. A table is one ticket (one price) that admits the whole party, so check-in counts guests, not tickets. Organizers can rename anything or make their own type.

## Features

- Search, filter (city, price, category, dates, hide sold-out) and sort (soonest, lowest price, most seats) with a hand-written stable merge sort
- Ticket tiers with quick-pick presets (Sapphire, Emerald, VIP, tables for 2 to 10) and guests counted at the door
- Seat holds with a countdown; unpaid holds expire and release their seats
- Mock payments: card (test cards) and bank transfer; safe to retry
- Refund policy: 7+ days 100%, 2+ days 50%, under 2 days nothing; refund shown before you confirm
- Waitlist with timed offers and strict first-in-first-out order
- Signed QR tickets, door check-in, forged / repeated / wrong-event scans rejected
- Organizer dashboard, bookings table, CSV export
- Printable receipt, installable PWA, works on phones
- OpenAPI description at `/api/openapi.json` and a readable page at `/docs.html`

## Tech stack

| Part | Choice |
|---|---|
| Frontend | HTML, CSS, JavaScript ES modules (no framework) |
| Backend | Node.js 22.13 or newer, built-in `http` module, own router |
| Database | SQLite through Node's built-in `node:sqlite` |
| Tests | Node's built-in test runner (`node:test`) |
| Packages | None |

## Run it

```bash
node --version      # must be v22.13.0 or higher
git clone <this repository>
cd <folder>
npm start           # http://localhost:3000
```

There is nothing to `npm install`. On first start the database is created and filled with demo data.

**Demo accounts** (password `Password123`; set `SEED_ON_EMPTY=false` to switch the demo data off):

| Email | Role |
|---|---|
| `organizer@demo.test` | Organizer: Ademola Kehinde (owns all six events) |
| `attendee@demo.test` | Attendee with a paid ticket to Aso Oke Fest |
| `chidi@demo.test` | Attendee holding the sold-out Table for 2 at Johnny Drille Live (join its waitlist with another account) |
| `staff@demo.test` | Door staff assigned to Aso Oke Fest |

**Test cards** (mock): `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined.

**Try the full path:** sign in as `attendee@demo.test`, book and pay, open My tickets, show the QR code. In another window sign in as `staff@demo.test`, open Door check-in, paste the code: admitted. Paste it again: rejected as a duplicate.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Start the server |
| `npm run dev` | Start and restart on file changes |
| `npm test` | Run all tests |
| `npm run demo` | Terminal walk-through of booking, sold out, waitlist, refund, offer expiry |
| `npm run oversell` | 50 buyers, 1 ticket: the bug, then the fix |
| `npm run benchmark` | `Array.find` against `Map.get` for looking up bookings |
| `npm run seed` | Fill the configured database with demo data |
| `npm run export:openapi` | Write `docs/openapi.json` |

## Configuration

Copy `.env.example` to `.env` (never commit it). In production the server refuses to start unless `AUTH_SECRET` and `TICKET_SECRET` are set to 32+ character values.

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Port to listen on | 3000 |
| `DATABASE_FILE` | SQLite file | `./data/tickets.sqlite` |
| `AUTH_SECRET`, `TICKET_SECRET` | Signing secrets | random per start in development |
| `HOLD_MINUTES` | How long an unpaid booking holds its seats | 15 |
| `OFFER_MINUTES` | How long a waitlist offer stays open | 30 |
| `SEED_ON_EMPTY` | Seed demo data when the database is empty | true |
| `TRANSFER_*` | Bank details shown on the mock transfer screen | placeholders |

## Project layout

```
src/domain/        pure rules: refunds, state machine, search, sorting, waitlist queue, money
src/services/      use cases: auth, events, bookings, waitlist, check-in, seats
src/repositories/  SQL only (plus the atomic statements)
src/db/            schema and connection
src/http/          route table, router, guards, security headers, OpenAPI, static files
src/lib/           clock, passwords, tokens, mock payment gateway, rate limiter
public/            the website (HTML, CSS, JS modules, service worker, QR encoder)
scripts/           demo, oversell demo, benchmark, seed, openapi export
test/              64 automated tests
docs/              user stories, architecture, security checklist, deployment, AI log
```

## Documents

- [docs/user-stories.md](docs/user-stories.md): user stories with Given / When / Then
- [docs/architecture.md](docs/architecture.md): layers, data model, state machine, the three hard problems
- [docs/security-checklist.md](docs/security-checklist.md)
- [docs/deployment.md](docs/deployment.md): Render and Vercel
- [docs/ai-log.md](docs/ai-log.md): what the AI did and what the team checked
- [docs/COVER_PAGE.md](docs/COVER_PAGE.md): cover page for the submission
- [docs/Group-77-Capstone-Ticketing-Project-Brief.docx](docs/Group-77-Capstone-Ticketing-Project-Brief.docx): Word brief of the whole project, by Ademola Kehinde

## Deploying

See [docs/deployment.md](docs/deployment.md). Short version: Render runs the whole app from `render.yaml`; Vercel can serve the static site and forward `/api` to Render using `vercel.json`.

## Team

| Name | Role |
|---|---|
| Ademola Kehinde | Group leader |
| _add name_ | _add role_ |
| _add name_ | _add role_ |

## Rules we follow

- Money is whole kobo, never decimals.
- Seats are never released twice; held seats count as sold.
- No secret is ever committed.
- Every rule has at least one test, including an edge case.
