import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a safe whole number');
  }
  const start = startsAt instanceof Date ? startsAt.getTime() : new Date(startsAt).getTime();
  const current = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(start) || Number.isNaN(current)) {
    throw new DomainError('VALIDATION', 'startsAt and now must be valid dates');
  }
  if (current >= start) {
    throw new DomainError('EVENT_STARTED', 'Refunds are unavailable after the event starts');
  }

  const remaining = start - current;
  if (remaining >= 7 * DAY_MS) return Math.floor(amountCents);
  if (remaining >= 2 * DAY_MS) return Math.floor(amountCents / 2);
  return 0;
}
