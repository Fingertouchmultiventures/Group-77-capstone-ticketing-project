// One error type for every rule the app enforces. The `code` is stable text
// that tests and the browser can rely on; the message is for humans.
export class DomainError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'DomainError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

// Which HTTP status each code maps to. Anything not listed is a 400.
export const STATUS_BY_CODE = {
  VALIDATION: 400,
  INVALID_JSON: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  SOLD_OUT: 409,
  NOT_ENOUGH_SEATS: 409,
  NOT_SOLD_OUT: 409,
  ALREADY_ON_WAITLIST: 409,
  BAD_TRANSITION: 409,
  ALREADY_CANCELLED: 409,
  EVENT_STARTED: 409,
  EVENT_NOT_PUBLISHED: 409,
  BELOW_SOLD: 409,
  DUPLICATE_SCAN: 409,
  WRONG_EVENT: 409,
  BOOKING_CANCELLED: 409,
  NOT_PAID: 409,
  BOOKING_EXPIRED: 410,
  OFFER_EXPIRED: 410,
  PAYMENT_DECLINED: 402,
  INVALID_TICKET: 422,
  TOO_MANY_REQUESTS: 429,
};

export function statusFor(code) {
  return STATUS_BY_CODE[code] || 400;
}
