import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const schemaPath = fileURLToPath(new URL('./schema.sql', import.meta.url));

// Open (or create) the database. Use ':memory:' in tests.
export function openDatabase(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  // SQLite ignores FOREIGN KEY rules unless this is switched on per connection.
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
  db.exec(readFileSync(schemaPath, 'utf8'));
  migrate(db);
  return db;
}

// Small upgrades for a database file made by an earlier version of the app.
function migrate(db) {
  const eventColumns = db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
  if (eventColumns.length && !eventColumns.includes('cover')) db.exec('ALTER TABLE events ADD COLUMN cover TEXT');
  const columns = db.prepare('PRAGMA table_info(ticket_tiers)').all().map((c) => c.name);
  if (!columns.includes('admits')) {
    db.exec('ALTER TABLE ticket_tiers ADD COLUMN admits INTEGER NOT NULL DEFAULT 1');
  }
}
