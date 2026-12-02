import { randomBytes, randomUUID } from 'node:crypto';

export const newId = () => randomUUID();

// Letters and digits that are hard to confuse when read aloud (no 0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newReference() {
  const bytes = randomBytes(8);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return 'TK-' + out.slice(0, 4) + '-' + out.slice(4, 8);
}
