// Fill the configured database with demo data (does nothing if events exist).
import { createRuntime } from '../src/runtime.js';
import { seedDemoData, DEMO_PASSWORD } from '../src/seed.js';

const runtime = createRuntime();
const out = await seedDemoData(runtime);
if (out.skipped) console.log('The database already has events. Nothing seeded.');
else console.log(`Seeded. Demo accounts (password ${DEMO_PASSWORD}): organizer@demo.test, attendee@demo.test, staff@demo.test`);
runtime.db.close();
