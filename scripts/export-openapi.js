import { writeFileSync, mkdirSync } from 'node:fs';
import { createRuntime } from '../src/runtime.js';
import { loadConfig } from '../src/config.js';
import { buildRoutes } from '../src/http/routes.js';
import { buildOpenApi } from '../src/http/openapi.js';

const config = loadConfig({ AUTH_SECRET: 'x'.repeat(40), TICKET_SECRET: 'y'.repeat(40) });
const rt = createRuntime({ config, databaseFile: ':memory:' });
mkdirSync('docs', { recursive: true });
writeFileSync('docs/openapi.json', JSON.stringify(buildOpenApi(buildRoutes(rt)), null, 2) + '\n');
console.log('Wrote docs/openapi.json');
rt.db.close();
