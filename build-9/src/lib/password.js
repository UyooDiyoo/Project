import { randomBytes, timingSafeEqual, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  if (typeof password !== 'string') throw new TypeError('Password must be a string');

  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || typeof encodedHash !== 'string') return false;

  const [algorithm, encodedSalt, encodedKey, extra] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || !encodedSalt || !encodedKey || extra !== undefined) return false;

  let salt;
  let expectedKey;
  try {
    salt = Buffer.from(encodedSalt, 'base64url');
    expectedKey = Buffer.from(encodedKey, 'base64url');
  } catch {
    return false;
  }
  if (salt.length !== 16 || expectedKey.length !== KEY_LENGTH) return false;

  const actualKey = await scrypt(password, salt, expectedKey.length, SCRYPT_OPTIONS);
  return timingSafeEqual(actualKey, expectedKey);
}
