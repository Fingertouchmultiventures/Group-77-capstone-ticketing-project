import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, startHttp, GOOD_CARD } from './helpers.js';

async function boot() {
  const ctx = setup();
  const http = await startHttp(ctx);
  // Sign up through the service (not HTTP) so the login rate limit does not get in the way of tests.
  const signup = async (role, n) => ctx.services.auth.signup({ name: `${role} ${n}`, email: `${role}${n}@t.dev`, password: 'Password123', role }).token;
  return { ctx, http, signup };
}

test('health, openapi and security headers', async () => {
  const { http } = await boot();
  try {
    assert.equal((await http.call('GET', '/health')).json.ok, true);
    const doc = (await http.call('GET', '/api/openapi.json')).json;
    assert.equal(doc.openapi, '3.0.3');
    assert.ok(doc.paths['/api/bookings/{ref}/pay'].post);
    const res = await http.call('GET', '/health');
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  } finally { await http.close(); }
});

test('errors come back as { error: { code, message } } with the right status', async () => {
  const { http, signup } = await boot();
  try {
    assert.equal((await http.call('POST', '/api/auth/login', { email: 'x@y.z', password: 'nope-nope' })).status, 401);
    const bad = await http.call('POST', '/api/auth/signup', { name: '', email: 'bad', password: '1' });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error.code, 'VALIDATION');
    assert.equal((await http.call('GET', '/api/bookings')).status, 401);
    const att = await signup('attendee', 1);
    assert.equal((await http.call('POST', '/api/events', {}, att)).status, 403);
    assert.equal((await http.call('GET', '/api/nope')).status, 404);
    assert.equal((await http.call('DELETE', '/api/events')).status, 405);
    const dup = await http.call('POST', '/api/auth/signup', { name: 'A', email: 'attendee1@t.dev', password: 'Password123', role: 'attendee' });
    assert.equal(dup.status, 409);
    const res = await fetch(`${http.base}/api/auth/login`, { method: 'POST', body: '{not json' });
    assert.equal(res.status, 400);
  } finally { await http.close(); }
});

test('static files are served and cannot escape the public folder', async () => {
  const { http } = await boot();
  try {
    assert.equal((await http.call('GET', '/')).status, 200);
    assert.equal((await http.call('GET', '/css/styles.css')).status, 200);
    for (const sneaky of ['/..%2f..%2fpackage.json', '/%2e%2e/package.json', '/%2e%2e%2f%2e%2e%2fsrc/config.js']) {
      const res = await http.call('GET', sneaky);
      assert.ok([403, 404].includes(res.status), `${sneaky} returned ${res.status}`);
      assert.ok(!res.text.includes('group77-event-ticketing'));
    }
    assert.equal((await http.call('GET', '/missing.html')).status, 404);
  } finally { await http.close(); }
});

test('OVERSELL: 50 people press Buy on the last ticket at once, exactly one gets it', async () => {
  const { ctx, http, signup } = await boot();
  try {
    const org = ctx.person('organizer');
    const { tiers } = ctx.makeEvent(org, { tiers: [{ name: 'Last', priceNaira: 100, capacity: 1 }] });
    const tokens = [];
    for (let i = 0; i < 50; i += 1) tokens.push(await signup('attendee', i));
    const results = await Promise.all(tokens.map((t) => http.call('POST', '/api/bookings', { tierId: tiers[0].id, quantity: 1 }, t)));
    const wins = results.filter((r) => r.status === 201);
    const soldOut = results.filter((r) => r.status === 409 && r.json.error.code === 'SOLD_OUT');
    assert.equal(wins.length, 1);
    assert.equal(soldOut.length, 49);
    const rows = ctx.db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE tier_id = ?').get(tiers[0].id).n;
    assert.equal(rows, 1, 'count the booking rows, not just the sold column');
    assert.equal(ctx.repo.getTier(tiers[0].id).sold, 1);
  } finally { await http.close(); }
});

test('OVERSELL: mixed quantities never exceed capacity', async () => {
  const { ctx, http, signup } = await boot();
  try {
    const org = ctx.person('organizer');
    const { tiers } = ctx.makeEvent(org, { tiers: [{ name: 'Few', priceNaira: 100, capacity: 7 }] });
    const tokens = [];
    for (let i = 0; i < 20; i += 1) tokens.push(await signup('attendee', i));
    await Promise.all(tokens.map((t, i) => http.call('POST', '/api/bookings', { tierId: tiers[0].id, quantity: (i % 3) + 1 }, t)));
    const total = ctx.db.prepare("SELECT COALESCE(SUM(quantity), 0) AS n FROM bookings WHERE tier_id = ? AND status = 'pending'").get(tiers[0].id).n;
    assert.ok(total <= 7, `booked ${total} of 7`);
    assert.equal(ctx.repo.getTier(tiers[0].id).sold, total);
  } finally { await http.close(); }
});

test('full path over HTTP: organizer publishes, attendee books, pays, staff scans, repeat is refused', async () => {
  const { ctx, http, signup } = await boot();
  try {
    const org = await signup('organizer', 1);
    const staff = await signup('staff', 1);
    const att = await signup('attendee', 1);
    const start = new Date(ctx.clock.now() + 9 * 86_400_000).toISOString();
    const ev = (await http.call('POST', '/api/events', { title: 'Launch', city: 'Ibadan', category: 'Technology', startsAt: start }, org)).json;
    const tier = (await http.call('POST', `/api/events/${ev.id}/tiers`, { name: 'Std', priceNaira: 2500, capacity: 20 }, org)).json;
    assert.equal((await http.call('POST', `/api/events/${ev.id}/publish`, undefined, org)).status, 200);
    assert.equal((await http.call('POST', `/api/events/${ev.id}/staff`, { email: 'staff1@t.dev' }, org)).status, 200);

    const list = (await http.call('GET', '/api/events?city=Ibadan')).json;
    assert.equal(list.total, 1);
    const b = (await http.call('POST', '/api/bookings', { tierId: tier.id, quantity: 2 }, att)).json;
    assert.equal(b.amountKobo, 500_000);
    const paid = await http.call('POST', `/api/bookings/${b.reference}/pay`, { method: 'card', card: GOOD_CARD }, att);
    assert.equal(paid.json.booking.status, 'paid');
    const { code } = (await http.call('GET', `/api/bookings/${b.reference}/ticket`, undefined, att)).json;

    assert.equal((await http.call('POST', '/api/checkin', { eventId: ev.id, code }, att)).status, 403);
    const scan = await http.call('POST', '/api/checkin', { eventId: ev.id, code }, staff);
    assert.equal(scan.status, 200);
    assert.equal(scan.json.admitted, true);
    const again = await http.call('POST', '/api/checkin', { eventId: ev.id, code }, staff);
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'DUPLICATE_SCAN');

    const csv = await http.call('GET', `/api/events/${ev.id}/bookings.csv`, undefined, org);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    assert.ok(csv.text.includes(b.reference));
    // Another organizer cannot see it.
    const org2 = await signup('organizer', 2);
    assert.equal((await http.call('GET', `/api/events/${ev.id}/bookings`, undefined, org2)).status, 403);
  } finally { await http.close(); }
});

test('rate limit: repeated login attempts are slowed down', async () => {
  const { http } = await boot();
  try {
    let last;
    for (let i = 0; i < 25; i += 1) last = await http.call('POST', '/api/auth/login', { email: 'a@b.co', password: 'wrong-password' });
    assert.equal(last.status, 429);
    assert.equal(last.json.error.code, 'TOO_MANY_REQUESTS');
  } finally { await http.close(); }
});
