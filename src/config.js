// Every setting the app reads from the environment lives here, so the rest
// of the code never touches process.env directly.
import { randomBytes } from 'node:crypto';

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const need = (name) => {
    const value = env[name];
    if (value && value.length >= 32) return value;
    if (production) throw new Error(`${name} must be set to a random string of at least 32 characters.`);
    // Development only: a random secret per start. Logins and QR codes from
    // the previous run stop working, which is fine on a laptop.
    return randomBytes(32).toString('hex');
  };
  const minutes = (name, fallback) => {
    const n = Number(env[name]);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    production,
    port: Number(env.PORT) || 3000,
    databaseFile: env.DATABASE_FILE || './data/tickets.sqlite',
    authSecret: need('AUTH_SECRET'),
    ticketSecret: need('TICKET_SECRET'),
    holdMinutes: minutes('HOLD_MINUTES', 15),
    offerMinutes: minutes('OFFER_MINUTES', 30),
    seedOnEmpty: env.SEED_ON_EMPTY !== 'false',
    maintenanceSeconds: minutes('MAINTENANCE_SECONDS', 30),
    transfer: {
      bankName: env.TRANSFER_BANK_NAME || 'Demo Bank',
      accountName: env.TRANSFER_ACCOUNT_NAME || 'Group 77 Demo',
      accountNumber: env.TRANSFER_ACCOUNT_NUMBER || '0000000000',
    },
  };
}
