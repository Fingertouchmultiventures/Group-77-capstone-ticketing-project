import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { requireText, requireEmail, requirePassword, requireRole } from '../domain/validation.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { createToken, verifyToken } from '../lib/token.js';

export const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

export function createAuthService({ repo, clock, config }) {
  const issue = (user) => ({
    user: publicUser(user),
    token: createToken(config.authSecret, { sub: user.id, role: user.role }, clock.now()),
  });

  // A dummy hash so a wrong email takes as long as a wrong password.
  const dummyHash = hashPassword('not-a-real-password');

  return {
    signup(input = {}) {
      const user = repo.insertUser({
        id: newId(),
        name: requireText(input.name, 'name', { max: 100 }),
        email: requireEmail(input.email),
        role: requireRole(input.role || 'attendee'),
        passwordHash: hashPassword(requirePassword(input.password)),
        createdAt: clock.iso(),
      });
      return issue(user);
    },

    login(input = {}) {
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      const password = typeof input.password === 'string' ? input.password : '';
      const user = repo.findUserByEmail(email);
      const ok = verifyPassword(password, user ? user.passwordHash : dummyHash);
      if (!user || !ok) throw new DomainError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
      return issue(user);
    },

    // Turn a bearer token into the current user, or null.
    authenticate(token) {
      const payload = verifyToken(config.authSecret, token, clock.now());
      if (!payload) return null;
      const user = repo.findUserById(payload.sub);
      return user ? publicUser(user) : null;
    },
  };
}
