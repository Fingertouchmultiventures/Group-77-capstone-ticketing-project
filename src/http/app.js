// Turns HTTP requests into service calls and results back into responses.
// Static files are served from /public; everything under /api and /health
// goes through the route table.
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError, statusFor } from '../domain/errors.js';
import { createRouter } from './router.js';
import { buildRoutes } from './routes.js';
import { buildOpenApi } from './openapi.js';
import { checkAccess } from './guards.js';
import { securityHeaders } from './securityHeaders.js';
import { createRateLimiter } from '../lib/rateLimit.js';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const MAX_BODY = 100 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new DomainError('VALIDATION', 'Request body is too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new DomainError('INVALID_JSON', 'The request body is not valid JSON.')); }
    });
    req.on('error', reject);
  });
}

export function createApp({ services, config, clock }) {
  const router = createRouter();
  const routes = buildRoutes({ services, config, clock });
  routes.forEach((r) => router.add(r));
  const openapi = buildOpenApi(routes);
  const baseHeaders = securityHeaders({ production: config.production });

  const limiters = {
    login: createRateLimiter({ clock, max: 20, windowMs: 60_000 }),
    pay: createRateLimiter({ clock, max: 30, windowMs: 60_000 }),
    checkin: createRateLimiter({ clock, max: 240, windowMs: 60_000 }),
  };

  const clientIp = (req) => (config.production && req.headers['x-forwarded-for']
    ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
    : req.socket.remoteAddress || 'unknown');

  function send(res, status, body, headers = {}) {
    res.writeHead(status, { ...baseHeaders, ...headers });
    res.end(body);
  }
  const sendJson = (res, status, data) => send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

  async function serveStatic(req, res, pathname) {
    let rel = decodeURIComponent(pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(PUBLIC_DIR, rel));
    // Refuse anything that climbs out of /public.
    if (file !== PUBLIC_DIR.replace(/[\\/]$/, '') && !file.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: { code: 'FORBIDDEN', message: 'Not allowed.' } });
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      const data = await readFile(file);
      const type = MIME[extname(file)] || 'application/octet-stream';
      return send(res, 200, req.method === 'HEAD' ? undefined : data, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    } catch {
      return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Page not found.' } });
    }
  }

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    try {
      const isApi = pathname.startsWith('/api/') || pathname === '/health';
      if (!isApi) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Use GET.' } });
        return await serveStatic(req, res, pathname);
      }
      if (pathname === '/api/openapi.json') return sendJson(res, 200, openapi);

      const match = router.match(req.method, pathname);
      if (!match) return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'No such route.' } });
      if (match.methodNotAllowed) return sendJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'That method is not allowed here.' } });

      const { route, params } = match;
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      const user = token ? services.auth.authenticate(token) : null;
      checkAccess(route.auth, user);

      if (route.limit && !limiters[route.limit].allow(`${clientIp(req)}:${route.limit}`)) {
        throw new DomainError('TOO_MANY_REQUESTS', 'Too many attempts. Wait a minute and try again.');
      }

      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};
      const query = Object.fromEntries(url.searchParams);
      const result = await route.handler({ user, body, params, query, req });

      if (result && result.raw) return send(res, 200, result.raw.body, { 'Content-Type': result.raw.contentType, 'Cache-Control': 'no-store', ...result.raw.headers });
      if (result && result.status && 'data' in result) return sendJson(res, result.status, result.data);
      return sendJson(res, 200, result ?? {});
    } catch (err) {
      if (err instanceof DomainError) {
        return sendJson(res, statusFor(err.code), { error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) } });
      }
      console.error('Unexpected error:', err);
      return sendJson(res, 500, { error: { code: 'SERVER_ERROR', message: 'Something went wrong on our side.' } });
    }
  };
}
