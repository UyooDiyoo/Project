import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const TOKEN_LIFETIME_SECONDS = 60 * 60;

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new Error('JWT_SECRET must be set to sign or verify tokens');
  }
  return secret;
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signatureFor(value, secret) {
  return createHmac('sha256', secret).update(value).digest();
}

export function signToken(payload, { expiresInSeconds = TOKEN_LIFETIME_SECONDS, now = Date.now() } = {}) {
  if (!Number.isInteger(expiresInSeconds)) throw new TypeError('Token lifetime must be an integer');
  const issuedAt = Math.floor(now / 1000);
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const claims = encodeJson({ ...payload, iat: issuedAt, exp: issuedAt + expiresInSeconds });
  const content = `${header}.${claims}`;
  return `${content}.${signatureFor(content, getSecret()).toString('base64url')}`;
}

export function verifyToken(token, { now = Date.now() } = {}) {
  if (typeof token !== 'string') {
    throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  }

  let header;
  let claims;
  let suppliedSignature;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    suppliedSignature = Buffer.from(parts[2], 'base64url');
  } catch {
    throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  }
  if (header?.alg !== 'HS256') {
    throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  }

  const expectedSignature = signatureFor(`${parts[0]}.${parts[1]}`, getSecret());
  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature) ||
    !claims ||
    typeof claims !== 'object' ||
    !Number.isInteger(claims.exp) ||
    claims.exp <= Math.floor(now / 1000) ||
    typeof claims.sub !== 'string'
  ) {
    throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  }
  return claims;
}
