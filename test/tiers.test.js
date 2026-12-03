import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setup, startHttp, rejects, GOOD_CARD } from './helpers.js';
import { TIER_PRESETS } from '../src/domain/tierPresets.js';
import { seedDemoData } from '../src/seed.js';
import { openDatabase } from '../src/db/connection.js';

test('presets cover Regular, Common, General, VIP, Sapphire, Emerald and tables for 10, 8, 6, 4, 2', async () => {
  const ctx = setup();
  const http = await startHttp(ctx);
  try {
    const { presets } = (await http.call('GET', '/api/tier-presets')).json;
    const byName = Object.fromEntries(presets.map((p) => [p.name, p.admits]));
    assert.deepEqual(byName, {
      Regular: 1, Common: 1, General: 1, VIP: 1, Sapphire: 1, Emerald: 1,
      'Table for 10': 10, 'Table for 8': 8, 'Table for 6': 6, 'Table for 4': 4, 'Table for 2': 2,
    });
    assert.equal(presets.length, TIER_PRESETS.length);
  } finally { await http.close(); }
});

test('a table ticket is one booking that admits the whole party', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const staff = ctx.person('staff');
  const me = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(org, { tiers: [{ name: 'Table for 10', priceNaira: 250000, capacity: 3, admits: 10 }] });
  ctx.services.events.assignStaff(org, event.id, { email: staff.email });
  const b = ctx.services.bookings.create(me, { tierId: tiers[0].id, quantity: 1 });
  assert.equal(b.amountKobo, 25_000_000, 'the price is per table, not per guest');
  assert.equal(b.guests, 10);
  await ctx.services.bookings.pay(me, b.reference, { card: GOOD_CARD });
  const { code } = ctx.services.bookings.ticket(me, b.reference);
  assert.deepEqual(ctx.services.checkin.stats(staff, event.id), { expected: 10, admitted: 0 });
  const out = ctx.services.checkin.scan(staff, { eventId: event.id, code });
  assert.equal(out.guests, 10);
  assert.deepEqual(out.stats, { expected: 10, admitted: 10 });
  await rejects(() => ctx.services.checkin.scan(staff, { eventId: event.id, code }), 'DUPLICATE_SCAN');
});

test('two tables of 4 are eight guests; a normal ticket is one guest', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const me = ctx.person('attendee');
  const { event, tiers } = ctx.makeEvent(org, {
    tiers: [{ name: 'Table for 4', priceNaira: 100000, capacity: 5, admits: 4 }, { name: 'Regular', priceNaira: 5000, capacity: 5 }],
  });
  const table = tiers.find((t) => t.name === 'Table for 4');
  const regular = tiers.find((t) => t.name === 'Regular');
  const a = ctx.services.bookings.create(me, { tierId: table.id, quantity: 2 });
  const r = ctx.services.bookings.create(me, { tierId: regular.id, quantity: 1 });
  assert.equal(a.guests, 8);
  assert.equal(r.guests, 1);
  const mine = ctx.services.events.organizerEvents(org).find((e) => e.id === event.id);
  assert.equal(mine.tiers.find((t) => t.name === 'Table for 4').admits, 4);
});

test('guests per ticket must be a whole number from 1 to 20 and defaults to 1', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const { event } = ctx.makeEvent(org);
  for (const admits of [0, 21, 1.5, '4', -2]) {
    await rejects(() => ctx.services.events.addTier(org, event.id, { name: 'Bad', priceNaira: 10, capacity: 5, admits }), 'VALIDATION');
  }
  assert.equal(ctx.services.events.addTier(org, event.id, { name: 'Plain', priceNaira: 10, capacity: 5 }).admits, 1);
});

test('changing capacity keeps the guests-per-ticket setting', () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const { tiers } = ctx.makeEvent(org, { tiers: [{ name: 'Table for 6', priceNaira: 1000, capacity: 4, admits: 6 }] });
  const updated = ctx.services.events.updateTier(org, tiers[0].id, { capacity: 8 });
  assert.equal(updated.admits, 6);
  assert.equal(updated.capacity, 8);
});

test('the demo Christmas show has every tier: Sapphire, Emerald, VIP, Regular and the five table sizes', async () => {
  const ctx = setup();
  await seedDemoData(ctx);
  const show = ctx.services.events.listPublic({ q: 'magic' }).events[0];
  const names = ctx.services.events.getDetail(show.id, null).tiers.map((t) => t.name).sort();
  assert.deepEqual(names, ['Emerald', 'Regular', 'Sapphire', 'Table for 10', 'Table for 2', 'Table for 4', 'Table for 6', 'Table for 8', 'VIP']);
});

test('an older database file without the guests column is upgraded when opened', () => {
  const dir = mkdtempSync(join(tmpdir(), 'g77-'));
  const file = join(dir, 'old.sqlite');
  try {
    const old = new DatabaseSync(file);
    old.exec('CREATE TABLE ticket_tiers (id TEXT PRIMARY KEY, event_id TEXT, name TEXT, description TEXT, price_kobo INTEGER, capacity INTEGER, sold INTEGER DEFAULT 0)');
    old.close();
    const db = openDatabase(file);
    const columns = db.prepare('PRAGMA table_info(ticket_tiers)').all().map((c) => c.name);
    db.close();
    assert.ok(columns.includes('admits'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an event can carry one of the built-in cover pictures, and unknown names are refused', async () => {
  const ctx = setup();
  const org = ctx.person('organizer');
  const { event } = ctx.makeEvent(org);
  assert.equal(ctx.services.events.update(org, event.id, { cover: 'ballet' }).cover, 'ballet');
  assert.equal(ctx.services.events.update(org, event.id, { title: 'Renamed' }).cover, 'ballet', 'editing other fields keeps the picture');
  assert.equal(ctx.services.events.update(org, event.id, { cover: '' }).cover, null);
  await rejects(() => ctx.services.events.update(org, event.id, { cover: '../../etc/passwd' }), 'VALIDATION');
});

test('an older database without the cover column is upgraded when opened', () => {
  const dir = mkdtempSync(join(tmpdir(), 'g77-'));
  const file = join(dir, 'old.sqlite');
  try {
    const old = new DatabaseSync(file);
    old.exec('CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT)');
    old.close();
    const db = openDatabase(file);
    const columns = db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
    db.close();
    assert.ok(columns.includes('cover'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
