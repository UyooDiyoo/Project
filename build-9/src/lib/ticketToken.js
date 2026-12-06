import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

function getTicketSecret() {
  const secret = process.env.TICKET_SIGNING_SECRET;
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new Error('TICKET_SIGNING_SECRET must be set to sign or verify ticket tokens');
  }
  return secret;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function sign(content, secret) {
  return createHmac('sha256', secret).update(content).digest();
}

export function signTicketToken(input = {}, options = {}) {
  const bookingReference = typeof input === 'string'
    ? input
    : input.bookingReference ?? input.reference ?? input.ref;
  if (typeof bookingReference !== 'string' || bookingReference.trim() === '') {
    throw new TypeError('bookingReference is required');
  }
  const issuedAt = Number.isInteger(options.issuedAt)
    ? options.issuedAt
    : Number.isInteger(input?.issuedAt)
      ? input.issuedAt
      : Math.floor((options.now ?? Date.now()) / 1000);
  const header = encode({ alg: 'HS256', typ: 'TICKET' });
  const payload = encode({ bookingReference: bookingReference.trim(), iat: issuedAt });
  const content = `${header}.${payload}`;
  return `${content}.${sign(content, getTicketSecret()).toString('base64url')}`;
}

export function verifyTicketToken(token) {
  if (typeof token !== 'string') {
    throw new DomainError('INVALID', 'Ticket code is invalid');
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new DomainError('INVALID', 'Ticket code is invalid');
  }
  let header;
  let payload;
  let supplied;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    supplied = Buffer.from(parts[2], 'base64url');
  } catch {
    throw new DomainError('INVALID', 'Ticket code is invalid');
  }
  const expected = sign(`${parts[0]}.${parts[1]}`, getTicketSecret());
  if (
    header?.alg !== 'HS256' ||
    payload == null ||
    typeof payload.bookingReference !== 'string' ||
    !Number.isInteger(payload.iat) ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    throw new DomainError('INVALID', 'Ticket code is invalid');
  }
  return payload;
}

export const signTicket = signTicketToken;
export const verifyTicket = verifyTicketToken;
