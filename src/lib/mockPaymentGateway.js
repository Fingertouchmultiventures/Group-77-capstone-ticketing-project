// A pretend payment provider. No money moves. It behaves like a real one in
// the ways that matter for testing: it can decline, it takes a moment, and
// charging the same booking twice returns the same charge (idempotent).
import { createHash } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const DECLINE_CARD = '4000000000000002';

function luhnOk(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

const idFor = (prefix, text) => prefix + createHash('sha256').update(text).digest('hex').slice(0, 14);

export function createMockGateway({ delayMs = 0 } = {}) {
  const charges = new Map(); // chargeId -> { amountKobo, refundedKobo }
  const pause = () => new Promise((resolve) => setTimeout(resolve, delayMs));

  return {
    async charge({ reference, amountKobo, method = 'card', card }) {
      await pause();
      if (method === 'card') {
        const number = String(card?.number || '').replace(/\s+/g, '');
        if (!/^\d{13,19}$/.test(number) || !luhnOk(number)) {
          throw new DomainError('VALIDATION', 'That card number is not valid.', { field: 'cardNumber' });
        }
        if (number === DECLINE_CARD) throw new DomainError('PAYMENT_DECLINED', 'Your card was declined. Try another card.');
      } else if (method !== 'transfer') {
        throw new DomainError('VALIDATION', 'Unknown payment method.', { field: 'method' });
      }
      const chargeId = idFor('ch_', reference);
      if (!charges.has(chargeId)) charges.set(chargeId, { amountKobo, refundedKobo: 0 });
      return { chargeId, amountKobo };
    },

    // Refunding the same charge twice returns the first refund rather than paying out again.
    async refund({ chargeId, amountKobo }) {
      await pause();
      const charge = charges.get(chargeId) || { amountKobo, refundedKobo: 0 };
      charges.set(chargeId, charge);
      if (charge.refundedKobo === 0) charge.refundedKobo = Math.min(amountKobo, charge.amountKobo);
      return { refundId: idFor('rf_', chargeId), refundedKobo: charge.refundedKobo };
    },
  };
}
