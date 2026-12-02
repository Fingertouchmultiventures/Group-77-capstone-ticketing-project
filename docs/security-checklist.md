# Security checklist

| What we protect | How |
|---|---|
| Passwords | Stored only as salted scrypt hashes. Login takes about the same time for a wrong email as for a wrong password. |
| Sessions | Signed tokens (HMAC-SHA256) with an expiry; the secret comes from `AUTH_SECRET`. |
| QR tickets | Signed with a different secret (`TICKET_SECRET`). The code holds only the booking reference, an issue time and a signature: no name, no email. Compared in constant time. |
| Secrets | Never in Git. `.env` is ignored; `.env.example` lists names only. In production the server refuses to start without 32+ character secrets. |
| Who can do what | Every route declares its allowed roles in one table. Organizers only touch their own events; attendees only their own bookings; staff only events they are assigned to. |
| Injection | All SQL uses `?` placeholders. The browser builds pages with `textContent`, never `innerHTML`, so names and titles cannot inject markup. CSV exports neutralise formula characters. |
| Browser attacks | Content-Security-Policy allows only our own scripts and styles (no inline code), plus nosniff, no-referrer, frame denial; HSTS in production. |
| Brute force | Rate limits on login, payment and check-in. |
| Double spending | Seats are taken with one atomic statement; status changes are compare-and-set; payments and refunds are idempotent. |
| File access | Static server refuses paths that leave `public/`. |
| Request size | JSON bodies over 100 KB are refused. |
| Real money | None. The gateway is a mock. Bank details for the transfer option come from environment variables, not code. |

Known limits (fine for a capstone, worth saying in the demo): the rate limiter is in memory, so it resets on restart and is per server; tokens live in `localStorage`; the free Render plan resets the database on every deploy.
