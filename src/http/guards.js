import { DomainError } from '../domain/errors.js';

// auth: 'public' | 'user' | ['organizer', ...]
export function checkAccess(auth, user) {
  if (auth === 'public') return;
  if (!user) throw new DomainError('UNAUTHENTICATED', 'Sign in to continue.');
  if (Array.isArray(auth) && !auth.includes(user.role)) {
    throw new DomainError('FORBIDDEN', `This needs a ${auth.join(' or ')} account.`);
  }
}
