import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken } from '../lib/token.js';

const ROLES = new Set(['attendee', 'organizer', 'staff']);
const INVALID_CREDENTIALS = 'Email or password is incorrect';

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

function requireRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', 'Request body must be a JSON object');
  }
  return value;
}

function normalizeEmail(value) {
  if (typeof value !== 'string') throw new DomainError('VALIDATION', 'email is required');
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('VALIDATION', 'email must be a valid email address');
  }
  return email;
}

export function createAuthService(repository) {
  return {
    async signup(input) {
      const body = requireRecord(input);
      const email = normalizeEmail(body.email);
      if (typeof body.password !== 'string' || [...body.password].length < 8) {
        throw new DomainError('VALIDATION', 'password must be at least 8 characters');
      }
      if (!ROLES.has(body.role)) {
        throw new DomainError('VALIDATION', 'role must be attendee, organizer or staff');
      }
      if (await repository.getUserByEmail(email)) {
        throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists');
      }

      const user = {
        id: newId(),
        name: email,
        email,
        role: body.role,
        passwordHash: await hashPassword(body.password),
      };
      const token = signToken({ sub: user.id, role: user.role });
      await repository.createUser(user);
      return {
        user: publicUser(user),
        token,
      };
    },

    async login(input) {
      const body = requireRecord(input);
      const email = normalizeEmail(body.email);
      if (typeof body.password !== 'string') {
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      const user = await repository.getUserByEmail(email);
      if (!user || !user.passwordHash || !(await verifyPassword(body.password, user.passwordHash))) {
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      return {
        user: publicUser(user),
        token: signToken({ sub: user.id, role: user.role }),
      };
    },

    async getUserById(id) {
      const user = await repository.getUserById(id);
      return user ? publicUser(user) : undefined;
    },
  };
}
