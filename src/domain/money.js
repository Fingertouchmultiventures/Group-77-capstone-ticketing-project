// Money is kept as whole kobo (1 naira = 100 kobo) so we never add up
// floating point decimals such as 0.1 + 0.2.
import { DomainError } from './errors.js';

export function nairaToKobo(naira) {
  const n = Number(naira);
  if (!Number.isFinite(n) || n < 0) throw new DomainError('VALIDATION', 'Price must be zero or more.');
  return Math.round(n * 100);
}

export function formatNaira(kobo) {
  const naira = Math.floor(kobo / 100);
  const rest = kobo % 100;
  const whole = naira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return '₦' + whole + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

// Percentage of an amount, rounded down to a whole kobo so we never refund
// more than was paid.
export function percentOf(kobo, percent) {
  return Math.floor((kobo * percent) / 100);
}
