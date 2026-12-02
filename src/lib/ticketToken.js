// The text inside a ticket's QR code: "<reference>.<issued-at>.<signature>".
// It carries no name and no email. The signature (HMAC-SHA256 with its own
// secret, separate from login tokens) proves we issued it; anyone can read
// the reference, but nobody can invent a valid one without the secret.
import { createHmac, timingSafeEqual } from 'node:crypto';

const SIG_LENGTH = 20;

function signature(secret, ref, issued) {
  return createHmac('sha256', secret).update(`${ref}.${issued}`).digest('base64url').slice(0, SIG_LENGTH);
}

export function signTicket(secret, reference, nowMs) {
  const issued = nowMs.toString(36);
  return `${reference}.${issued}.${signature(secret, reference, issued)}`;
}

// Returns the booking reference if the code is genuine, otherwise null.
export function verifyTicket(secret, code) {
  if (typeof code !== 'string') return null;
  const parts = code.trim().split('.');
  if (parts.length !== 3) return null;
  const [reference, issued, given] = parts;
  const expected = Buffer.from(signature(secret, reference, issued));
  const actual = Buffer.from(given);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return reference;
}
