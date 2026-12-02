// Builds the whole app from a config: database, repository, services, HTTP
// handler. The server and the tests both start from here.
import { openDatabase } from './db/connection.js';
import { SqliteRepository } from './repositories/sqlite.js';
import { createServices } from './services/index.js';
import { createApp } from './http/app.js';
import { createMockGateway } from './lib/mockPaymentGateway.js';
import { systemClock } from './lib/clock.js';
import { loadConfig } from './config.js';

export function createRuntime({ config = loadConfig(), clock = systemClock, databaseFile, gateway = createMockGateway() } = {}) {
  const db = openDatabase(databaseFile ?? config.databaseFile);
  const repo = new SqliteRepository(db);
  const services = createServices({ repo, clock, config, gateway });
  const handle = createApp({ services, config, clock });
  return { db, repo, services, handle, config, clock, gateway };
}
