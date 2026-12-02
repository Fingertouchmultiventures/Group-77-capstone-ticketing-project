import { createServer } from 'node:http';
import { createRuntime } from '../src/runtime.js';
import { loadConfig } from '../src/config.js';
import { fakeClock } from '../src/lib/clock.js';

export const DAY = 86_400_000;
export const GOOD_CARD = { number: '4242424242424242' };

export function setup(env = {}) {
  const clock = fakeClock();
  const config = loadConfig({
    AUTH_SECRET: 'a'.repeat(40), TICKET_SECRET: 'b'.repeat(40), HOLD_MINUTES: '15', OFFER_MINUTES: '30', ...env,
  });
  const rt = createRuntime({ config, clock, databaseFile: ':memory:' });
  let n = 0;
  const person = (role, name = `${role} ${++n}`) => rt.services.auth.signup({
    name, email: `${role}${++n}@test.dev`, password: 'Password123', role,
  }).user;

  // A published event starting `days` from now with the given tiers.
  const makeEvent = (organizer, { days = 10, tiers = [{ name: 'Regular', priceNaira: 1000, capacity: 5 }], title = 'Test Event' } = {}) => {
    const e = rt.services.events.create(organizer, {
      title, city: 'Lagos', venue: 'Hall', category: 'Music', startsAt: new Date(clock.now() + days * DAY).toISOString(),
    });
    for (const t of tiers) rt.services.events.addTier(organizer, e.id, t);
    rt.services.events.publish(organizer, e.id);
    return { event: rt.repo.getEvent(e.id), tiers: rt.repo.tiersForEvent(e.id) };
  };

  return { ...rt, clock, person, makeEvent };
}

// Start the real HTTP server on a free port and return a tiny client.
export async function startHttp(ctx) {
  const server = createServer((req, res) => { ctx.handle(req, res); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  return { base, call, close: () => new Promise((resolve) => server.close(resolve)) };
}

export const rejects = async (promiseOrFn, code) => {
  try {
    await (typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn);
  } catch (err) {
    if (err.code !== code) throw new Error(`expected ${code} but got ${err.code}: ${err.message}`);
    return err;
  }
  throw new Error(`expected ${code} but nothing was thrown`);
};
