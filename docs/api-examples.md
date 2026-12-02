# API examples (curl)

Replace `$BASE` with `http://localhost:3000` and `$TOKEN` with the token from sign-in.

```bash
# sign in (the response contains "token")
curl -s $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"attendee@demo.test","password":"Password123"}'

# search events
curl -s "$BASE/api/events?city=Lagos&maxPrice=6000&sort=price"

# hold 2 seats
curl -s $BASE/api/bookings -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"tierId":"<tier id>","quantity":2}'

# pay with the mock card
curl -s $BASE/api/bookings/TK-XXXX-YYYY/pay -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"method":"card","card":{"number":"4242424242424242"}}'

# what would a cancel refund right now?
curl -s $BASE/api/bookings/TK-XXXX-YYYY/refund-preview -H "Authorization: Bearer $TOKEN"

# the signed QR text
curl -s $BASE/api/bookings/TK-XXXX-YYYY/ticket -H "Authorization: Bearer $TOKEN"

# staff scan
curl -s $BASE/api/checkin -H "Authorization: Bearer $STAFF_TOKEN" -H 'Content-Type: application/json' \
  -d '{"eventId":"<event id>","code":"<qr text>"}'
```

Errors always look like:

```json
{ "error": { "code": "SOLD_OUT", "message": "This ticket type is sold out." } }
```

| Code | Status | Meaning |
|---|---|---|
| `VALIDATION` | 400 | Bad input |
| `UNAUTHENTICATED` | 401 | Sign in first |
| `PAYMENT_DECLINED` | 402 | Card declined |
| `FORBIDDEN` | 403 | Wrong role or not yours |
| `NOT_FOUND` | 404 | Missing (or not yours) |
| `SOLD_OUT`, `NOT_ENOUGH_SEATS`, `ALREADY_CANCELLED`, `DUPLICATE_SCAN`, `WRONG_EVENT`, `EVENT_STARTED`, `NOT_SOLD_OUT`, `ALREADY_ON_WAITLIST`, `BELOW_SOLD` | 409 | A rule says no |
| `BOOKING_EXPIRED`, `OFFER_EXPIRED` | 410 | Time ran out |
| `INVALID_TICKET` | 422 | Forged or made-up QR text |
| `TOO_MANY_REQUESTS` | 429 | Slow down |
