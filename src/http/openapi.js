// Builds an OpenAPI 3 description straight from the route table.
export function buildOpenApi(routes) {
  const paths = {};
  for (const r of routes) {
    const path = r.path.replace(/:(\w+)/g, '{$1}');
    const params = [...r.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    for (const q of r.query || []) params.push({ name: q, in: 'query', required: false, schema: { type: 'string' } });
    const op = {
      tags: [r.tag || 'Other'],
      summary: r.summary,
      parameters: params,
      responses: { 200: { description: 'OK' }, 400: { description: 'Validation or rule error' }, 401: { description: 'Sign in required' }, 403: { description: 'Wrong role' } },
    };
    if (r.auth !== 'public') op.security = [{ bearerAuth: [] }];
    if (r.auth !== 'public' && r.auth !== 'user') op.description = `Allowed roles: ${r.auth.join(', ')}.`;
    if (r.body) {
      op.requestBody = {
        required: true,
        content: { 'application/json': { schema: { type: 'object', properties: Object.fromEntries(r.body.map((k) => [k, {}])) } } },
      };
    }
    (paths[path] ||= {})[r.method.toLowerCase()] = op;
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Group 77 Event Ticketing API', version: '1.0.0', description: 'Money is whole kobo. Errors look like { "error": { "code": "SOLD_OUT", "message": "..." } }.' },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    paths,
  };
}
