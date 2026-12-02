// Login tokens: base64url(payload) + "." + HMAC signature. The payload is
// signed, not encrypted, so it only holds the user id, role and expiry.
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (buf) => Buffer.from(buf).toString('base64url');

function sign(secret, text) {
  return createHmac('sha256', secret).update(text).digest('base64url');
}

export function createToken(secret, payload, nowMs, ttlMs = 7 * 24 * 3600 * 1000) {
  const body = b64(JSON.stringify({ ...payload, exp: nowMs + ttlMs }));
  return `${body}.${sign(secret, body)}`;
}

export function verifyToken(secret, token, nowMs) {
  if (typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > nowMs ? payload : null;
  } catch {
    return null;
  }
}
