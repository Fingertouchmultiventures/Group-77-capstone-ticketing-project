import { createServer } from 'node:http';
import { createRuntime } from './runtime.js';
import { loadConfig } from './config.js';
import { seedDemoData } from './seed.js';

const config = loadConfig();
const runtime = createRuntime({ config });

if (config.seedOnEmpty) {
  const result = await seedDemoData(runtime);
  if (!result.skipped) console.log('Seeded demo data (see README for demo accounts).');
}

const server = createServer((req, res) => { runtime.handle(req, res); });

// Release unpaid holds and pass waitlist offers on.
const timer = setInterval(() => {
  try { runtime.services.maintenance(); } catch (err) { console.error('Maintenance failed:', err); }
}, config.maintenanceSeconds * 1000);
timer.unref();

server.listen(config.port, () => {
  console.log(`Event ticketing running on http://localhost:${config.port}`);
});

function shutdown() {
  clearInterval(timer);
  server.close(() => { runtime.db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
