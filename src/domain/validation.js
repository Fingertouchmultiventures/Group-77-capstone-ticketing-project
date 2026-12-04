import { DomainError } from './errors.js';

export function requireText(value, field, { max = 200, min = 1 } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min) throw new DomainError('VALIDATION', `${field} is required.`, { field });
  if (text.length > max) throw new DomainError('VALIDATION', `${field} must be ${max} characters or fewer.`, { field });
  return text;
}

export function optionalText(value, field, max = 2000) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new DomainError('VALIDATION', `${field} must be text.`, { field });
  const text = value.trim();
  if (text.length > max) throw new DomainError('VALIDATION', `${field} is too long.`, { field });
  return text;
}

export function requireInt(value, field, { min = 0, max = 1_000_000_000 } = {}) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new DomainError('VALIDATION', `${field} must be a whole number.`, { field });
  }
  if (value < min || value > max) {
    throw new DomainError('VALIDATION', `${field} must be between ${min} and ${max}.`, { field });
  }
  return value;
}

export function requireIsoDate(value, field) {
  const text = requireText(value, field, { max: 40 });
  const ms = Date.parse(text);
  if (Number.isNaN(ms)) throw new DomainError('VALIDATION', `${field} must be a valid date and time.`, { field });
  return new Date(ms).toISOString();
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function requireEmail(value) {
  const email = requireText(value, 'email', { max: 200 }).toLowerCase();
  if (!EMAIL.test(email)) throw new DomainError('VALIDATION', 'Enter a valid email address.', { field: 'email' });
  return email;
}

export function requirePassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new DomainError('VALIDATION', 'Password must be at least 8 characters.', { field: 'password' });
  }
  if (value.length > 200) throw new DomainError('VALIDATION', 'Password is too long.', { field: 'password' });
  return value;
}

export const ROLES = ['attendee', 'organizer', 'staff'];
export function requireRole(value) {
  if (!ROLES.includes(value)) throw new DomainError('VALIDATION', `Role must be one of: ${ROLES.join(', ')}.`, { field: 'role' });
  return value;
}

// Built-in cover illustrations (public/img/covers/<name>.svg). Empty means: use the category colour.
export const COVERS = ['textile', 'ballet', 'bbq', 'concert', 'theatre', 'comedy',
  'aso-oke', 'johnny-drille', 'dele-omo-woli', 'magic-christmas', 'water-play']; // the last five are photos
export const CATEGORIES = ['Music', 'Food & drink', 'Technology', 'Art & culture', 'Markets', 'Sports', 'Faith', 'Education', 'Other'];
